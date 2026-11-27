import { useMemo } from 'react';
import { dayResults, CITY_NAMES } from '../model.js';
import { Avatar, fmtDate, fmtIdx, idxColor } from './shared.jsx';

// One night's results, straight up (raw score) and handicapped (vs target).
// Shown after submitting scores.
export default function NightResultsView({ date, couches, ratingMap, onRuling, onDone }) {
  const res = useMemo(() => dayResults(date, couches, ratingMap), [date, couches, ratingMap]);
  const straight = [...res].sort((a, b) => b.score - a.score);
  const handicapped = [...res].sort((a, b) => b.index - a.index);
  const champ = handicapped.find(r => !r.provisional);
  const topScore = straight[0]?.score;

  return (
    <div className="scroll fade">
      <div className="pad">
        <div className="lfg-title">{fmtDate(date).replace(/, \d{4}$/, '')}<span>Game night results</span></div>

        {champ && (
          <div className="champ">
            <div className="crown">🏆</div>
            <div className="lbl">Handicapped winner</div>
            <div className="who">{champ.name}</div>
            <div className="idx" style={{ color: idxColor(champ.index) }}>
              {champ.score} vs a target of {champ.expected.toFixed(1)} ({fmtIdx(champ.index)})
            </div>
          </div>
        )}

        <div className="section-title">Handicapped</div>
        <div className="card" style={{ padding: '4px 2px' }}>
          {handicapped.map((r, i) => (
            <div className="lb-row" key={r.name}>
              <div className={`rank r${i + 1}`}>{i + 1}</div>
              <Avatar name={r.name} />
              <div className="lb-name">
                <div className="nm">{r.name} {r.provisional && <span className="prov">new</span>}</div>
                <div className="sub">{r.score} vs target {r.expected.toFixed(1)}</div>
              </div>
              <div className="lb-score" style={{ color: idxColor(r.index) }}>{fmtIdx(r.index)}</div>
            </div>
          ))}
        </div>

        <div className="section-title">Straight up</div>
        <div className="card" style={{ padding: '4px 2px' }}>
          {straight.map((r, i) => (
            <div className="lb-row" key={r.name}>
              <div className={`rank r${i + 1}`}>{i + 1}</div>
              <Avatar name={r.name} />
              <div className="lb-name">
                <div className="nm">{r.name}{r.score === topScore && ' 🔥'}</div>
                <div className="sub">{CITY_NAMES[r.city] || r.city}{r.size > 1 ? ` · vs ${r.size - 1}` : ' · solo'}</div>
              </div>
              <div className="lb-score">{r.score}</div>
            </div>
          ))}
        </div>

        {res.length === 0 && <div className="empty">No scores for this night yet.</div>}

        <button className="big-btn" onClick={onDone}>See standings</button>
        <div className="hint" style={{ marginBottom: 20 }}>
          Someone say something close?{' '}
          <span style={{ textDecoration: 'underline', cursor: 'pointer' }} onClick={onRuling}>Ask for a ruling</span>
        </div>
      </div>
    </div>
  );
}
