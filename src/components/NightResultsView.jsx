import { useMemo } from 'react';
import { FEATURES } from '../features.js';
import { dayResults, CITY_NAMES } from '../model.js';
import { Avatar, fmtDate, fmtIdx, idxColor, localToday } from './shared.jsx';

// One night's results, straight up (raw score) and handicapped (vs target).
// Shown after submitting scores.
// With onDate, a ‹ › navigator steps through every game night (the Results tab).
export default function NightResultsView({ date, couches, ratingMap, onRuling, onDone, onDate = null }) {
  const allDates = useMemo(() => [...new Set(couches.map(c => c.date))].sort(), [couches]);
  const di = allDates.indexOf(date);
  const res = useMemo(() => dayResults(date, couches, ratingMap), [date, couches, ratingMap]);
  const straight = [...res].sort((a, b) => b.score - a.score);
  const handicapped = [...res].sort((a, b) => b.index - a.index);
  const champ = handicapped.find(r => !r.provisional);
  // New players (still provisional) can top the list but can't take the trophy.
  const newAhead = champ ? handicapped.slice(0, handicapped.indexOf(champ)).map(r => r.name) : [];
  const topScore = straight[0]?.score;
  // Partial games: listed without a place; no index (they don't count).
  const partial = useMemo(() => dayResults(date, couches, ratingMap, true).filter(r => r.partial), [date, couches, ratingMap]);
  const PartialRows = ({ pure }) => partial.map(r => (
    <div className="lb-row partial" key={'partial:' + r.name}>
      <div className="rank">–</div>
      <Avatar name={r.name} />
      <div className="lb-name">
        <div className="nm">{r.name} {FEATURES.partialGame && <span className="prov">partial</span>}</div>
        <div className="sub">{r.score} pts · {FEATURES.partialGame ? 'partial game, ' : ''}not ranked</div>
      </div>
      <div className="lb-score">{pure ? r.score : '—'}</div>
    </div>
  ));
  // Final Jeopardy right/wrong, for players someone marked.
  const finals = useMemo(() => {
    const ps = couches.filter(c => c.date === date).flatMap(c => c.players);
    return { right: ps.filter(p => p.final === true).map(p => p.name), wrong: ps.filter(p => p.final === false).map(p => p.name) };
  }, [date, couches]);

  return (
    <div className="scroll fade">
      <div className="pad">
        {onDate ? (
          <div className="night-nav">
            <button className="nn-arrow" aria-label="Previous night" disabled={di <= 0} onClick={() => onDate(allDates[di - 1])}>‹</button>
            <div className="nn-mid">
              <div className="nn-date">{date === localToday() ? 'Tonight' : fmtDate(date)}</div>
              <div className="nn-sub">Daily results</div>
            </div>
            <button className="nn-arrow" aria-label="Next night" disabled={di < 0 || di >= allDates.length - 1}
              onClick={() => onDate(allDates[di + 1])}>›</button>
          </div>
        ) : (
          <div className="lfg-title">{fmtDate(date).replace(/, \d{4}$/, '')}<span>Game night results</span></div>
        )}

        {champ && (
          <div className="champ">
            <div className="crown">🏆</div>
            <div className="lbl">Handicapped winner</div>
            <div className="who">{champ.name}</div>
            <div className="idx" style={{ color: idxColor(champ.index) }}>
              {champ.score} vs a target of {champ.expected.toFixed(1)} ({fmtIdx(champ.index)})
            </div>
            {newAhead.length > 0 && (
              <div className="champ-note">
                {newAhead.join(' and ')} finished higher but {newAhead.length > 1 ? 'are' : 'is'} new (under 5 games), so not eligible for the trophy yet.
              </div>
            )}
          </div>
        )}

        <div className="section-title">Handicapped</div>
        <div className="card" style={{ padding: '4px 2px' }}>
          {handicapped.map((r, i) => (
            <div className="lb-row" key={`${r.name}:${i}`}>
              <div className={`rank r${i + 1}`}>{i + 1}</div>
              <Avatar name={r.name} />
              <div className="lb-name">
                <div className="nm">{r.name} {r.provisional && <span className="prov">new</span>}</div>
                <div className="sub">{r.score} vs target {r.expected.toFixed(1)}</div>
              </div>
              <div className="lb-score" style={{ color: idxColor(r.index) }}>{fmtIdx(r.index)}</div>
            </div>
          ))}
          <PartialRows />
        </div>

        <div className="section-title">Straight up</div>
        <div className="card" style={{ padding: '4px 2px' }}>
          {straight.map((r, i) => (
            <div className="lb-row" key={`${r.name}:${i}`}>
              <div className={`rank r${i + 1}`}>{i + 1}</div>
              <Avatar name={r.name} />
              <div className="lb-name">
                <div className="nm">{r.name}{r.score === topScore && ' 🔥'}</div>
                <div className="sub">{CITY_NAMES[r.city] || r.city}{r.size > 1 ? ` · vs ${r.size - 1}` : ' · solo'}</div>
              </div>
              <div className="lb-score">{r.score}</div>
            </div>
          ))}
          <PartialRows pure />
        </div>

        {FEATURES.finalJeopardy && (finals.right.length > 0 || finals.wrong.length > 0) && <>
          <div className="section-title">Final Jeopardy</div>
          <div className="card fj-results">
            {finals.right.length > 0 && <div><span className="fj-mark right">✓</span> {finals.right.join(', ')}</div>}
            {finals.wrong.length > 0 && <div><span className="fj-mark wrong">✗</span> {finals.wrong.join(', ')}</div>}
          </div>
        </>}

        {res.length === 0 && partial.length === 0 && <div className="empty">No scores for this night yet.</div>}

        <button className="big-btn" onClick={onDone}>See standings</button>
        <div className="hint" style={{ marginBottom: 20 }}>
          Someone say something close?{' '}
          <span style={{ textDecoration: 'underline', cursor: 'pointer' }} onClick={onRuling}>Ask for a ruling</span>
        </div>
      </div>
    </div>
  );
}
