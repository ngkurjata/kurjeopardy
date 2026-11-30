import { useState, useMemo } from 'react';
import { CITY_NAMES } from '../model.js';
import { FEATURES } from '../features.js';
import { nightRanking, medalTable, nightCounts, finalCounts, MIN_FOR_MEDALS } from '../medals.js';
import { Avatar, localToday } from './shared.jsx';

const FJ = FEATURES.finalJeopardy;
// Single nights live on the Results tab; Standings is the medal tables.
const PERIODS = [
  { id: 'week', label: 'Week' }, { id: 'month', label: 'Month' },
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

export default function StandingsView({ couches, ratingMap }) {
  const [scope, setScope] = useState('ind');   // ind | city
  const [mode, setMode] = useState('hcp');    // pure | hcp
  const [period, setPeriod] = useState('week');
  const allDates = useMemo(() => [...new Set(couches.map(c => c.date))].sort(), [couches]);
  const periodDates = useMemo(() => {
    const from = periodStart(period), to = localToday();
    return allDates.filter(d => d >= from && d <= to);
  }, [period, allDates]);
  const countedNights = useMemo(() => periodDates.filter(d =>
    nightCounts(nightRanking(d, couches, ratingMap, scope, mode), scope)).length,
    [periodDates, couches, ratingMap, scope, mode]);
  const table = useMemo(() => medalTable(periodDates, couches, ratingMap, scope, mode),
    [period, periodDates, couches, ratingMap, scope, mode]);

  const fjCounts = useMemo(() => (FJ ? finalCounts(periodDates, couches, scope) : {}),
    [periodDates, couches, scope]);
  const nameOf = k => scope === 'ind' ? k : (CITY_NAMES[k] || k);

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
    </div>
  );
}
