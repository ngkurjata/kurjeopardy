import { useMemo } from 'react';
import { CITY_NAMES, dayResults } from '../model.js';
import { Avatar, fmtDate, fmtIdx, idxColor, isEditable, Ico } from './shared.jsx';

export default function TodayView({ couches, ratingMap, lastDate, onEdit }) {
  const res = useMemo(
    () => dayResults(lastDate, couches, ratingMap).sort((a, b) => b.index - a.index),
    [lastDate, couches, ratingMap]
  );
  const eligible = res.filter(r => !r.provisional);
  const winner = eligible[0];

  const cityResults = useMemo(() => {
    const byCity = {};
    for (const r of res) {
      if (!byCity[r.city]) byCity[r.city] = { sum: 0, n: 0 };
      byCity[r.city].sum += r.index;
      byCity[r.city].n++;
    }
    return Object.entries(byCity)
      .map(([city, v]) => ({ city, avg: v.sum / v.n }))
      .sort((a, b) => b.avg - a.avg);
  }, [res]);
  const cityWinner = cityResults[0];

  return (
    <div className="scroll fade">
      <div className="pad">
        <div className="section-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>Latest Game Night · {fmtDate(lastDate)}</span>
          {onEdit && isEditable(lastDate) && (
            <button className="pp" style={{ fontSize: 11, padding: '4px 10px', opacity: 0.7, display: 'flex', alignItems: 'center', gap: 4 }}
              onClick={() => onEdit(lastDate)}>
              {Ico.pencil} Edit
            </button>
          )}
        </div>
        {winner &&
          <div className="champ">
            <div className="crown">🏆</div>
            <div className="lbl">Winner of the Day</div>
            <div className="who">{winner.name}</div>
            <div className="idx" style={{ color: idxColor(winner.index) }}>
              {winner.size === 1
                ? `With a solo score of ${winner.score}, ${winner.name} ${winner.index >= 0 ? 'exceeded' : 'fell short of'} expectations by ${Math.abs(Math.round(winner.index))}%!`
                : `With a score of ${winner.score} against ${winner.size - 1} other player${winner.size - 1 === 1 ? '' : 's'}, ${winner.name} ${winner.index >= 0 ? 'exceeded' : 'fell short of'} expectations by ${Math.abs(Math.round(winner.index))}%!`}
            </div>
          </div>}

        <div className="card" style={{ padding: '4px 2px' }}>
          {res.map((r, i) => (
            <div className="lb-row" key={r.name + i}>
              <div className={`rank r${i + 1}`}>{i + 1}</div>
              <Avatar name={r.name} />
              <div className="lb-name">
                <div className="nm">{r.name} {r.provisional &&
                  <span className="prov">new</span>}</div>
              </div>
              <div style={{ width: 72, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 4 }}>
                <span style={{ fontFamily: "'Anton',sans-serif", fontSize: 22, color: 'var(--gold-bright)', lineHeight: 1 }}>{r.score}</span>
                <span style={{ fontFamily: "'Oswald',sans-serif", fontSize: 12, color: '#5b63a8', lineHeight: 1, whiteSpace: 'nowrap' }}>
                  {r.size === 1 ? 'solo' : `v${r.size - 1} other${r.size - 1 === 1 ? '' : 's'}`}
                </span>
              </div>
              <div className="lb-score" style={{ color: idxColor(r.index), width: 62, textAlign: 'right' }}>
                {fmtIdx(r.index)}
              </div>
            </div>))}
        </div>
      </div>

      <div className="pad">
        {cityWinner &&
          <div className="champ">
            <div className="crown">🏙️</div>
            <div className="lbl">City Winner of the Night</div>
            <div className="who">{CITY_NAMES[cityWinner.city]}</div>
            <div className="idx" style={{ color: idxColor(cityWinner.avg) }}>
              Average Performance {fmtIdx(cityWinner.avg)}
            </div>
          </div>}
        <div className="section-title">City Scores</div>
        <div className="card" style={{ padding: '4px 2px' }}>
          {cityResults.map((c, i) => (
            <div className="lb-row" key={c.city}>
              <div className={`rank r${i + 1}`}>{i + 1}</div>
              <div className={`avatar city-${c.city}`} style={{ width: 38, height: 38, fontSize: 14 }}>
                {c.city}
              </div>
              <div className="lb-name">
                <div className="nm">{CITY_NAMES[c.city]}</div>
              </div>
              <div className="lb-score" style={{ color: idxColor(c.avg) }}>{fmtIdx(c.avg)}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
