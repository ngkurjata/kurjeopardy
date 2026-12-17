import { useState, useMemo, useEffect, useRef, Fragment } from 'react';
import { PLAYER_CITY } from '../model.js';
import { goalScore, snapshotForDate } from '../targets.js';
import { loadDraft, saveDraft } from '../draft.js';
import { insertGame, addPlayer, replaceDay, deleteDay, partialSupported } from '../db.js';
import { Avatar, fmtDate, nightName, VsTarget, localToday, DateChoice } from './shared.jsx';
import { orderPlayersFor } from '../viewer.js';
import { FEATURES } from '../features.js';
import { useKeepAwake } from '../wakeLock.js';
import {
  loadLive, saveLive, useLiveGame, createLiveGame, fetchOpenLiveGames, fetchLiveScores,
  liveBump, liveAddPlayer, liveRemovePlayer, liveSetOrder, liveResetScores, liveSetDate,
  claimLiveSubmit, reopenLiveGame, cancelLiveGame, liveStartRound, fetchGhostGames, liveSetFinal, fetchSavedScores,
} from '../live.js';
import {
  ROUND_ORDER, ROUND_LABEL, ROUND_START_LABEL, ROUND_HINT, TIMED, currentRound, ghostScoresAt, fmtClock, demoGhostGames,
  estimatedScoreAt, demoEstimatedGhosts,
} from '../ghost.js';

// live_scores rows -> one couch, in card order, with this phone's unsent taps added on.
function couchFromRows(rows, pending = {}) {
  const sorted = [...rows].sort((a, b) => a.position - b.position);
  return { players: Object.fromEntries(sorted.map(r => [r.player, Math.max(0, r.score + (pending[r.player] || 0))])) };
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

// "Partial game" checkbox: saved, shown, but left out of ratings and medals.
function PartialCheck({ checked, onChange, disabled }) {
  if (!FEATURES.partialGame) return null;
  if (!partialSupported) return null; // database doesn't have the column yet
  return (
    <label className="partial-check">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} />
      <span>Partial game <small>(glitch / didn’t see the whole show)</small></span>
    </label>
  );
}

// live_scores rows -> { name: true|false } for players marked right/wrong on Final.
const finalsFromRows = rows => Object.fromEntries(
  rows.filter(r => typeof r.final_correct === 'boolean').map(r => [r.player, r.final_correct]));
const finalMark = v => (v === true ? ' ✓' : v === false ? ' ✗' : '');

// Final Jeopardy right/wrong: tap ✓ or ✗; tap the lit one again to clear.
function FinalToggle({ value, onChange, disabled }) {
  if (!FEATURES.finalJeopardy) return null;
  return (
    <div className="fj-toggle" role="group" aria-label="Final Jeopardy">
      <span className="fj-label">Final</span>
      <button className={value === true ? 'on right' : ''} disabled={disabled}
        aria-pressed={value === true} onClick={() => onChange(value === true ? null : true)}>✓</button>
      <button className={value === false ? 'on wrong' : ''} disabled={disabled}
        aria-pressed={value === false} onClick={() => onChange(value === false ? null : false)}>✗</button>
    </div>
  );
}

// Round clocks for a single-phone game (a live game keeps them in the database).
const ROUNDS_KEY = 'kurjeopardy.rounds';
function loadLocalRounds(date) {
  try {
    const r = JSON.parse(localStorage.getItem(ROUNDS_KEY) || 'null');
    return r && r.date === date ? r.starts : {};
  } catch { return {}; }
}
function saveLocalRounds(date, starts) {
  try { localStorage.setItem(ROUNDS_KEY, JSON.stringify({ date, starts })); } catch { /* fine */ }
}
// Simple Play: tap names, keep score right there, one Submit (no live game).
const SIMPLE = !FEATURES.liveGame;
const GHOST_DEMO = FEATURES.liveGame && typeof location !== 'undefined' && new URLSearchParams(location.search).has('ghostdemo');

function usePref(key, initial) {
  const [v, setV] = useState(() => {
    try { const s = localStorage.getItem(key); return s == null ? initial : JSON.parse(s); } catch { return initial; }
  });
  const set = x => { setV(x); try { localStorage.setItem(key, JSON.stringify(x)); } catch { /* fine */ } };
  return [v, set];
}

// ── Live leaderboard (pinned above the score cards) ──────────────────────────
// Rows keep a stable DOM order and slide to their rank with a transform, so
// rank changes animate. Ties share a place (1, 1, 3). Ghosts are players from
// other games on this date, replayed at the same point in the round.
const fmtScore = v => (Number.isInteger(v) ? String(v) : `~${v.toFixed(1)}`);
const fmtVs = v => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`;

function LiveBoard({ players, finals = {}, snapshot, ghosts = [], ghostsAvailable = false, demo = false }) {
  const [mode, setMode] = usePref('kurjeopardy.boardMode2', 'hcp');
  const [showGhosts, setShowGhosts] = usePref('kurjeopardy.showGhosts', true);
  const names = Object.keys(players);
  const rows = names.map(n => {
    const target = parseFloat(goalScore(n, names, snapshot));
    return { key: n, name: n, score: players[n], vs: players[n] - target, final: finals[n] };
  });
  if (showGhosts) for (const g of ghosts) {
    const target = parseFloat(goalScore(g.name, g.players, snapshot));
    rows.push({ key: `👻${g.key}`, name: g.name, score: g.score, vs: g.score - target, ghost: true, est: g.est, final: g.final });
  }
  for (const r of rows) r.rank = mode === 'hcp' ? r.vs : r.score;
  const ranked = [...rows].sort((a, b) => b.rank - a.rank || a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
  const place = {}, pos = {};
  ranked.forEach((r, i) => {
    pos[r.key] = i;
    place[r.key] = i > 0 && Math.abs(r.rank - ranked[i - 1].rank) < 0.05 ? place[ranked[i - 1].key] : i + 1;
  });
  const anyScored = rows.some(r => r.score > 0);
  const rowH = rows.length > 5 ? 26 : 32;
  return (
    <div className="lb">
      <div className="lb-head">
        <span>Leaderboard{demo && <span className="lb-demo">Demo ghosts</span>}</span>
        <div className="lb-toggle">
          <button className={mode === 'hcp' ? 'on' : ''} onClick={() => setMode('hcp')}>vs target</button>
          <button className={mode === 'pure' ? 'on' : ''} onClick={() => setMode('pure')}>straight up</button>
        </div>
      </div>
      <div className="lb-scroll" style={{ maxHeight: rowH * 5 + 2 }}>
        <div className="lb-rows" style={{ height: rowH * rows.length }}>
          {[...rows].sort((a, b) => a.key.localeCompare(b.key)).map(r => (
            <div key={r.key} className={`lb-row ${anyScored && place[r.key] === 1 ? 'first' : ''} ${r.ghost ? 'ghost' : ''}`}
              style={{ height: rowH, transform: `translateY(${pos[r.key] * rowH}px)` }}>
              <span className="lb-place">{anyScored ? place[r.key] : '–'}</span>
              <span className="lb-name">{r.ghost && '👻 '}{r.name}{r.est && <span className="lb-est">est.</span>}{r.final != null &&
                <span className={`lb-fj ${r.final ? 'right' : 'wrong'}`}>{finalMark(r.final)}</span>}</span>
              {/* Only the number for the selected mode (the header toggle says which). */}
              {mode === 'hcp'
                ? <span className="lb-main" style={{ color: r.vs >= 0 ? 'var(--green)' : '#f0938e' }}>{fmtVs(r.vs)}</span>
                : <span className="lb-main lb-main-score">{fmtScore(r.score)}</span>}
            </div>
          ))}
        </div>
      </div>
      {ghostsAvailable && (
        <label className="lb-ghost-toggle">
          <input type="checkbox" checked={showGhosts} onChange={e => setShowGhosts(e.target.checked)} /> Show ghosts
        </label>
      )}
    </div>
  );
}

// ── Add-Player Modal ──────────────────────────────────────────────────────────
// New players always play for Dawson Creek (see CITY_TEAM in model.js), so there's no city to ask for.
const NEW_PLAYER_CITY = 'DC';

function AddPlayerModal({ players, onAdd, onCancel }) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit() {
    const trimmed = name.trim();
    if (!trimmed) { setError('Name is required.'); return; }
    if (trimmed.length > 20) { setError('Name must be 20 characters or fewer.'); return; }
    if (players.some(p => p.name.toLowerCase() === trimmed.toLowerCase())) {
      setError("That name's already used."); return;
    }
    setSaving(true);
    try {
      await addPlayer(trimmed, NEW_PLAYER_CITY);
      onAdd(trimmed); // triggers reload() in parent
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
  editDate = null, editCouches = null, onCancel = null, onDeleted = null, onRemoteSubmitted = null }) {
  const isEditMode = !!editDate;
  useKeepAwake(!isEditMode); // screen stays on while keeping score
  // Resume a shared live game this phone is in, or else an in-progress game saved on this phone.
  const [liveRec] = useState(() => (editDate || SIMPLE ? null : loadLive()));
  const [draft] = useState(() => (editDate || liveRec ? null : loadDraft()));
  const [date, setDate] = useState(editDate || liveRec?.date || draft?.date || localToday());
  const [couches, setCouches] = useState(() =>
    editCouches
      ? editCouches.map(c => ({ players: Object.fromEntries(c.players.map(p => [p.name, p.score])), partial: !!c.partial }))
      : liveRec?.couches ? liveRec.couches
      : draft ? draft.couches
      : [{ players: me ? { [me]: 0 } : {} }]   // start with the viewer already picked
  );

  // ── Shared live game ──
  const [live, setLive] = useState(() => (liveRec ? { id: liveRec.id, mine: !!liveRec.mine } : null)); // { id, mine }
  const [liveHost, setLiveHost] = useState(liveRec?.host || '');
  const [notice, setNotice] = useState('');
  const [openGames, setOpenGames] = useState([]);
  const [starting, setStarting] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  // Round clocks: { J, DJ, FJ } start times (ms). roundsOn is false for a live
  // game until the database confirms round clocks exist.
  const [starts, setStarts] = useState(() => liveRec?.starts || (liveRec ? {} : loadLocalRounds(date)));
  const [roundsOn, setRoundsOn] = useState(() => !liveRec || !!liveRec.starts);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const clockOffset = useRef(0);  // server clock minus this phone's clock, when known
  const [ghostGames, setGhostGames] = useState(null);
  const [savedRows, setSavedRows] = useState(null);   // tonight's saved games rows (for estimated ghosts) // other games on this date, or null if unavailable
  const pending = useRef({});     // player -> taps sent but not yet confirmed
  const seq = useRef(0);          // bumps on every write so stale polls get ignored
  const ending = useRef(false);   // the game finished; stop reacting to updates
  const submittedHere = useRef(false);
  const submittedBy = useRef('');

  // If the viewer picks their name while this screen is open, pre-select them
  // on an untouched first couch.
  useEffect(() => {
    if (isEditMode || !me || live) return;
    setCouches(cs => (cs.length === 1 && Object.keys(cs[0].players).length === 0)
      ? [{ players: { [me]: 0 } }] : cs);
  }, [me, isEditMode]);
  const [submitting, setSubmitting] = useState(false);
  const [showAddPlayer, setShowAddPlayer] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [showDates, setShowDates] = useState(date !== localToday()); // date picker open
  const [showAll, setShowAll] = useState(false);       // list everyone, not just the usual players
  const [pickCouch, setPickCouch] = useState(null);    // edit: which couch's player list is open
  const [confirmReset, setConfirmReset] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  // New games are two steps: pick who's playing, then keep score (live or at the end).
  // 'pick' → 'score' (play live) or 'enter' (type final scores).
  const [step, setStep] = useState(() => (SIMPLE ? 'pick' : liveRec ? 'score' : draft ? (draft.mode === 'enter' ? 'enter' : 'score') : 'pick'));
  const picking = !isEditMode && step === 'pick';
  const scoring = isEditMode || step === 'score';
  const entering = !isEditMode && step === 'enter';
  // Which start button this phone used last (highlighted next time).
  const [playMode, setPlayMode] = useState(() => {
    try { return localStorage.getItem('kurjeopardy.playMode') || 'live'; } catch { return 'live'; }
  });
  function rememberMode(m) {
    setPlayMode(m);
    try { localStorage.setItem('kurjeopardy.playMode', m); } catch { /* fine */ }
  }
  // Enter-scores text per player ('' until typed), so an empty box isn't a 0.
  // Final Jeopardy right/wrong per player: { name: true|false } (unmarked = absent).
  const [partial, setPartial] = useState(false); // new games: saved as a partial game
  const gameSaved = useRef(false); // submitted: stop auto-saving the draft
  const [finals, setFinals] = useState(() => {
    if (editCouches) return Object.fromEntries(editCouches.flatMap(c => c.players)
      .filter(p => typeof p.final === 'boolean').map(p => [p.name, p.final]));
    return liveRec?.finals || draft?.finals || {};
  });
  function setFinal(name, value) {
    setFinals(f => {
      const n = { ...f };
      if (value == null) delete n[name]; else n[name] = value;
      return n;
    });
    if (live) liveWrite(() => liveSetFinal(live.id, name, value));
  }
  const [entry, setEntry] = useState(() =>
    draft?.mode === 'enter' ? Object.fromEntries(Object.entries(draft.couches[0].players).map(([n, v]) => [n, String(v)])) : {});

  function startEntering() {
    gameSaved.current = false;
    setPartial(false);
    rememberMode('enter');
    setEntry({});
    setFinals({});
    setCouches(cs => [{ players: Object.fromEntries(Object.keys(cs[0].players).map(n => [n, 0])) }]);
    setNotice('');
    setStep('enter');
  }

  function enterScore(name, text) {
    const t = text.replace(/\D/g, '').slice(0, 2);
    setEntry(e => ({ ...e, [name]: t }));
    setCouches(cs => [{ players: { ...cs[0].players, [name]: Math.min(66, parseInt(t || '0', 10)) } }]);
  }

  // Auto-save the tally on this phone as scores change (new entries only).
  useEffect(() => {
    if (!isEditMode && !gameSaved.current) saveDraft({ date, couches, finals, mode: step === 'enter' ? 'enter' : 'live' });
  }, [date, couches, finals, isEditMode, step]);

  // Remember the live game (and last-seen tally) so a refresh rejoins.
  useEffect(() => {
    if (live) saveLive({ ...live, host: liveHost, date, couches, finals, starts: roundsOn ? starts : null });
  }, [live, liveHost, date, couches, finals, starts, roundsOn]);

  // Single-phone games keep their round clocks on this phone.
  useEffect(() => {
    if (!isEditMode && !live) saveLocalRounds(date, starts);
  }, [isEditMode, live, date, starts]);

  // Round clock ticks once a second while a round is running.
  const round = currentRound(starts);
  useEffect(() => {
    if (isEditMode || step !== 'score' || !TIMED(round)) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [isEditMode, step, round]);
  const elapsed = TIMED(round) ? Math.max(0, now + clockOffset.current - starts[round]) : 0;

  // Ghosts: other live games on this date, refreshed every few seconds.
  useEffect(() => {
    if (isEditMode || step !== 'score') return;
    let alive = true;
    const load = () => {
      fetchGhostGames(date, live?.id).then(g => alive && setGhostGames(g)).catch(() => {});
      fetchSavedScores(date).then(rows => alive && setSavedRows(rows)).catch(() => {});
    };
    load();
    const t = setInterval(load, 5000);
    return () => { alive = false; clearInterval(t); };
  }, [isEditMode, step, date, live?.id]);

  const myNames = Object.keys(couches[0]?.players || {});
  const myNamesKey = myNames.join('|');
  const demoGames = useMemo(() => (GHOST_DEMO ? demoGhostGames(myNamesKey.split('|')) : []), [myNamesKey]);
  const demoEst = useMemo(() => (GHOST_DEMO ? demoEstimatedGhosts(myNamesKey.split('|')) : []), [myNamesKey]);
  const ghostRows = [];
  for (const g of [...(ghostGames || []), ...demoGames]) {
    const scores = ghostScoresAt(g.events, g.starts, round, elapsed, g.players, g.finished);
    for (const name of Object.keys(scores)) {
      if (myNames.includes(name)) continue; // already playing in this game
      ghostRows.push({ key: `${g.id}:${name}`, name, score: scores[name], players: g.players,
        final: round === 'FJ' ? g.finals?.[name] : undefined });
    }
  }
  // Estimated ghosts: scores saved for tonight by someone who didn't play live
  // (e.g. Enter scores). Spread over the round clock; see estimatedScoreAt.
  {
    const liveNames = new Set([...myNames, ...ghostRows.map(g => g.name)]);
    const couchOf = {};
    for (const row of savedRows || []) (couchOf[row.couch_id] ||= []).push(row.player);
    const est = [
      ...(savedRows || []).filter(row => row.partial !== true).map(row => ({ name: row.player, score: row.score, final: row.final_correct, players: couchOf[row.couch_id] })),
      ...demoEst,
    ];
    for (const e of est) {
      if (liveNames.has(e.name)) continue;
      liveNames.add(e.name);
      ghostRows.push({ key: `est:${e.name}`, name: e.name, score: estimatedScoreAt(e.score, e.final, round, elapsed),
        players: e.players, est: true, final: round === 'FJ' ? e.final ?? undefined : undefined });
    }
  }

  // Start (or restart) a round's clock. Live games share it through the database.
  async function startRound(r) {
    setConfirmRestart(false);
    const t0 = Date.now();
    setNow(t0);
    setStarts(s => ({ ...s, [r]: t0 + clockOffset.current }));
    if (!live) return;
    seq.current++;
    try {
      const serverMs = await liveStartRound(live.id, r);
      clockOffset.current = serverMs - (t0 + Date.now()) / 2;
      setStarts(s => ({ ...s, [r]: serverMs }));
    } catch (e) {
      setNotice('Couldn’t start the round clock: ' + (e.message || e));
    } finally { seq.current++; }
  }

  // Games other phones have going, offered on the pick screen.
  useEffect(() => {
    if (SIMPLE || isEditMode || live || step !== 'pick') return;
    let alive = true;
    const load = () => fetchOpenLiveGames().then(g => alive && setOpenGames(g)).catch(() => {});
    load();
    const t = setInterval(load, 5000);
    return () => { alive = false; clearInterval(t); };
  }, [isEditMode, live, step]);

  function clearLive() {
    saveLive(null);
    setLive(null);
    setLiveHost('');
    setStarts({});
    setFinals({});
    setRoundsOn(true);
    setConfirmRestart(false);
    setConfirmEnd(false);
    pending.current = {};
  }

  function backToStart(msg) {
    clearLive();
    saveDraft(null);
    setCouches([{ players: me ? { [me]: 0 } : {} }]);
    setDate(localToday());
    setStep('pick');
    setNotice(msg || '');
  }

  // Someone else submitted: wait for their scores to land, then show the night.
  async function finishRemote(gameDate) {
    for (let i = 0; i < 8 && !submittedBy.current; i++) {
      await sleep(1500);
      if (submittedBy.current) break;
      const data = await reload();
      if (i >= 1 && data?.some(c => c.date === gameDate)) break;
    }
    const by = submittedBy.current;
    gameSaved.current = true;
    clearLive();
    saveDraft(null);
    await reload();
    if (onRemoteSubmitted) onRemoteSubmitted(gameDate, by);
    else backToStart(`${by || 'Someone'} submitted the game ✓`);
  }

  function handleEnded(game) {
    if (ending.current || submittedHere.current) return;
    ending.current = true;
    if (game?.status === 'submitted') finishRemote(game.date || date);
    else backToStart(`${game?.host || liveHost || 'The host'} ended the live game.`);
  }

  const { phones, send } = useLiveGame(live?.id, me, {
    seq: () => seq.current,
    onSnapshot(game, rows, startSeq, roundStarts) {
      if (ending.current) return;
      if (!game || game.status !== 'open') { handleEnded(game || { status: 'cancelled' }); return; }
      setLiveHost(game.host);
      if (game.date && game.date !== date) setDate(game.date);
      if (startSeq !== seq.current) return; // a write of ours raced this read
      setRoundsOn(roundStarts != null);
      if (roundStarts) setStarts(roundStarts);
      if (dragRef.current) return;
      setCouches([couchFromRows(rows, pending.current)]);
      setFinals(finalsFromRows(rows));
    },
    onRow(row) {
      if (ending.current || dragRef.current) return;
      setCouches(cs => {
        const c = cs[0];
        if (!c || !(row.player in c.players)) return cs;
        return [{ players: { ...c.players, [row.player]: Math.max(0, row.score + (pending.current[row.player] || 0)) } }];
      });
      if ('final_correct' in row) setFinal2(row.player, row.final_correct);
    },
    onMessage(event, data) {
      if (event === 'submitted') {
        submittedBy.current = data?.by || 'Someone';
        if (ending.current) return;
        ending.current = true;
        finishRemote(data?.date || date);
      }
    },
  });

  // Apply a Final mark that came from another phone.
  function setFinal2(name, value) {
    setFinals(f => {
      if ((f[name] ?? null) === (value ?? null)) return f;
      const n = { ...f };
      if (typeof value === 'boolean') n[name] = value; else delete n[name];
      return n;
    });
  }

  // Run a write to the live game; reads that overlap it are ignored.
  async function liveWrite(fn) {
    seq.current++;
    try { await fn(); }
    catch (e) { setNotice('Couldn’t sync that change: ' + (e.message || e)); }
    finally { seq.current++; }
  }

  async function startGame() {
    if (live) { setStep('score'); return; }
    gameSaved.current = false;
    setPartial(false);
    rememberMode('live');
    const names = Object.keys(couches[0].players);
    setStarting(true);
    setStarts({});
    setFinals({});
    try {
      const id = await Promise.race([
        createLiveGame(date, me || names[0], names),
        sleep(6000).then(() => { throw new Error('timed out'); }),
      ]);
      ending.current = false;
      submittedHere.current = false;
      submittedBy.current = '';
      setStarts({});
      setRoundsOn(false); // until the first read confirms round clocks exist
      setLive({ id, mine: true });
      setLiveHost(me || names[0]);
      setNotice('');
    } catch {
      setNotice('Couldn’t go live, so scores stay on this phone only.');
    } finally {
      setStarting(false);
      setStep('score');
    }
  }

  async function joinGame(g) {
    gameSaved.current = false;
    setStarting(true);
    try {
      const rows = await fetchLiveScores(g.id);
      ending.current = false;
      submittedHere.current = false;
      submittedBy.current = '';
      pending.current = {};
      setStarts({});
      setRoundsOn(false);
      setDate(g.date);
      setCouches([couchFromRows(rows)]);
      setFinals(finalsFromRows(rows));
      setLive({ id: g.id, mine: !!me && g.host === me });
      setLiveHost(g.host);
      setNotice('');
      setStep('score');
    } catch (e) {
      setNotice('Couldn’t join: ' + (e.message || e));
    } finally {
      setStarting(false);
    }
  }

  async function endLiveGame() {
    if (live?.mine) {
      ending.current = true;
      try { await cancelLiveGame(live.id); } catch { /* it'll expire on its own */ }
    }
    backToStart('');
  }

  // Drag-to-reorder players on the score screen (by the ⋮⋮ handle).
  const cardRefs = useRef({});
  const dragRef = useRef(null);
  const couchesRef = useRef(couches);
  couchesRef.current = couches;
  const [drag, setDrag] = useState(null); // { name, dy } while dragging

  function movePlayer(ci, from, to) {
    setCouches(cs => cs.map((c, i) => {
      if (i !== ci) return c;
      const names = Object.keys(c.players);
      const [n] = names.splice(from, 1);
      names.splice(to, 0, n);
      return { ...c, players: Object.fromEntries(names.map(x => [x, c.players[x]])) };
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
    const d = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (live && d) {
      // Wait a tick so the last move has rendered, then save the new order.
      seq.current++;
      const id = live.id;
      setTimeout(() => liveWrite(() => liveSetOrder(id, Object.keys(couchesRef.current[d.ci].players))), 60);
    }
  }

  function resetScores() {
    setCouches(cs => cs.map(c => ({ ...c, players: Object.fromEntries(Object.keys(c.players).map(n => [n, 0])) })));
    setConfirmReset(false);
    if (live) { pending.current = {}; liveWrite(() => liveResetScores(live.id)); }
  }


  function changeDate(d) {
    setDate(d);
    if (live) liveWrite(() => liveSetDate(live.id, d));
  }

  // Ratings snapshot for the selected date.
  const snapshot = useMemo(() => snapshotForDate(ratingMap, date), [ratingMap, date]);

  // Player chips ordered for whoever is viewing (them, then their usual couch-mates).
  const orderedPlayers = useMemo(() => orderPlayersFor(players, history, me), [players, history, me]);

  // City lookup: static PLAYER_CITY first, then fetched players list.
  const cityOf = name =>
    PLAYER_CITY[name] || players.find(p => p.name === name)?.city || 'DC';

  // Simple Play: un-pick a player, checking first if they already have points.
  function removePicked(ci, name) {
    const v = couches[ci].players[name] || 0;
    if (v > 0 && !window.confirm(`Remove ${name}? Their ${v} point${v > 1 ? 's' : ''} will be cleared.`)) return;
    togglePlayer(ci, name);
  }

  function togglePlayer(ci, name) {
    if (live) {
      const names = Object.keys(couches[ci].players);
      if (names.includes(name)) liveWrite(() => liveRemovePlayer(live.id, name));
      else liveWrite(() => liveAddPlayer(live.id, name, names.length));
    }
    setCouches(cs => cs.map((c, i) => {
      if (i !== ci) return c;
      const p = { ...c.players };
      if (name in p) delete p[name]; else p[name] = 0;
      return { ...c, players: p };
    }));
  }

  function setScore(ci, name, delta) {
    if (live) {
      // Show the tap now; the database adds it atomically so phones never overwrite each other.
      const cur = couches[ci].players[name] || 0;
      if (cur + delta < 0 || cur + delta > 66) return;
      pending.current[name] = (pending.current[name] || 0) + delta;
      setCouches(cs => [{ players: { ...cs[0].players, [name]: Math.max(0, (cs[0].players[name] || 0) + delta) } }]);
      seq.current++;
      liveBump(live.id, name, delta)
        .then(v => {
          pending.current[name] = (pending.current[name] || 0) - delta;
          if (typeof v === 'number') setCouches(cs => (name in cs[0].players && !dragRef.current)
            ? [{ players: { ...cs[0].players, [name]: Math.max(0, v + (pending.current[name] || 0)) } }] : cs);
        })
        .catch(() => { pending.current[name] = (pending.current[name] || 0) - delta; })
        .finally(() => { seq.current++; });
      return;
    }
    setCouches(cs => cs.map((c, i) => {
      if (i !== ci) return c;
      const p = { ...c.players };
      p[name] = Math.max(0, Math.min(66, (p[name] || 0) + delta));
      return { ...c, players: p };
    }));
  }

  async function handleSubmitClick() {
    if (isEditMode) { setShowConfirm(true); return; }
    if (live) { submitLive(); return; }
    if (!anyScored && !window.confirm('Everyone is at 0. Submit anyway?')) return;
    setSubmitting(true);
    try {
      // Catch the same game being submitted twice, from this phone or another one.
      const latest = await reload();
      const already = (latest || []).filter(c => c.date === date).flatMap(c => c.players)
        .filter(p => usedPlayers.has(p.name));
      if (already.length) {
        const who = [...new Set(already.map(p => `${p.name} (${p.score})`))].join(', ');
        if (!window.confirm(`Already saved for ${fmtDate(date)}: ${who}.\n\nTo change a score, tap Cancel, then Results › Fix a score.\n\nSave a second score anyway?`)) return;
      }
      await insertGame(date, couches.map(c => ({ ...c, partial })), cityOf, finals);
      gameSaved.current = true;
      saveDraft(null);
      saveLocalRounds(date, {});
      await reload();
      onSubmit(date, couches);
    } catch (e) {
      alert('Failed to save scores: ' + (e.message || e));
    } finally {
      setSubmitting(false);
    }
  }

  // Shared game: claim the submit first so two phones can't both save it.
  async function submitLive() {
    const id = live.id;
    setSubmitting(true);
    try {
      const won = await claimLiveSubmit(id);
      if (!won) {
        setNotice('This game was already submitted from another phone.');
        handleEnded({ status: 'submitted', date });
        return;
      }
      submittedHere.current = true;
      const rows = await fetchLiveScores(id);
      const final = [{ ...couchFromRows(rows), partial }];
      try {
        await insertGame(date, final, cityOf, finalsFromRows(rows));
      } catch (e) {
        submittedHere.current = false;
        await reopenLiveGame(id);
        throw e;
      }
      gameSaved.current = true;
      try { await send('submitted', { by: me || 'Someone', date }); } catch { /* others see the status change */ }
      clearLive();
      saveDraft(null);
      await reload();
      onSubmit(date, final);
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
      await replaceDay(date, couches, cityOf, finals);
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

  // Names offered: the viewer and their usual couch-mates, until "Someone else…".
  const pickList = SIMPLE && !isEditMode && !showAll && orderedPlayers.some(p => p.regular)
    ? orderedPlayers.filter(p => p.regular) : orderedPlayers;
  const usedPlayers = new Set(couches.flatMap(c => Object.keys(c.players)));
  const couchTotals = couches.map(c => Object.values(c.players).reduce((a, b) => a + b, 0));
  const anyOver = couchTotals.some(t => t > 66);
  const anyEmpty = couches.some(c => Object.keys(c.players).length === 0);
  const allEntered = myNames.length > 0 && myNames.every(n => (entry[n] ?? '') !== '');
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
        {notice && <div className="live-notice" onClick={() => setNotice('')}>{notice}</div>}
        {picking && !live && openGames.length > 0 && (
          <div className="join-list">
            {openGames.map(g => (
              <button key={g.id} className="big-btn join-btn" disabled={starting} onClick={() => joinGame(g)}>
                <span><span className="live-dot">●</span>{g.host === me ? 'Rejoin your game' : `Join ${g.host}’s game`}</span>
                <span className="join-sub">
                  {g.players.join(', ') || 'No players yet'}{g.date !== localToday() ? ` · ${fmtDate(g.date)}` : ''}
                </span>
              </button>
            ))}
            <div className="pp-divider">Or start a new game</div>
          </div>
        )}
        {!SIMPLE && picking && <div className="lfg-title">LFG! <span>Who’s playing?</span></div>}
        {entering && (
          <div className="game-head">
            <div>
              <div className="gh-date">{date === localToday() ? 'Tonight' : fmtDate(date)}</div>
              <div className="gh-sub">Type each player’s final score</div>
            </div>
            <span className="gh-change" onClick={() => setStep('pick')}>← Players</span>
          </div>
        )}
        {!isEditMode && step === 'score' && (
          <div className="game-head">
            <div>
              <div className="gh-date">{date === localToday() ? 'Tonight' : fmtDate(date)}</div>
              <div className="gh-sub">
                {live && <span className="live-dot">● Live{phones > 1 ? ` · ${phones} phones` : ''}</span>}
                {live
                  ? (liveHost && !live.mine ? `${liveHost}’s game · anyone can tap` : 'Others can join from Play')
                  : 'Tap + as you play, or fill it in at the end'}
              </div>
            </div>
            <span className="gh-change" onClick={() => setStep('pick')}>← Players</span>
          </div>
        )}
        {!isEditMode && step === 'score' && roundsOn && (() => {
          const next = ROUND_ORDER[round ? ROUND_ORDER.indexOf(round) + 1 : 0];
          return (
            <div className="round-bar">
              <div className="rb-now">
                {round
                  ? <>{ROUND_LABEL[round]}{TIMED(round) && <span className="rb-clock">{fmtClock(elapsed)}</span>}</>
                  : <span className="rb-idle">Round clock not started</span>}
              </div>
              {next && <button className="rb-start" onClick={() => startRound(next)}>{ROUND_START_LABEL[next]}</button>}
              {next && <div className="rb-hint">{ROUND_HINT[next]}</div>}
              {round === 'FJ' && <div className="rb-hint">Mark Final right ✓ or wrong ✗ on each card. Marking doesn’t change the score; tap + if it counts as a point.</div>}
              {TIMED(round) && (confirmRestart
                ? <span className="rb-restart danger" onClick={() => startRound(round)}>Tap again to restart {ROUND_LABEL[round]} clock</span>
                : <span className="rb-restart" onClick={() => setConfirmRestart(true)}>↻ restart clock</span>)}
            </div>
          );
        })()}
        {!isEditMode && step === 'score' && myNames.length > 0 && (
          <LiveBoard players={couches[0].players} finals={finals} snapshot={snapshot} ghosts={ghostRows}
            ghostsAvailable={ghostRows.length > 0} demo={GHOST_DEMO} />
        )}
        {(isEditMode || picking) && <>
        <div className="game-head">
          <div>
            <div className="gh-date">{nightName(date)}</div>
            <div className="gh-sub">{isEditMode ? 'Fix the scores, then save' : 'Tap + for each right answer'}</div>
          </div>
          {isEditMode
            ? onCancel && <button className="link-btn" onClick={onCancel}>✕ Cancel</button>
            : !showDates && <button className="link-btn" onClick={() => setShowDates(true)}>Not tonight?</button>}
        </div>
        {!isEditMode && showDates && <DateChoice value={date} onChange={changeDate} disabled={submitting} />}
        </>}

        {couches.map((couch, ci) => (
          <div key={ci}>
            {(isEditMode || (picking && !SIMPLE)) && <>
            <div className="field-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>{isEditMode ? (couches.length > 1 ? `Couch ${ci + 1}` : 'Scores') : 'Players'}</span>
              {couches.length > 1 &&
                <span style={{ color: 'var(--red)', cursor: 'pointer' }}
                  onClick={() => setCouches(cs => cs.filter((_, i) => i !== ci))}>remove</span>}
            </div>
            </>}
            <div className={isEditMode ? 'couch-box' : ''}>
              {(picking || (isEditMode && (pickCouch === ci || !Object.keys(couch.players).length))) && <>
              <div className={`player-pick ${isEditMode ? '' : 'list'}`}>
                {/* Simple Play: picked players first, as score cards, in the order they were tapped. */}
                {SIMPLE && !isEditMode && Object.keys(couch.players).map(name => {
                    const names = Object.keys(couch.players);
                    const v = couch.players[name];
                    const target = parseFloat(goalScore(name, names, snapshot));
                    const leading = couchLeaders[ci].includes(name);
                    return (
                      <div className={`sp-card ${leading ? 'leading' : ''}`} key={name}>
                        <div className="sp-top">
                          <Avatar name={name} size={34} />
                          <div className="sp-info">
                            <div className="sp-name">{name}{leading && ' 👑'}</div>
                            <div className="vs-line">
                              Target {target.toFixed(1)}
                              {couchTotals[ci] > 0 && <> · <VsTarget score={v} target={target} /></>}
                            </div>
                          </div>
                          <div className="play-score">{v}</div>
                          <button className="sp-remove" aria-label={`Remove ${name}`} disabled={submitting}
                            onClick={() => removePicked(ci, name)}>✕</button>
                        </div>
                        <div className="play-btns">
                          <button className="play-minus" onClick={() => setScore(ci, name, -1)}
                            disabled={submitting || v === 0} aria-label={`${name} minus one`}>−</button>
                          <button className="play-plus" onClick={() => setScore(ci, name, 1)}
                            disabled={submitting} aria-label={`${name} plus one`}>+</button>
                        </div>
                      </div>
                    );
                })}
                {SIMPLE && !isEditMode && pickList.some(p => !(p.name in couch.players)) &&
                  <div className="pp-divider">{Object.keys(couch.players).length ? 'Who else is playing?' : 'Who’s playing?'}</div>}
                {pickList.map(({ name, regular }, i) => {
                  const sel = name in couch.players;
                  const takenElsewhere = usedPlayers.has(name) && !sel;
                  // Start "everyone else" on its own row after the viewer's group.
                  const firstOfRest = !regular && i > 0 && pickList[i - 1].regular &&
                    (!SIMPLE || isEditMode || orderedPlayers.slice(0, i).some(p => !(p.name in couch.players)));
                  if (SIMPLE && !isEditMode && sel) return null; // shown as a score card above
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
                {pickList.length < orderedPlayers.length &&
                  <button className="pp more" disabled={submitting} onClick={() => setShowAll(true)}>Someone else…</button>}
                {/* Add Player button — visually subordinate */}
                {pickList.length === orderedPlayers.length && <button
                  className="pp"
                  style={{ opacity: 0.75, fontSize: SIMPLE && !isEditMode ? 15 : 11 }}
                  disabled={submitting}
                  onClick={() => setShowAddPlayer(true)}
                >+ New player</button>}
              </div>
              {ci === 0 && onChangeMe && !SIMPLE && (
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
                        {round === 'FJ' && <FinalToggle value={finals[name]} onChange={v => setFinal(name, v)} disabled={submitting} />}
                      </div>
                    );
                    return (
                    <div className={`score-row ${leading ? 'leading' : ''}`} key={name}>
                      <Avatar name={name} size={30} />
                      <div className="nm">
                        <div>{name}{leading && ' 👑'}</div>
                        <div className="vs-line">
                          Target {target.toFixed(1)}
                          {couchTotals[ci] > 0 && <> · <VsTarget score={couch.players[name]} target={target} /></>}
                        </div>
                        <FinalToggle value={finals[name]} onChange={v => setFinal(name, v)} disabled={submitting} />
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
              {isEditMode && pickCouch !== ci && Object.keys(couch.players).length > 0 &&
                <button className="link-btn" disabled={submitting} onClick={() => setPickCouch(ci)}>Add or remove a player</button>}
              {isEditMode && (
                <PartialCheck checked={!!couch.partial} disabled={submitting}
                  onChange={v => setCouches(cs => cs.map((c, i) => (i === ci ? { ...c, partial: v } : c)))} />
              )}
            </div>
          </div>
        ))}

        {isEditMode && (
          <button className="pp" style={{ width: '100%', marginBottom: 8 }}
            disabled={submitting}
            onClick={() => setCouches(cs => [...cs, { players: {} }])}>
            + Add another couch
          </button>
        )}
        {SIMPLE && picking && <>
          {couchTotals[0] > 66 && <div className="total-chip bad">Over the max! ({couchTotals[0]} / 66)</div>}
          <button className="big-btn start-sticky" disabled={anyEmpty || anyOver || submitting} onClick={handleSubmitClick}>
            {submitting ? 'Saving…' : anyEmpty ? 'Tap who’s playing' : 'Submit scores'}
          </button>
        </>}
        {!SIMPLE && picking && (live || anyEmpty || starting) && (
          <button className="big-btn start-sticky" disabled={anyEmpty || starting} onClick={startGame}>
            {starting ? 'Starting…' : anyEmpty ? 'Pick who’s playing' : 'Back to scores'}
          </button>
        )}
        {!SIMPLE && picking && !live && !anyEmpty && !starting && (
          <div className="start-choice start-sticky">
            <button className={`big-btn ${playMode === 'live' ? '' : 'alt'}`} onClick={startGame}>
              ▶ Play live<span>Tap scores as you watch</span>
            </button>
            <button className={`big-btn ${playMode === 'enter' ? '' : 'alt'}`} onClick={startEntering}>
              ✏️ Enter scores<span>Type final scores</span>
            </button>
          </div>
        )}

        {entering && (
          <div style={{ marginTop: 10 }}>
            {myNames.map(name => {
              const target = parseFloat(goalScore(name, myNames, snapshot));
              const v = couches[0].players[name] || 0;
              return (
                <div className="enter-row" key={name}>
                  <Avatar name={name} size={34} />
                  <div className="enter-name">
                    <div>{name}</div>
                    <div className="vs-line">Target {target.toFixed(1)}</div>
                    <FinalToggle value={finals[name]} onChange={v => setFinal(name, v)} disabled={submitting} />
                  </div>
                  <button className="enter-step" disabled={submitting || !(entry[name] > 0)}
                    onClick={() => enterScore(name, String(Math.max(0, v - 1)))}>−</button>
                  <input className="enter-in" type="text" inputMode="numeric" pattern="[0-9]*" placeholder="–"
                    value={entry[name] ?? ''} disabled={submitting} aria-label={`${name}’s score`}
                    onChange={e => enterScore(name, e.target.value)} />
                  <button className="enter-step" disabled={submitting}
                    onClick={() => enterScore(name, String(Math.min(66, (entry[name] ? v : 0) + 1)))}>+</button>
                </div>
              );
            })}
            {couchTotals[0] > 66 && <div className="total-chip bad">Over the max! ({couchTotals[0]} / 66)</div>}
          </div>
        )}
        {entering && <>
          <PartialCheck checked={partial} onChange={setPartial} disabled={submitting} />
          <button className="big-btn" disabled={anyOver || submitting || !allEntered} onClick={handleSubmitClick}>
            {submitting ? 'Saving…' : allEntered ? 'Submit Scores' : 'Enter every score'}
          </button>
          <div className="hint">Type 0 for anyone who didn’t get one.</div>
        </>}
        {scoring && <>
        {!isEditMode && <div className="hint">
          Target scores are based on past performance, and adjust as more games are played.
          New players start with a target near the family average.
        </div>}
        {!isEditMode && <PartialCheck checked={partial} onChange={setPartial} disabled={submitting} />}
        <button className="big-btn" disabled={anyOver || anyEmpty || submitting}
          onClick={handleSubmitClick}>
          {submitting ? 'Saving…' : isEditMode ? 'Save changes' : 'Submit Scores'}
        </button>
        {isEditMode && onDeleted && (
          <div className="hint" style={{ textAlign: 'center' }}>
            <span style={{ color: 'var(--red)', cursor: 'pointer', textDecoration: 'underline' }}
              onClick={() => !submitting && setShowDeleteConfirm(true)}>🗑 Delete this game night</span>
          </div>
        )}
        {!isEditMode && (anyScored || live) && (
          <div className="hint">
            {live ? 'Live: taps from every joined phone count.' : 'Scores are saved on this phone as you go.'}
            {anyScored && <> ·{' '}
              {confirmReset
                ? <span style={{ color: 'var(--red)', cursor: 'pointer', textDecoration: 'underline' }} onClick={resetScores}>
                    Tap again to reset {live ? 'everyone’s scores' : 'all'} to 0</span>
                : <span style={{ cursor: 'pointer', textDecoration: 'underline' }} onClick={() => setConfirmReset(true)}>Reset scores</span>}</>}
            {live && <> ·{' '}
              {confirmEnd
                ? <span style={{ color: 'var(--red)', cursor: 'pointer', textDecoration: 'underline' }} onClick={endLiveGame}>
                    {live.mine ? 'Tap again to end it for everyone' : 'Tap again to leave'}</span>
                : <span style={{ cursor: 'pointer', textDecoration: 'underline' }} onClick={() => setConfirmEnd(true)}>
                    {live.mine ? 'End live game' : 'Leave game'}</span>}</>}
          </div>
        )}
        </>}
        {isEditMode && <div className="hint">
          A couch is everyone watching on the same TV.
        </div>}
      </div>

      {showAddPlayer && (
        <AddPlayerModal
          players={players}
          onAdd={async name => {
            await reload();
            if (SIMPLE && !isEditMode) togglePlayer(0, name); // they're playing, so pick them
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
