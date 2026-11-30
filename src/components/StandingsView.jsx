import { useState, useMemo } from 'react';
import { CITY_NAMES, dayResults } from '../model.js';
import { FEATURES } from '../features.js';

const FJ = FEATURES.finalJeopardy;
const PARTIAL_TAG = FEATURES.partialGame;
import { nightRanking, medalTable, nightCounts, finalCounts, MIN_FOR_MEDALS } from '../medals.js';
import { Avatar, fmtDate, fmtIdx, idxColor, localToday, Ico } from './shared.jsx';

const MEDALS = { 1: '🥇', 2: '🥈', 3: '🥉' };
const PERIODS = [
  { id: 'day', label: 'Today' }, { id: 'week', label: 'Week' }, { id: 'month', label: 'Month' },
  { id: 'year', label: 'Year' }, { id: 'all', label: 'All time' },
];

function ymd(dt) {
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}
function periodStart(id) {
  const t = new Date();
  if (id === 'week') { t.setDate(t.getDate() - ((t.getDay() + 6) % 7)); return ymd(t); } // Monday
  if (id === 'month') return ymd(new Date(t.getFullYear(), t.getMonth(), 1));
  if (id === 'year') return ymd(new Date(t.getFullYear(), 0, 1));
  return '0000-00-00';
}
const PERIOD_TITLE = { week: 'This week', month: 'This month', year: 'This year', all: 'All time' };

function Badge({ scope, k }) {
  return scope === 'ind'
    ? <Avatar name={k} size={34} />
    : <div className={`avatar city-${k}`} style={{ width: 34, height: 34, fontSize: 12 }}>{k}</div>;
}

export default function StandingsView({ couches, ratingMap, lastDate, onEdit, me = '', startNight = null }) {
  const [scope, setScope] = useState('ind');   // ind | city
  const [mode, setMode] = useState('hcp');    // pure | hcp
  const [period, setPeriod] = useState('day');
  const allDates = useMemo(() => [...new Set(couches.map(c => c.date))].sort(), [couches]);
  const [nightIdx, setNightIdx] = useState(() => {
    const i = startNight ? allDates.indexOf(startNight) : -1;
    return i >= 0 ? i : null; // null = latest night
  });
  const ni = nightIdx ?? allDates.length - 1;
  const night = allDates[ni] || lastDate;

  const nightRows = useMemo(() => night ? nightRanking(night, couches, ratingMap, scope, mode) : [],
    [night, couches, ratingMap, scope, mode]);

  // Partial games show on the night but never get a place or medal.
  const partialRows = useMemo(() => night ? dayResults(night, couches, ratingMap, true).filter(r => r.partial) : [],
    [night, couches, ratingMap]);

  const periodDates = useMemo(() => {
    if (period === 'day') return [];
    const from = periodStart(period), to = localToday();
    return allDates.filter(d => d >= from && d <= to);
  }, [period, allDates]);
  const countedNights = useMemo(() => periodDates.filter(d =>
    nightCounts(nightRanking(d, couches, ratingMap, scope, mode), scope)).length,
    [periodDates, couches, ratingMap, scope, mode]);
  const nightCounted = nightCounts(nightRows, scope);
  const table = useMemo(() => period === 'day' ? [] : medalTable(periodDates, couches, ratingMap, scope, mode),
    [period, periodDates, couches, ratingMap, scope, mode]);

  const fjCounts = useMemo(() => period === 'day' ? {} : finalCounts(periodDates, couches, scope),
    [period, periodDates, couches, scope]);
  // Today's Final column: ✓ / ✗ for a player, right/marked for a city.
  const fjCell = r => scope === 'ind'
    ? (r.final === true ? <span className="fj-yes">✓</span> : r.final === false ? <span className="fj-no">✗</span> : <span className="fj-none">·</span>)
    : (r.fjMarked ? `${r.fjRight}/${r.fjMarked}` : <span className="fj-none">·</span>);

  const nameOf = k => scope === 'ind' ? k : (CITY_NAMES[k] || k);
  const fmtVal = r => mode === 'hcp' ? fmtIdx(r.value)
    : scope === 'ind' ? String(r.value) : r.value.toFixed(1);

  return (
    <div className="scroll fade">
      <div className="pad">
        <div className="seg">
          <button className={scope === 'ind' ? 'on' : ''} onClick={() => setScope('ind')}>Players</button>
          <button className={scope === 'city' ? 'on' : ''} onClick={() => setScope('city')}>Cities</button>
        </div>
        <div className="seg" style={{ marginTop: 6 }}>
          <button className={mode === 'hcp' ? 'on' : ''} onClick={() => setMode('hcp')}>Handicapped</button>
          <button className={mode === 'pure' ? 'on' : ''} onClick={() => setMode('pure')}>Straight Up</button>
        </div>
        <div className="seg" style={{ marginTop: 6 }}>
          {PERIODS.map(p => (
            <button key={p.id} className={period === p.id ? 'on' : ''} onClick={() => setPeriod(p.id)}>{p.label}</button>
          ))}
        </div>
      </div>

      {period === 'day' ? (
        <div className="pad">
          <div className="night-nav">
            <button className="nn-arrow" disabled={ni <= 0} onClick={() => setNightIdx(ni - 1)}>‹</button>
            <div className="nn-mid">
              <div className="nn-date">{night ? (night === localToday() ? 'Tonight' : fmtDate(night)) : 'No games yet'}</div>
              <div className="nn-sub">{mode === 'pure' ? 'Straight-up scores' : 'Score vs target'}{scope === 'city' ? ' · city average' : ''}</div>
            </div>
            <button className="nn-arrow" disabled={ni >= allDates.length - 1} onClick={() => setNightIdx(ni + 1)}>›</button>
          </div>
          {onEdit && night && (
            <div style={{ textAlign: 'right', margin: '-4px 2px 8px' }}>
              <button className="pp" style={{ fontSize: 11, padding: '4px 10px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                onClick={() => onEdit(night)}>{Ico.pencil} Edit this night</button>
            </div>
          )}
          <div className={`card${FJ ? ' fj-table' : ''}`} style={{ padding: '4px 2px' }}>
            {FJ && (nightRows.length > 0 || partialRows.length > 0) && (
              <div className="lb-row lb-colhead"><div className="rank" /><div className="avatar-sp" /><div className="lb-name" /><div className="fj-col">Final</div><div className="lb-score" /></div>
            )}
            {nightRows.map((r, i) => (
              <div className="lb-row" key={`${r.key}:${i}`}>
                <div className={`rank r${r.place}`}>{(nightCounted && MEDALS[r.place]) || r.place}</div>
                <Badge scope={scope} k={r.key} />
                <div className="lb-name">
                  <div className="nm">{nameOf(r.key)} {r.provisional && mode === 'hcp' && <span className="prov">new</span>}</div>
                  <div className="sub">
                    {scope === 'city' ? `${r.players} player${r.players > 1 ? 's' : ''}`
                      : mode === 'hcp' ? `${r.score} vs target ${r.expected.toFixed(1)}` : (CITY_NAMES[r.city] || r.city)}
                  </div>
                </div>
                {FJ && <div className="fj-col">{fjCell(r)}</div>}
                <div className="lb-score" style={mode === 'hcp' ? { color: idxColor(r.value) } : undefined}>{fmtVal(r)}</div>
              </div>
            ))}
            {scope === 'ind' && partialRows.map(r => (
              <div className="lb-row partial" key={'partial:' + r.name}>
                <div className="rank">–</div>
                <Avatar name={r.name} />
                <div className="lb-name">
                  <div className="nm">{r.name} {PARTIAL_TAG && <span className="prov">partial</span>}</div>
                  <div className="sub">{r.score} pts · {PARTIAL_TAG ? 'partial game, ' : ''}not ranked</div>
                </div>
                {FJ && <div className="fj-col">{fjCell(r)}</div>}
                <div className="lb-score">{mode === 'hcp' ? '—' : r.score}</div>
              </div>
            ))}
            {nightRows.length === 0 && partialRows.length === 0 && <div className="empty">No scores for this night.</div>}
          </div>
          {nightRows.length > 0 && !nightCounted && (
            <div className="hint">{PARTIAL_TAG && partialRows.length > 0 && scope === 'city' ? `${partialRows.length} partial-game player${partialRows.length > 1 ? 's' : ''} not counted. ` : ''}No medals this night. It needs at least {MIN_FOR_MEDALS[scope]} {scope === 'ind' ? 'players' : 'cities'} to count.</div>
          )}
        </div>
      ) : (
        <div className="pad">
          <div className="section-title" style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>{PERIOD_TITLE[period]}</span>
            <span style={{ color: '#8088c8', letterSpacing: 1 }}>{countedNights} night{countedNights === 1 ? '' : 's'}</span>
          </div>
          <div className={`card medal-table${FJ ? '' : ' no-fj'}`}>
            <div className="mt-row mt-head">
              <div className="mt-name">{scope === 'ind' ? 'Player' : 'City'}</div>
              {FJ && <><div className="mt-fj">Final ✓</div><div /></>}
              <div>🥇</div><div>🥈</div><div>🥉</div><div className="mt-pts">Pts</div>
            </div>
            {table.map((r, i) => (
              <div className="mt-row" key={r.key}>
                <div className="mt-name">
                  <span className={`mt-rank r${i + 1}`}>{i + 1}</span>
                  <Badge scope={scope} k={r.key} />
                  <span className="mt-nm">{nameOf(r.key)}<span className="mt-nights">{r.nights} night{r.nights === 1 ? '' : 's'}</span></span>
                </div>
                {FJ && <><div className="mt-fj">{fjCounts[r.key] || 0}</div><div /></>}
                <div className={r.gold ? 'mt-g' : 'mt-0'}>{r.gold}</div>
                <div className={r.silver ? 'mt-s' : 'mt-0'}>{r.silver}</div>
                <div className={r.bronze ? 'mt-b' : 'mt-0'}>{r.bronze}</div>
                <div className="mt-pts">{r.points}</div>
              </div>
            ))}
            {table.length === 0 && <div className="empty">No games in this period yet.</div>}
          </div>
          <div className="hint">
            Each night: 1st = 🥇 3 pts, 2nd = 🥈 2 pts, 3rd = 🥉 1 pt{mode === 'hcp' ? ', ranked by score vs target' : ', ranked by raw score'}
            {scope === 'city' ? ' (cities use their players’ average)' : ''}.
            {' '}A night counts when at least {MIN_FOR_MEDALS[scope]} {scope === 'ind' ? 'players' : 'cities'} played.
          </div>
        </div>
      )}
    </div>
  );
}
