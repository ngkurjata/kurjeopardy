import { useMemo, useState } from 'react';
import { FEATURES } from '../features.js';
import { dayResults, CITY_NAMES } from '../model.js';
import { nightRanking, MIN_FOR_MEDALS } from '../medals.js';
import { Avatar, fmtDate, fmtIdx, idxColor, localToday, Ico } from './shared.jsx';

const SORT_KEY = 'kurjeopardy.resultsSort';
const loadSort = () => { try { return localStorage.getItem(SORT_KEY) === 'hcp' ? 'hcp' : 'pure'; } catch { return 'pure'; } };
const saveSort = s => { try { localStorage.setItem(SORT_KEY, s); } catch { /* fine */ } };

// Everyone tied for the top value (ties share the win).
function topOf(rows, value) {
  if (!rows.length) return [];
  const best = Math.max(...rows.map(value));
  return rows.filter(r => Math.abs(value(r) - best) < 1e-9);
}

function WinnerBox({ title, sub, names, value, valueColor, note }) {
  return (
    <div className="wb">
      <div className="wb-title">{title}</div>
      {names.length ? <>
        <div className="wb-who">{names.join(' & ')}</div>
        {sub && <div className="wb-sub">{sub}</div>}
        <div className="wb-val" style={valueColor ? { color: valueColor } : undefined}>{value}</div>
      </> : <div className="wb-who wb-none">—</div>}
      {note && <div className="wb-note">{note}</div>}
    </div>
  );
}

// One night's results: four winner boxes, then one list with both the
// straight-up score and the handicapped index on each row.
// With onDate, a ‹ › navigator steps through every game night (the Results tab).
export default function NightResultsView({ date, couches, ratingMap, onRuling, onDone, onDate = null, onEdit = null }) {
  const allDates = useMemo(() => [...new Set(couches.map(c => c.date))].sort(), [couches]);
  const di = allDates.indexOf(date);
  const [sort, setSortState] = useState(loadSort);
  const setSort = s => { setSortState(s); saveSort(s); };

  const res = useMemo(() => dayResults(date, couches, ratingMap), [date, couches, ratingMap]);
  // Partial games: listed at the bottom without a place (they don't count).
  const partial = useMemo(() => dayResults(date, couches, ratingMap, true).filter(r => r.partial), [date, couches, ratingMap]);
  const cityPure = useMemo(() => nightRanking(date, couches, ratingMap, 'city', 'pure'), [date, couches, ratingMap]);
  const cityHcp = useMemo(() => nightRanking(date, couches, ratingMap, 'city', 'hcp'), [date, couches, ratingMap]);

  // Winners
  const purePlayers = topOf(res, r => r.score);
  const eligible = res.filter(r => !r.provisional);
  const hcpPlayers = topOf(eligible, r => r.index);
  const hcpBest = hcpPlayers.length ? hcpPlayers[0].index : null;
  const newAhead = hcpBest == null ? [] : res.filter(r => r.provisional && r.index > hcpBest + 1e-9).map(r => r.name);
  const enoughCities = cityPure.length >= MIN_FOR_MEDALS.city;
  const pureCities = enoughCities ? cityPure.filter(c => c.place === 1) : [];
  const hcpCities = enoughCities ? cityHcp.filter(c => c.place === 1) : [];
  const cityOfNames = rs => [...new Set(rs.map(r => CITY_NAMES[r.city] || r.city))].join(' & ');

  // The list, sorted by the chosen number; ties share a place.
  const value = r => (sort === 'pure' ? r.score : r.index);
  const rows = [...res].sort((a, b) => value(b) - value(a) || a.name.localeCompare(b.name));
  const place = [];
  rows.forEach((r, i) => {
    place[i] = i > 0 && Math.abs(value(r) - value(rows[i - 1])) < 1e-9 ? place[i - 1] : i + 1;
  });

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
        {onEdit && res.length + partial.length > 0 && (
          <div style={{ textAlign: 'right', margin: '-4px 2px 8px' }}>
            <button className="pp" style={{ fontSize: 11, padding: '4px 10px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
              onClick={() => onEdit(date)}>{Ico.pencil} Edit this night</button>
          </div>
        )}

        {res.length > 0 && (
          <div className="wb-grid">
            <WinnerBox title="Straight Up · Player" names={purePlayers.map(r => r.name)}
              sub={cityOfNames(purePlayers)} value={purePlayers[0]?.score} />
            <WinnerBox title="Straight Up · City" names={pureCities.map(c => CITY_NAMES[c.key] || c.key)}
              value={pureCities[0]?.value.toFixed(1)} note={enoughCities ? null : `needs ${MIN_FOR_MEDALS.city} cities`} />
            <WinnerBox title="Handicapped · Player" names={hcpPlayers.map(r => r.name)}
              sub={cityOfNames(hcpPlayers)} value={hcpBest == null ? '' : fmtIdx(hcpBest)}
              valueColor={hcpBest == null ? undefined : idxColor(hcpBest)}
              note={hcpPlayers.length === 0 ? 'no eligible players yet'
                : newAhead.length ? `${newAhead.join(', ')} higher but new (under 5 games)` : null} />
            <WinnerBox title="Handicapped · City" names={hcpCities.map(c => CITY_NAMES[c.key] || c.key)}
              value={hcpCities.length ? fmtIdx(hcpCities[0].value) : ''}
              valueColor={hcpCities.length ? idxColor(hcpCities[0].value) : undefined}
              note={enoughCities ? null : `needs ${MIN_FOR_MEDALS.city} cities`} />
          </div>
        )}

        {res.length + partial.length > 0 && <>
          <div className="res-sort">
            <span>Sort</span>
            <div className="seg">
              <button className={sort === 'pure' ? 'on' : ''} onClick={() => setSort('pure')}>Straight Up</button>
              <button className={sort === 'hcp' ? 'on' : ''} onClick={() => setSort('hcp')}>Handicapped</button>
            </div>
          </div>
          <div className="card res-list">
            <div className="res-row res-head">
              <div className="res-place" /><div className="res-name" />
              <div className={`res-num ${sort === 'pure' ? 'on' : ''}`}>Score</div>
              <div className={`res-num ${sort === 'hcp' ? 'on' : ''}`}>Hcp</div>
            </div>
            {rows.map((r, i) => (
              <div className="res-row" key={`${r.name}:${i}`}>
                <div className={`res-place r${place[i]}`}>{place[i]}</div>
                <Avatar name={r.name} size={30} />
                <div className="res-name">
                  <div className="nm">{r.name}{r.provisional && <span className="prov">new</span>}</div>
                  <div className="sub">{CITY_NAMES[r.city] || r.city}{r.size > 1 ? ` · vs ${r.size - 1}` : ' · solo'}</div>
                </div>
                <div className={`res-num score ${sort === 'pure' ? 'on' : ''}`}>{r.score}</div>
                <div className={`res-num ${sort === 'hcp' ? 'on' : ''}`} style={{ color: idxColor(r.index) }}>{fmtIdx(r.index)}</div>
              </div>
            ))}
            {partial.map((r, i) => (
              <div className="res-row partial" key={`partial:${r.name}:${i}`}>
                <div className="res-place">–</div>
                <Avatar name={r.name} size={30} />
                <div className="res-name">
                  <div className="nm">{r.name}{FEATURES.partialGame && <span className="prov">partial</span>}</div>
                  <div className="sub">not ranked</div>
                </div>
                <div className="res-num">{r.score}</div>
                <div className="res-num">—</div>
              </div>
            ))}
          </div>
        </>}

        {FEATURES.finalJeopardy && (finals.right.length > 0 || finals.wrong.length > 0) && <>
          <div className="section-title">Final Jeopardy</div>
          <div className="card fj-results">
            {finals.right.length > 0 && <div><span className="fj-mark right">✓</span> {finals.right.join(', ')}</div>}
            {finals.wrong.length > 0 && <div><span className="fj-mark wrong">✗</span> {finals.wrong.join(', ')}</div>}
          </div>
        </>}

        {res.length === 0 && partial.length === 0 && <div className="empty">No scores for this night yet.</div>}

        {onDone && <button className="big-btn" onClick={onDone}>See standings</button>}
        <div className="hint" style={{ marginBottom: 20 }}>
          Someone say something close?{' '}
          <span style={{ textDecoration: 'underline', cursor: 'pointer' }} onClick={onRuling}>Ask for a ruling</span>
        </div>
      </div>
    </div>
  );
}
