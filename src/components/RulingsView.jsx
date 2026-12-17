import { useState, useEffect, useMemo, useCallback } from 'react';
import { fetchRulings, askRuling, castVote, resolveRuling } from '../db.js';
import { Avatar, fmtDate, nightName, localToday, DateChoice } from './shared.jsx';

// Must match resolve_ruling() in rulings_setup.sql.
const VOTES_TO_WIN = 3;
const WINDOW_MS = 24 * 60 * 60 * 1000;

function timeLeft(createdAt) {
  const ms = new Date(createdAt).getTime() + WINDOW_MS - Date.now();
  if (ms <= 0) return 'closing…';
  const h = Math.floor(ms / 3600000);
  return h >= 1 ? `${h}h left` : `${Math.max(1, Math.round(ms / 60000))}m left`;
}

// ── Ask form ─────────────────────────────────────────────────────────────────
function AskForm({ me, dates, initialDate, onDone, onCancel }) {
  // Starts on the last night you played, so there's usually nothing to pick.
  const [date, setDate] = useState(initialDate || dates[dates.length - 1] || localToday());
  const [pickDate, setPickDate] = useState(false);
  const [answer, setAnswer] = useState('');
  const [said, setSaid] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    if (!said.trim() || !answer.trim()) { setError('Fill in what you said and the answer.'); return; }
    if (!dates.includes(date)) { setError(`You have no score for ${fmtDate(date)} yet. Add it first.`); return; }
    setSaving(true);
    try {
      await askRuling({ date, player: me, answer: answer.trim(), said: said.trim(), note: note.trim() });
      onDone();
    } catch (e) {
      setError('Could not send it: ' + (e.message || e));
      setSaving(false);
    }
  }

  return (
    <div className="card ruling-form">
      <div className="ruling-form-title">Ask for a ruling</div>
      <div className="night-line">{nightName(date)}
        {!pickDate && <button className="link-btn" onClick={() => setPickDate(true)} disabled={saving}>Change night</button>}
      </div>
      {pickDate && <DateChoice value={date} onChange={d => { setDate(d); setError(''); }} disabled={saving} />}
      <div className="field-label">I said</div>
      <input className="date-in" value={said} maxLength={120} placeholder="e.g. Lee Harvey Oswald"
        onChange={e => { setSaid(e.target.value); setError(''); }} />
      <div className="field-label">The answer was</div>
      <input className="date-in" value={answer} maxLength={120} placeholder="e.g. Jack Ruby"
        onChange={e => { setAnswer(e.target.value); setError(''); }} />
      <div className="field-label">Make your case (optional)</div>
      <input className="date-in" value={note} maxLength={200} placeholder="Close enough, right?"
        onChange={e => setNote(e.target.value)} />
      {error && <div className="total-chip bad">{error}</div>}
      <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
        <button className="pp" style={{ flex: 1, padding: '11px 0' }} onClick={onCancel} disabled={saving}>Cancel</button>
        <button className="big-btn" style={{ flex: 2, marginTop: 0, padding: '11px 0', fontSize: 14 }}
          onClick={submit} disabled={saving}>{saving ? 'Sending…' : 'Ask the family'}</button>
      </div>
    </div>
  );
}

// ── One ruling card ──────────────────────────────────────────────────────────
function RulingCard({ r, me, onVote, busy }) {
  const yes = r.votes.filter(v => v.vote).map(v => v.voter);
  const no = r.votes.filter(v => !v.vote).map(v => v.voter);
  const mine = r.votes.find(v => v.voter === me);
  const open = r.status === 'open';
  const isMine = r.player === me;

  return (
    <div className={`card ruling ${r.status}`}>
      <div className="ruling-head">
        <Avatar name={r.player} size={32} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="ruling-who">{r.player} wants a point</div>
          <div className="ruling-date">{fmtDate(r.date)}</div>
        </div>
        {open
          ? <div className="ruling-badge open">{timeLeft(r.created_at)}</div>
          : <div className={`ruling-badge ${r.status}`}>
              {r.status === 'passed' ? 'Counted +1' : 'No point'} · {yes.length}–{no.length}
            </div>}
      </div>

      <div className="ruling-said">
        <div><span className="lbl">Said</span> “{r.said}”</div>
        <div><span className="lbl">Answer</span> {r.answer}</div>
        {r.note && <div className="ruling-note">{r.note}</div>}
      </div>

      {open && !isMine && me && (
        <div className="ruling-votes">
          <button className={`pp vote-yes ${mine?.vote === true ? 'sel' : ''}`} disabled={busy}
            onClick={() => onVote(r.id, true)}>👍 Count it · {yes.length}</button>
          <button className={`pp vote-no ${mine?.vote === false ? 'sel' : ''}`} disabled={busy}
            onClick={() => onVote(r.id, false)}>👎 No · {no.length}</button>
        </div>
      )}
      {open && (isMine || !me) && (
        <div className="ruling-tally">👍 {yes.length} · 👎 {no.length} — first to {VOTES_TO_WIN} wins</div>
      )}

      {(yes.length > 0 || no.length > 0) && (
        <div className="ruling-voters">
          {yes.length > 0 && <span>👍 {yes.join(', ')}</span>}
          {yes.length > 0 && no.length > 0 && <span> · </span>}
          {no.length > 0 && <span>👎 {no.join(', ')}</span>}
        </div>
      )}
    </div>
  );
}

// ── Main view ────────────────────────────────────────────────────────────────
export default function RulingsView({ me, onChangeMe, couches, reload, startAskDate = null, onAskDone = null, onRulings = null }) {
  const [rulings, setRulings] = useState(null);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState(!!startAskDate);
  const [busy, setBusy] = useState(false);

  // Nights this player has a score for, oldest first.
  const myDates = useMemo(() => {
    const ds = new Set();
    for (const c of couches || []) if (c.players.some(p => p.name === me)) ds.add(c.date);
    return [...ds].sort();
  }, [couches, me]);

  const load = useCallback(async () => {
    try {
      let list = await fetchRulings();
      // Close out any open ruling whose 24 hours are up.
      const expired = list.filter(r => r.status === 'open' &&
        Date.now() - new Date(r.created_at).getTime() >= WINDOW_MS);
      if (expired.length) {
        const results = await Promise.all(expired.map(r => resolveRuling(r.id)));
        if (results.includes('passed')) await reload();
        list = await fetchRulings();
      }
      setRulings(list);
      onRulings?.(list); // keeps the Rulings tab badge current
      setError('');
    } catch (e) {
      setError(e.message || String(e));
      setRulings(rs => rs || []);
    }
  }, [reload]);

  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load]);

  async function vote(id, v) {
    setBusy(true);
    try {
      await castVote(id, me, v);
      const result = await resolveRuling(id);
      if (result === 'passed') await reload();
      await load();
    } catch (e) {
      setError(e.message || String(e));
    } finally {
      setBusy(false);
    }
  }

  const open = (rulings || []).filter(r => r.status === 'open');
  const decided = (rulings || []).filter(r => r.status !== 'open');

  return (
    <div className="scroll fade">
      <div className="pad">
        <div className="hint" style={{ marginTop: 4, marginBottom: 12 }}>
          Said something close? The family votes. If it counts, you get +1.
        </div>

        {!me ? (
          <button className="big-btn" style={{ marginTop: 0 }} onClick={onChangeMe}>Who are you? Pick your name to ask or vote</button>
        ) : asking ? (
          <AskForm me={me} dates={myDates} initialDate={startAskDate}
            onDone={async () => { setAsking(false); await load(); onAskDone && onAskDone(); }}
            onCancel={() => { setAsking(false); onAskDone && onAskDone(); }} />
        ) : (
          <button className="big-btn" style={{ marginTop: 0 }} onClick={() => setAsking(true)}>⚖️ Ask for a ruling</button>
        )}

        {error && <div className="total-chip bad" style={{ marginTop: 10 }}>Couldn't load rulings: {error}</div>}
        {rulings === null && <div className="empty">Loading rulings…</div>}

        {open.length > 0 && <div className="section-title">Vote on these</div>}
        {open.map(r => <RulingCard key={r.id} r={r} me={me} onVote={vote} busy={busy} />)}

        {decided.length > 0 && <div className="section-title">Past rulings</div>}
        {decided.map(r => <RulingCard key={r.id} r={r} me={me} onVote={vote} busy={busy} />)}

        {rulings && rulings.length === 0 && !error &&
          <div className="empty" style={{ marginTop: 18 }}>No rulings yet. Everyone's been playing it straight.</div>}

        {me && <div className="hint" style={{ marginTop: 16 }}>
          You're {me} · <span style={{ textDecoration: 'underline', cursor: 'pointer' }} onClick={onChangeMe}>Not you?</span>
        </div>}
      </div>
    </div>
  );
}
