import { useState, useMemo } from 'react';
import { PLAYER_CITY, fc, expectedScore } from '../model.js';
import { insertGame, addPlayer, replaceDay } from '../db.js';
import { Avatar, fmtDate, localToday } from './shared.jsx';

// Target score preview for `name` on a couch — uses the same formula as dayResults.
function goalScore(name, playerNames, snapshot) {
  if (playerNames.length === 0) return '—';
  const idx = playerNames.indexOf(name);
  const ratings = playerNames.map(nm => { const r = snapshot[nm]; return r ? r.rating : fc(1); });
  const otherRatings = ratings.filter((_, i) => i !== idx);
  return expectedScore(ratings[idx], otherRatings).toFixed(1);
}

// Best snapshot from ratingMap for the selected date.
function snapshotForDate(ratingMap, date) {
  if (ratingMap[date]) return ratingMap[date];
  const keys = Object.keys(ratingMap).sort();
  let best = null;
  for (const k of keys) { if (k <= date) best = k; }
  return best ? ratingMap[best] : {};
}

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
  editDate = null, editCouches = null, onCancel = null }) {
  const isEditMode = !!editDate;
  const [date, setDate] = useState(editDate || localToday());
  const [couches, setCouches] = useState(() =>
    editCouches
      ? editCouches.map(c => ({ players: Object.fromEntries(c.players.map(p => [p.name, p.score])) }))
      : [{ players: {} }]
  );
  const [submitting, setSubmitting] = useState(false);
  const [showAddPlayer, setShowAddPlayer] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  // Ratings snapshot for the selected date.
  const snapshot = useMemo(() => snapshotForDate(ratingMap, date), [ratingMap, date]);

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

  const usedPlayers = new Set(couches.flatMap(c => Object.keys(c.players)));
  const couchTotals = couches.map(c => Object.values(c.players).reduce((a, b) => a + b, 0));
  const anyOver = couchTotals.some(t => t > 66);
  const anyEmpty = couches.some(c => Object.keys(c.players).length === 0);

  return (
    <div className="scroll fade">
      <div className="pad">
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
          : <input className="date-in" type="date" value={date}
              max={localToday()}
              onChange={e => setDate(e.target.value)} />}

        {couches.map((couch, ci) => (
          <div key={ci}>
            <div className="field-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Couch {ci + 1} — Who Played This Screen?</span>
              {couches.length > 1 &&
                <span style={{ color: 'var(--red)', cursor: 'pointer' }}
                  onClick={() => setCouches(cs => cs.filter((_, i) => i !== ci))}>remove</span>}
            </div>
            <div className="couch-box">
              <div className="player-pick">
                {players.map(({ name }) => {
                  const sel = name in couch.players;
                  const takenElsewhere = usedPlayers.has(name) && !sel;
                  return (
                    <button key={name}
                      className={`pp ${sel ? 'sel' : ''}`}
                      disabled={takenElsewhere || submitting}
                      style={takenElsewhere ? { opacity: .25 } : {}}
                      onClick={() => togglePlayer(ci, name)}>{name}</button>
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

              {Object.keys(couch.players).length > 0 &&
                <div style={{ marginTop: 12 }}>
                  {Object.keys(couch.players).map(name => (
                    <div className="score-row" key={name}>
                      <Avatar name={name} size={30} />
                      <div className="nm">{name}</div>
                      <div className="total-chip" style={{ margin: 0, flexShrink: 0 }}>
                        Target: {goalScore(name, Object.keys(couch.players), snapshot)}
                      </div>
                      <div className="stepper">
                        <button onClick={() => setScore(ci, name, -1)} disabled={submitting}>–</button>
                        <div className="val">{couch.players[name]}</div>
                        <button onClick={() => setScore(ci, name, 1)} disabled={submitting}>+</button>
                      </div>
                    </div>))}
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
        <div className="hint">
          Target scores are based on past performance, and adjust as more games are played.
          New players start with a target near the family average.
        </div>
        <button className="big-btn" disabled={anyOver || anyEmpty || submitting}
          onClick={handleSubmitClick}>
          {submitting ? 'Saving…' : isEditMode ? 'Update Scores' : 'Submit Scores'}
        </button>
        <div className="hint">
          Add a separate couch for each screen being played — Dawson Creek,
          Prince George and West Kelowna are usually their own couches.
        </div>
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
    </div>
  );
}
