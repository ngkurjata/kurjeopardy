import { useState, useMemo, useEffect } from 'react';
import { CITY_NAMES } from '../model.js';
import { FEATURES } from '../features.js';
import { nightRanking, medalTable, nightCounts, finalCounts, MIN_FOR_MEDALS } from '../medals.js';
import { Avatar, localToday, fmtDate, fmtIdx, fmtScore, idxColor } from './shared.jsx';

const FJ = FEATURES.finalJeopardy;
// Single nights live on the Results tab; Standings is the medal tables.
const PERIODS = [
  { id: 'week', label: 'Week' }, { id: 'month', label: 'Month' },
  { id: 'year', label: 'Year' }, { id: 'all', label: 'All time' },
  { id: 'records', label: 'Records' },
];
// Remembers the last view on this phone, so it opens the way you left it.
const VIEW_KEY = 'kurjeopardy.standings';
const loadView = () => { try { return JSON.parse(localStorage.getItem(VIEW_KEY)) || {}; } catch { return {}; } };
const oneOf = (v, list) => (list.includes(v) ? v : list[0]);
const RECORD_COUNT = 10;
// A city record needs at least this many of its players on the night.
const MIN_CITY_PLAYERS = 2;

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
const PERIOD_TITLE = { week: 'This week', month: 'This month', year: 'This year', all: 'All time', records: 'Best single nights' };

// All-time best single nights: [{ key, date, value, players?, place }], best first.
// Handicapped player records leave out new players (under 5 games), the same
// rule as the nightly handicapped winner. Partial games never count.
// City records only count nights with 2+ players from that city.
function recordNights(dates, couches, ratingMap, scope, mode) {
  const out = [];
  for (const d of dates) {
    for (const r of nightRanking(d, couches, ratingMap, scope, mode)) {
      if (scope === 'ind' && mode === 'hcp' && r.provisional) continue;
      if (scope === 'city' && r.players < MIN_CITY_PLAYERS) continue;
      out.push({ key: r.key, date: d, value: r.value, players: r.players });
    }
  }
  out.sort((a, b) => b.value - a.value || a.date.localeCompare(b.date));
  // Competition ranking: equal values share a place.
  out.forEach((r, i) => {
    r.place = i > 0 && Math.abs(r.value - out[i - 1].value) < 1e-9 ? out[i - 1].place : i + 1;
  });
  return out.filter(r => r.place <= RECORD_COUNT);
}

function Badge({ scope, k }) {
  return scope === 'ind'
    ? <Avatar name={k} size={34} />
    : <div className={`avatar city-${k}`} style={{ width: 34, height: 34, fontSize: 12 }}>{k}</div>;
}

export default function StandingsView({ couches, ratingMap }) {
  const [saved] = useState(loadView);
  const [scope, setScope] = useState(oneOf(saved.scope, ['ind', 'city']));
  const [mode, setMode] = useState(oneOf(saved.mode, ['hcp', 'pure']));
  const [period, setPeriod] = useState(oneOf(saved.period, PERIODS.map(p => p.id)));
  useEffect(() => {
    try { localStorage.setItem(VIEW_KEY, JSON.stringify({ scope, mode, period })); } catch { /* fine */ }
  }, [scope, mode, period]);
  const allDates = useMemo(() => [...new Set(couches.map(c => c.date))].sort(), [couches]);
  const records = useMemo(() => (period === 'records' ? recordNights(allDates, couches, ratingMap, scope, mode) : []),
    [period, allDates, couches, ratingMap, scope, mode]);
  const periodDates = useMemo(() => {
    if (period === 'records') return [];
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
          {PERIODS.map(p => (
            <button key={p.id} className={period === p.id ? 'on' : ''} onClick={() => setPeriod(p.id)}>{p.label}</button>
          ))}
        </div>
        <div className="seg-pair">
          <div className="seg">
            <button className={scope === 'ind' ? 'on' : ''} onClick={() => setScope('ind')}>Players</button>
            <button className={scope === 'city' ? 'on' : ''} onClick={() => setScope('city')}>Cities</button>
          </div>
          <div className="seg">
            <button className={mode === 'hcp' ? 'on' : ''} onClick={() => setMode('hcp')}>Handicapped</button>
            <button className={mode === 'pure' ? 'on' : ''} onClick={() => setMode('pure')}>Straight Up</button>
          </div>
        </div>
      </div>

        {period === 'records' ? (
        <div className="pad">
          <div className="section-title">{PERIOD_TITLE.records}</div>
          <div className="card rec-table">
            <div className="rec-row rec-head">
              <div className="mt-name">{scope === 'ind' ? 'Player' : 'City'}</div>
              <div className="rec-val">{mode === 'hcp' ? 'Vs target' : 'Score'}</div>
            </div>
            {records.map(r => (
              <div className="rec-row" key={`${r.key}:${r.date}`}>
                <div className="mt-name">
                  <span className={`mt-rank r${r.place}`}>{r.place}</span>
                  <Badge scope={scope} k={r.key} />
                  <span className="mt-nm">{nameOf(r.key)}<span className="mt-nights">
                    {fmtDate(r.date)}{scope === 'city' ? ` · ${r.players} player${r.players === 1 ? '' : 's'}` : ''}
                  </span></span>
                </div>
                <div className={`rec-val${r.place === 1 ? ' top' : ''}`}
                  style={mode === 'hcp' ? { color: idxColor(r.value) } : undefined}>
                  {mode === 'hcp' ? fmtIdx(r.value) : fmtScore(r.value)}
                </div>
              </div>
            ))}
            {records.length === 0 && <div className="empty">No games yet.</div>}
          </div>
          <details className="how"><summary>How it works</summary>
            The top {RECORD_COUNT} single-night {mode === 'hcp' ? 'scores vs target' : 'raw scores'} of all time
            {scope === 'city' ? ` (a city’s night is its players’ ${mode === 'hcp' ? 'average' : 'total'}, with at least ${MIN_CITY_PLAYERS} of them playing)` : ''}.
            {scope === 'ind' && mode === 'hcp' ? ' New players (under 5 games) are left out, as for the nightly winner.' : ''}
            {' '}Partial games don’t count.
          </details>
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
          <div className="hint">{mode === 'hcp' ? 'Handicapped: how far you beat your target.' : 'Straight Up: highest score wins.'}</div>
          <details className="how"><summary>How it works</summary>
            Each night: 1st = 🥇 3 pts, 2nd = 🥈 2 pts, 3rd = 🥉 1 pt{mode === 'hcp' ? ', ranked by score vs target' : ', ranked by raw score'}
            {scope === 'city' ? (mode === 'hcp' ? ' (cities use their players’ average)' : ' (cities use their players’ total)') : ''}.
            {' '}A night counts when at least {MIN_FOR_MEDALS[scope]} {scope === 'ind' ? 'players' : 'cities'} played.
            {scope === 'ind' && mode === 'hcp' ? ' New players (under 5 games) don’t earn medals yet.' : ''}
            {mode === 'hcp' ? ' Your target comes from your recent games and who you’re playing with.' : ''}
          </details>
        </div>
        )}
    </div>
  );
}
