import { useState, useMemo, useEffect, useRef, Fragment } from 'react';
import { PLAYER_CITY } from '../model.js';
import { goalScore, snapshotForDate } from '../targets.js';
import { loadDraft, saveDraft } from '../draft.js';
import { insertGame, addPlayer, replaceDay, deleteDay } from '../db.js';
import { Avatar, fmtDate, localToday, DateChoice } from './shared.jsx';
import { orderPlayersFor } from '../viewer.js';

// ── Add-Player Modal ──────────────────────────────────────────────────────────
const CITIES = ['DC', 'PG', 'WK'];

function AddPlayerModal({ players, onAdd, onCancel }) {
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit() {
    const trimmed = name.trim();
    if (!trimmed) { setError('Name is required.'); return; }
    if (trimmed.length > 20) { setError('Name must be 20 characters or fewer.'); return; }
    if (players.some(p => p.name.toLowerCase() === trimmed.toLowerCase())) {
      setError("That name's already used."); return;
    }
    if (!city) { setError('Please choose a city.'); return; }
    setSaving(true);
    try {
      await addPlayer(trimmed, city);
      onAdd(); // triggers reload() in parent
    } catch (e) {
      setError('Failed to add player: ' + (e.message || e));
      setSaving(false);
    }
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)',
      zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '0 20px',
    }}>
      <div style={{
        background: 'linear-gradient(160deg,var(--panel),var(--jeop-deep))',
        border: '1px solid var(--line)', borderRadius: 16,
        padding: '22px 18px', width: '100%', maxWidth: 360,
        boxShadow: '0 12px 40px rgba(0,0,0,0.6)',
      }}>
        <div style={{
          fontFamily: "'Oswald',sans-serif", fontWeight: 700, fontSize: 15,
          letterSpacing: 1.5, textTransform: 'uppercase', color: 'var(--gold-soft)',
          marginBottom: 16,
        }}>Add Player</div>

        <div style={{
          fontFamily: "'Oswald',sans-serif", fontWeight: 600, fontSize: 11,
          textTransform: 'uppercase', letterSpacing: 1, color: 'var(--gold-soft)',
          marginBottom: 7,
        }}>Name</div>
        <input
          className="date-in"
          type="text"
          value={name}
          maxLength={20}
          placeholder="e.g. Riley"
          onChange={e => { setName(e.target.value); setError(''); }}
          onKeyDown={e => e.key === 'Enter' && handleSubmit()}
          style={{ marginBottom: 14 }}
        />

        <div style={{
          fontFamily: "'Oswald',sans-serif", fontWeight: 600, fontSize: 11,
          textTransform: 'uppercase', letterSpacing: 1, color: 'var(--gold-soft)',
          marginBottom: 7,
        }}>City</div>
        <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
          {CITIES.map(c => (
            <button
              key={c}
              className={`pp${city === c ? ' sel' : ''}`}
              style={{ flex: 1 }}
              onClick={() => { setCity(c); setError(''); }}
            >{c}</button>
          ))}
        </div>

        {error && (
          <div style={{
            fontFamily: "'Oswald',sans-serif", fontSize: 12, color: 'var(--red)',
            marginBottom: 12,
          }}>{error}</div>
        )}

        <div style={{ display: 'flex', gap: 10 }}>
          <button
            className="pp"
            style={{ flex: 1, padding: '11px 0' }}
            onClick={onCancel}
            disabled={saving}
          >Cancel</button>
          <button
            className="big-btn"
            style={{ flex: 2, marginTop: 0, padding: '11px 0', fontSize: 14 }}
            onClick={handleSubmit}
            disabled={saving}
          >{saving ? 'Adding…' : 'Add Player'}</button>
        </div>
      </div>
    </div>
  );
}

// ── Main EntryView ────────────────────────────────────────────────────────────
export default function EntryView({ onSubmit, reload, lastDate, ratingMap, players,
  couches: history = [], me = '', onChangeMe = null,
  editDate = null, editCouches = null, onCancel = null, onDeleted = null }) {
  const isEditMode = !!editDate;
  // Resume an in-progress game saved on this phone, if there is one.
  const [draft] = useState(() => (editDate ? null : loadDraft()));
  const [date, setDate] = useState(editDate || draft?.date || localToday());
  const [couches, setCouches] = useState(() =>
    editCouches
      ? editCouches.map(c => ({ players: Object.fromEntries(c.players.map(p => [p.name, p.score])) }))
      : draft ? draft.couches
      : [{ players: me ? { [me]: 0 } : {} }]   // start with the viewer already picked
  );

  // If the viewer picks their name while this screen is open, pre-select them
  // on an untouched first couch.
  useEffect(() => {
    if (isEditMode || !me) return;
    setCouches(cs => (cs.length === 1 && Object.keys(cs[0].players).length === 0)
      ? [{ players: { [me]: 0 } }] : cs);
  }, [me, isEditMode]);
  const [submitting, setSubmitting] = useState(false);
  const [showAddPlayer, setShowAddPlayer] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  // New games are two steps: pick who's playing, then keep score (live or at the end).
  const [step, setStep] = useState(() => (draft ? 'score' : 'pick'));
  const picking = !isEditMode && step === 'pick';
  const scoring = isEditMode || step === 'score';

  // Auto-save the tally on this phone as scores change (new entries only).
  useEffect(() => {
    if (!isEditMode) saveDraft({ date, couches });
  }, [date, couches, isEditMode]);

  // Drag-to-reorder players on the score screen (by the ⋮⋮ handle).
  const cardRefs = useRef({});
  const dragRef = useRef(null);
  const [drag, setDrag] = useState(null); // { name, dy } while dragging

  function movePlayer(ci, from, to) {
    setCouches(cs => cs.map((c, i) => {
      if (i !== ci) return c;
      const names = Object.keys(c.players);
      const [n] = names.splice(from, 1);
      names.splice(to, 0, n);
      return { players: Object.fromEntries(names.map(x => [x, c.players[x]])) };
    }));
  }

  function onHandleDown(e, ci, name) {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { ci, name, startY: e.clientY };
    setDrag({ name, dy: 0 });
  }

  function onHandleMove(e) {
    const d = dragRef.current;
    if (!d) return;
    let dy = e.clientY - d.startY;
    const names = Object.keys(couches[d.ci].players);
    const i = names.indexOf(d.name);
    const neighbour = dy > 0 ? names[i + 1] : names[i - 1];
    const el = neighbour && cardRefs.current[neighbour];
    if (el) {
      const h = el.offsetHeight + 12; // card + gap
      if (Math.abs(dy) > h / 2) {
        movePlayer(d.ci, i, dy > 0 ? i + 1 : i - 1);
        d.startY += dy > 0 ? h : -h;
        dy = e.clientY - d.startY;
      }
    }
    setDrag({ name: d.name, dy });
  }

  function onHandleUp() {
    dragRef.current = null;
    setDrag(null);
  }

  function resetScores() {
    setCouches(cs => cs.map(c => ({ players: Object.fromEntries(Object.keys(c.players).map(n => [n, 0])) })));
    setConfirmReset(false);
  }

  // Ratings snapshot for the selected date.
  const snapshot = useMemo(() => snapshotForDate(ratingMap, date), [ratingMap, date]);

  // Player chips ordered for whoever is viewing (them, then their usual couch-mates).
  const orderedPlayers = useMemo(() => orderPlayersFor(players, history, me), [players, history, me]);

  // City lookup: static PLAYER_CITY first, then fetched players list.
  const cityOf = name =>
    PLAYER_CITY[name] || players.find(p => p.name === name)?.city || 'DC';

  function togglePlayer(ci, name) {
    setCouches(cs => cs.map((c, i) => {
      if (i !== ci) return c;
      const p = { ...c.players };
      if (name in p) delete p[name]; else p[name] = 0;
      return { players: p };
    }));
  }

  function setScore(ci, name, delta) {
    setCouches(cs => cs.map((c, i) => {
      if (i !== ci) return c;
      const p = { ...c.players };
      p[name] = Math.max(0, Math.min(66, (p[name] || 0) + delta));
      return { players: p };
    }));
  }

  async function handleSubmitClick() {
    if (isEditMode) { setShowConfirm(true); return; }
    setSubmitting(true);
    try {
      await insertGame(date, couches, cityOf);
      saveDraft(null);
      await reload();
      onSubmit(date, couches);
    } catch (e) {
      alert('Failed to save scores: ' + (e.message || e));
    } finally {
      setSubmitting(false);
    }
  }

  async function doReplaceDay() {
    setShowConfirm(false);
    setSubmitting(true);
    try {
      await replaceDay(date, couches, cityOf);
      await reload();
      onSubmit(date, couches);
    } catch (e) {
      alert('Failed to update scores: ' + (e.message || e));
    } finally {
      setSubmitting(false);
    }
  }

  async function doDeleteDay() {
    setShowDeleteConfirm(false);
    setSubmitting(true);
    try {
      await deleteDay(date);
      await reload();
      onDeleted?.(date);
    } catch (e) {
      alert('Failed to delete game: ' + (e.message || e));
    } finally {
      setSubmitting(false);
    }
  }

  const usedPlayers = new Set(couches.flatMap(c => Object.keys(c.players)));
  const couchTotals = couches.map(c => Object.values(c.players).reduce((a, b) => a + b, 0));
  const anyOver = couchTotals.some(t => t > 66);
  const anyEmpty = couches.some(c => Object.keys(c.players).length === 0);
  const anyScored = couchTotals.some(t => t > 0);
  // Per couch: whoever is furthest ahead of their target right now (👑).
  const couchLeaders = couches.map((c, ci) => {
    const names = Object.keys(c.players);
    if (!couchTotals[ci] || names.length < 2) return [];
    const vs = Object.fromEntries(names.map(n => [n, c.players[n] - parseFloat(goalScore(n, names, snapshot))]));
    const best = Math.max(...Object.values(vs));
    return names.filter(n => Math.abs(vs[n] - best) < 1e-9);
  });

  return (
    <div className="scroll fade">
      <div className="pad">
        {picking && <div className="lfg-title">LFG! <span>Who’s playing?</span></div>}
        {!isEditMode && step === 'score' && (
          <div className="game-head">
            <div>
              <div className="gh-date">{date === localToday() ? 'Tonight' : fmtDate(date)}</div>
              <div className="gh-sub">Tap + as you play, or fill it in at the end</div>
            </div>
            <span className="gh-change" onClick={() => setStep('pick')}>← Players</span>
          </div>
        )}
        {(isEditMode || picking) && <>
        <div className="field-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>Game Date</span>
          {isEditMode && onCancel && (
            <span style={{ color: 'var(--gold-soft)', cursor: 'pointer', fontSize: 12, fontWeight: 600, letterSpacing: 1 }}
              onClick={onCancel}>✕ Cancel</span>
          )}
        </div>
        {isEditMode
          ? <div className="date-in" style={{ color: 'var(--gold-bright)', opacity: 0.75, cursor: 'default' }}>
              {fmtDate(date)}
            </div>
          : <DateChoice value={date} onChange={setDate} disabled={submitting} />}
        </>}

        {couches.map((couch, ci) => (
          <div key={ci}>
            {(isEditMode || picking) && <>
            <div className="field-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>{isEditMode ? `Couch ${ci + 1} — Who Played This Screen?` : 'Players'}</span>
              {couches.length > 1 &&
                <span style={{ color: 'var(--red)', cursor: 'pointer' }}
                  onClick={() => setCouches(cs => cs.filter((_, i) => i !== ci))}>remove</span>}
            </div>
            </>}
            <div className={isEditMode ? 'couch-box' : ''}>
              {(isEditMode || picking) && <>
              <div className={`player-pick ${isEditMode ? '' : 'list'}`}>
                {orderedPlayers.map(({ name, regular }, i) => {
                  const sel = name in couch.players;
                  const takenElsewhere = usedPlayers.has(name) && !sel;
                  // Start "everyone else" on its own row after the viewer's group.
                  const firstOfRest = !regular && i > 0 && orderedPlayers[i - 1].regular;
                  return (
                    <Fragment key={name}>
                    {firstOfRest && <div className="pp-divider">Anyone else?</div>}
                    <button
                      className={`pp ${sel ? 'sel' : ''} ${regular ? 'mine' : ''}`}
                      disabled={takenElsewhere || submitting}
                      style={takenElsewhere ? { opacity: .25 } : {}}
                      onClick={() => togglePlayer(ci, name)}>{name}{!isEditMode && sel && <span className="pp-check">✓</span>}</button>
                    </Fragment>
                  );
                })}
                {/* Add Player button — visually subordinate */}
                <button
                  className="pp"
                  style={{ opacity: 0.55, fontSize: 11 }}
                  disabled={submitting}
                  onClick={() => setShowAddPlayer(true)}
                >+ Add Player</button>
              </div>
              {ci === 0 && onChangeMe && (
                <div className="hint" style={{ marginTop: 8 }}>
                  {me ? <>Sorted for {me} · </> : null}
                  <span style={{ textDecoration: 'underline', cursor: 'pointer' }} onClick={onChangeMe}>
                    {me ? 'Not you?' : 'Who are you? Sort players for you'}
                  </span>
                </div>
              )}
              </>}

              {scoring && Object.keys(couch.players).length > 0 &&
                <div style={{ marginTop: 12 }}>
                  {Object.keys(couch.players).map(name => {
                    const target = parseFloat(goalScore(name, Object.keys(couch.players), snapshot));
                    const vs = couch.players[name] - target;
                    const leading = couchLeaders[ci].includes(name);
                    if (!isEditMode) return (
                      <div className={`play-card ${leading ? 'leading' : ''} ${drag?.name === name ? 'dragging' : ''}`} key={name}
                        ref={el => { cardRefs.current[name] = el; }}
                        style={drag?.name === name ? { transform: `translateY(${drag.dy}px)` } : undefined}>
                        <div className="play-top">
                          <div className="drag-handle" aria-label={`Drag to reorder ${name}`}
                            onPointerDown={e => onHandleDown(e, ci, name)} onPointerMove={onHandleMove}
                            onPointerUp={onHandleUp} onPointerCancel={onHandleUp}>⋮⋮</div>
                          <Avatar name={name} size={36} />
                          <div className="play-info">
                            <div className="play-name">{name}{leading && ' 👑'}</div>
                            <div className="vs-line">
                              Target {target.toFixed(1)}
                              {couchTotals[ci] > 0 && <> · <span style={{ color: vs >= 0 ? 'var(--green)' : '#f0938e' }}>
                                {vs >= 0 ? '+' : '−'}{Math.abs(vs).toFixed(1)}</span></>}
                            </div>
                          </div>
                          <div className="play-score">{couch.players[name]}</div>
                        </div>
                        <div className="play-btns">
                          <button className="play-minus" onClick={() => setScore(ci, name, -1)}
                            disabled={submitting || couch.players[name] === 0}>−</button>
                          <button className="play-plus" onClick={() => setScore(ci, name, 1)}
                            disabled={submitting}>+</button>
                        </div>
                      </div>
                    );
                    return (
                    <div className={`score-row ${leading ? 'leading' : ''}`} key={name}>
                      <Avatar name={name} size={30} />
                      <div className="nm">
                        <div>{name}{leading && ' 👑'}</div>
                        <div className="vs-line">
                          Target {target.toFixed(1)}
                          {couchTotals[ci] > 0 && <> · <span style={{ color: vs >= 0 ? 'var(--green)' : '#f0938e' }}>
                            {vs >= 0 ? '+' : '−'}{Math.abs(vs).toFixed(1)}</span></>}
                        </div>
                      </div>
                      <div className="stepper">
                        <button onClick={() => setScore(ci, name, -1)} disabled={submitting}>–</button>
                        <div className="val">{couch.players[name]}</div>
                        <button onClick={() => setScore(ci, name, 1)} disabled={submitting}>+</button>
                      </div>
                    </div>);
                  })}
                  {couchTotals[ci] > 66 &&
                    <div className="total-chip bad">Over the max! ({couchTotals[ci]} / 66)</div>}
                </div>}
            </div>
          </div>
        ))}

        {isEditMode && (
          <button className="pp" style={{ width: '100%', marginBottom: 8 }}
            disabled={submitting}
            onClick={() => setCouches(cs => [...cs, { players: {} }])}>
            + Add Another Couch
          </button>
        )}
        {picking && (
          <button className="big-btn start-sticky" disabled={anyEmpty} onClick={() => setStep('score')}>
            {anyEmpty ? 'Pick who’s playing' : `Start game · ${Object.keys(couches[0].players).length} player${Object.keys(couches[0].players).length > 1 ? 's' : ''}`}
          </button>
        )}
        {scoring && <>
        <div className="hint">
          Target scores are based on past performance, and adjust as more games are played.
          New players start with a target near the family average.
        </div>
        <button className="big-btn" disabled={anyOver || anyEmpty || submitting}
          onClick={handleSubmitClick}>
          {submitting ? 'Saving…' : isEditMode ? 'Update Scores' : 'Submit Scores'}
        </button>
        {isEditMode && onDeleted && (
          <div className="hint" style={{ textAlign: 'center' }}>
            <span style={{ color: 'var(--red)', cursor: 'pointer', textDecoration: 'underline' }}
              onClick={() => !submitting && setShowDeleteConfirm(true)}>🗑 Delete this game night</span>
          </div>
        )}
        {!isEditMode && anyScored && (
          <div className="hint">
            Scores are saved on this phone as you go. ·{' '}
            {confirmReset
              ? <span style={{ color: 'var(--red)', cursor: 'pointer', textDecoration: 'underline' }} onClick={resetScores}>Tap again to reset all to 0</span>
              : <span style={{ cursor: 'pointer', textDecoration: 'underline' }} onClick={() => setConfirmReset(true)}>Reset scores</span>}
          </div>
        )}
        </>}
        {isEditMode && <div className="hint">
          Add a separate couch for each screen being played — Dawson Creek,
          Prince George and West Kelowna are usually their own couches.
        </div>}
      </div>

      {showAddPlayer && (
        <AddPlayerModal
          players={players}
          onAdd={async () => {
            await reload();
            setShowAddPlayer(false);
          }}
          onCancel={() => setShowAddPlayer(false)}
        />
      )}

      {showConfirm && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)',
          zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: '0 20px',
        }}>
          <div style={{
            background: 'linear-gradient(160deg,var(--panel),var(--jeop-deep))',
            border: '1px solid var(--line)', borderRadius: 16,
            padding: '22px 18px', width: '100%', maxWidth: 360,
            boxShadow: '0 12px 40px rgba(0,0,0,0.6)',
          }}>
            <div style={{
              fontFamily: "'Oswald',sans-serif", fontWeight: 700, fontSize: 15,
              letterSpacing: 1.5, textTransform: 'uppercase', color: 'var(--gold-soft)',
              marginBottom: 12,
            }}>Replace Scores?</div>
            <div style={{
              fontFamily: "'Oswald',sans-serif", fontSize: 13, color: 'var(--text)',
              lineHeight: 1.5, marginBottom: 20,
            }}>
              Replace all scores for {fmtDate(date)}? This updates the entire day.
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button className="pp" style={{ flex: 1, padding: '11px 0' }}
                onClick={() => setShowConfirm(false)}>Cancel</button>
              <button className="big-btn"
                style={{ flex: 2, marginTop: 0, padding: '11px 0', fontSize: 14 }}
                onClick={doReplaceDay}>Replace</button>
            </div>
          </div>
        </div>
      )}

      {showDeleteConfirm && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)',
          zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: '0 20px',
        }}>
          <div style={{
            background: 'linear-gradient(160deg,var(--panel),var(--jeop-deep))',
            border: '1px solid var(--line)', borderRadius: 16,
            padding: '22px 18px', width: '100%', maxWidth: 360,
            boxShadow: '0 12px 40px rgba(0,0,0,0.6)',
          }}>
            <div style={{
              fontFamily: "'Oswald',sans-serif", fontWeight: 700, fontSize: 15,
              letterSpacing: 1.5, textTransform: 'uppercase', color: 'var(--gold-soft)',
              marginBottom: 12,
            }}>Delete this game?</div>
            <div style={{
              fontFamily: "'Oswald',sans-serif", fontSize: 13, color: 'var(--text)',
              lineHeight: 1.5, marginBottom: 20,
            }}>
              This removes every couch and score for {fmtDate(date)}. It can't be undone.
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button className="pp" style={{ flex: 1, padding: '11px 0' }}
                onClick={() => setShowDeleteConfirm(false)}>Cancel</button>
              <button className="pp"
                style={{ flex: 1, padding: '11px 0', borderColor: 'var(--red)', color: '#f0938e' }}
                onClick={doDeleteDay}>Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
