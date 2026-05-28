import { useState, useMemo } from 'react';
import {
  SEASON_START, CITY_NAMES, PLAYER_CITY,
  dailyPoints, dailyCityPoints, periodBoard,
  dailyWins, periodWins,
} from '../model.js';
import {
  Avatar, CityTag, weekKey, monthKey, yearKey,
  periodLabel, isEditable, Ico,
  fmtIdx, idxColor, localToday,
} from './shared.jsx';

const MEDALS = ['🥇', '🥈', '🥉'];

const fmtPts = v => {
  if (!Number.isFinite(v)) return '—';
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
};

function localDateStr(dt) {
  return `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}-${String(dt.getDate()).padStart(2,'0')}`;
}

function currentWeekStart() {
  const today = new Date();
  const day = (today.getDay() + 6) % 7; // Mon=0, …, Sun=6
  const monday = new Date(today);
  monday.setDate(monday.getDate() - day);
  return localDateStr(monday);
}

function currentMonthStart() {
  const today = new Date();
  const first = new Date(today.getFullYear(), today.getMonth(), 1);
  const dow = first.getDay();
  if (dow === 0) first.setDate(2);      // Sunday → Monday
  else if (dow === 6) first.setDate(3); // Saturday → Monday
  return localDateStr(first);
}

function currentYearStart() {
  const today = new Date();
  const first = new Date(today.getFullYear(), 0, 1);
  const dow = first.getDay();
  if (dow === 0) first.setDate(2);
  else if (dow === 6) first.setDate(3);
  return localDateStr(first);
}

export default function LeaderboardView({ couches, ratingMap, lastDate, players, onEdit }) {
  const [scope, setScope] = useState('ind');
  const [gran, setGran] = useState('day');
  const [histOpen, setHistOpen] = useState(false);
  const [openRow, setOpenRow] = useState(null);

  const getCity = name => PLAYER_CITY[name] || players.find(p => p.name === name)?.city || 'DC';

  // Current period data
  const current = useMemo(() => {
    if (!lastDate) return { playerRows: [], cityRows: [] };
    if (gran === 'day') {
      return {
        playerRows: dailyPoints(lastDate, couches, ratingMap),
        cityRows: dailyCityPoints(lastDate, couches, ratingMap),
      };
    }
    const today = localToday();
    const from = { week: currentWeekStart(), month: currentMonthStart(), year: currentYearStart() }[gran];
    return { board: periodBoard(from, today, couches, ratingMap) };
  }, [gran, lastDate, couches, ratingMap]);

  // Season-wide wins tally
  const wins = useMemo(() => {
    if (gran === 'day') return dailyWins(SEASON_START, couches, ratingMap);
    return periodWins(couches, ratingMap, gran);
  }, [gran, couches, ratingMap]);

  // History (only computed when expanded)
  const history = useMemo(() => {
    if (!histOpen) return [];
    const allDates = [...new Set(couches.map(c => c.date))].filter(d => d >= SEASON_START).sort();
    if (gran === 'day') {
      return allDates.slice().reverse().map(d => ({
        key: d,
        pRows: dailyPoints(d, couches, ratingMap),
        cRows: dailyCityPoints(d, couches, ratingMap),
      }));
    }
    const keyFn = { week: weekKey, month: monthKey, year: yearKey }[gran];
    const buckets = {};
    for (const d of allDates) { const k = keyFn(d); (buckets[k] = buckets[k] || []).push(d); }
    return Object.entries(buckets).sort((a, b) => b[0].localeCompare(a[0])).map(([k, ds]) => {
      const b = periodBoard(ds[0], ds[ds.length - 1], couches, ratingMap);
      return { key: k, indRank: b.indArr, cityRank: b.cityArr };
    });
  }, [gran, histOpen, couches, ratingMap]);

  const standings = scope === 'ind'
    ? (gran === 'day' ? (current.playerRows || []) : (current.board?.indArr || []))
    : (gran === 'day' ? (current.cityRows || []) : (current.board?.cityArr || []));

  const winsArr = scope === 'ind' ? wins.player : wins.city;
  const granSingular = { day: 'Day', week: 'Week', month: 'Month', year: 'Year' }[gran];
  const granPlural = { day: 'Days', week: 'Weeks', month: 'Months', year: 'Years' }[gran];

  const hasGames = gran === 'day' ? standings.length > 0 : (current.board?.dates?.length > 0);
  const showThreshold = scope === 'ind' && gran !== 'day' && hasGames && standings.length === 0;

  return (
    <div className="scroll fade">
      {/* Tab rows */}
      <div className="pad">
        <div className="seg">
          <button className={scope === 'ind' ? 'on' : ''} onClick={() => setScope('ind')}>Players</button>
          <button className={scope === 'city' ? 'on' : ''} onClick={() => setScope('city')}>Cities</button>
        </div>
        <div className="seg" style={{ marginTop: 6 }}>
          {['day', 'week', 'month', 'year'].map(g => (
            <button key={g} className={gran === g ? 'on' : ''}
              onClick={() => { setGran(g); setHistOpen(false); setOpenRow(null); }}>
              {{ day: 'Daily', week: 'Weekly', month: 'Monthly', year: 'Yearly' }[g]}
            </button>
          ))}
        </div>
      </div>

      {/* Current standings */}
      <div className="pad">
        <div className="section-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>Current Standings</span>
          {gran === 'day' && scope === 'ind' && onEdit && isEditable(lastDate) && (
            <button className="pp"
              style={{ fontSize: 11, padding: '3px 8px', opacity: 0.7, display: 'flex', alignItems: 'center', gap: 3 }}
              onClick={() => onEdit(lastDate)}>
              {Ico.pencil} Edit
            </button>
          )}
        </div>
        <div style={{
          fontFamily: "'Oswald',sans-serif", fontSize: 11, letterSpacing: 0.5,
          color: 'var(--gold-soft)', opacity: 0.6, marginBottom: 6,
        }}>
          1st = 3 pts · 2nd = 2 pts · 3rd = 1 pt
          {gran !== 'day' && <span> · score = avg pts/game</span>}
        </div>
        <div className="card" style={{ padding: '4px 2px' }}>
          {showThreshold
            ? <div className="empty" style={{ padding: 16 }}>
                Not enough games this period. Players need at least 30% of game-nights to qualify.
              </div>
            : standings.length === 0
              ? <div className="empty">No games recorded.</div>
              : scope === 'ind'
                ? standings.map((r, i) => (
                    <div className="lb-row" key={r.name}>
                      <div className={'rank r' + (i + 1)}>{MEDALS[i] ?? (i + 1)}</div>
                      <Avatar name={r.name} />
                      <div className="lb-name">
                        <div className="nm">{r.name} {r.provisional && <span className="prov">new</span>}</div>
                        {gran === 'day'
                          ? <div className="sub">
                              {r.score} {r.size === 1 ? 'solo' : `v${r.size - 1}`} · exp {r.expected.toFixed(1)}
                            </div>
                          : <div className="sub">
                              {r.games} {r.games === 1 ? 'day' : 'days'} · <CityTag city={getCity(r.name)} />
                            </div>}
                      </div>
                      <div className="lb-score" style={{ color: gran === 'day' ? idxColor(r.index) : 'var(--text)' }}>
                        {gran === 'day' ? fmtIdx(r.index) : fmtPts(r.avgPoints)}
                      </div>
                    </div>
                  ))
                : standings.map((c, i) => (
                    <div className="lb-row" key={c.city}>
                      <div className={'rank r' + (i + 1)}>{MEDALS[i] ?? (i + 1)}</div>
                      <div className={'avatar city-' + c.city} style={{ width: 38, height: 38, fontSize: 14 }}>{c.city}</div>
                      <div className="lb-name">
                        <div className="nm">{CITY_NAMES[c.city]}</div>
                        {gran !== 'day' && <div className="sub">{c.days} days scored</div>}
                      </div>
                      <div className="lb-score" style={{ color: gran === 'day' ? idxColor(c.avg) : 'var(--text)' }}>
                        {gran === 'day' ? fmtIdx(c.avg) : fmtPts(c.avgPoints)}
                      </div>
                    </div>
                  ))}
        </div>
      </div>

      {/* Wins tally */}
      {winsArr.length > 0 && (
        <div className="pad">
          <div className="section-title"># of {granPlural} Won All-Time</div>
          <div className="card" style={{ padding: '4px 2px' }}>
            {winsArr.map((item, i) => {
              const max = winsArr[0].wins;
              return (
                <div className="lb-row" key={item.name || item.city}>
                  <div className={'rank r' + (i + 1)}>{MEDALS[i] ?? (i + 1)}</div>
                  {scope === 'ind'
                    ? <Avatar name={item.name} size={32} />
                    : <div className={'avatar city-' + item.city} style={{ width: 32, height: 32, fontSize: 13 }}>{item.city}</div>}
                  <div className="lb-name">
                    <div className="nm">{scope === 'ind' ? item.name : CITY_NAMES[item.city]}</div>
                    <div className="mini-bar"><i style={{ width: (item.wins / max * 100) + '%' }} /></div>
                  </div>
                  <div className="lb-score">
                    {item.wins % 1 ? item.wins.toFixed(1) : item.wins}
                    <span className="u"> {granPlural.toLowerCase()}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* History (collapsible) */}
      <div className="pad">
        <div className="section-title"
          style={{ cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
          onClick={() => setHistOpen(h => !h)}>
          <span>History — by {granSingular}</span>
          <span className={'chev ' + (histOpen ? 'up' : '')}>▾</span>
        </div>
        {histOpen && (
          <div className="card" style={{ padding: '2px' }}>
            {history.length === 0
              ? <div className="empty">No history yet.</div>
              : history.map(p => {
                  const isOpen = openRow === p.key;
                  const rows = gran === 'day'
                    ? (scope === 'ind' ? p.pRows : p.cRows)
                    : (scope === 'ind' ? p.indRank : p.cityRank);
                  const win = rows?.[0];
                  const editable = gran === 'day' && onEdit && isEditable(p.key);
                  const noQualifier = gran !== 'day' && scope === 'ind' && (!rows || rows.length === 0);
                  return (
                    <div key={p.key}>
                      <div className="lb-row" style={{ cursor: 'pointer' }}
                        onClick={() => setOpenRow(isOpen ? null : p.key)}>
                        {editable && (
                          <button className="pp"
                            style={{ fontSize: 10, padding: '3px 8px', opacity: 0.65, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 3 }}
                            onClick={e => { e.stopPropagation(); onEdit(p.key); }}>
                            {Ico.pencil}
                          </button>
                        )}
                        <div className="arch-date">{periodLabel(gran, p.key)}</div>
                        {win && !noQualifier
                          ? <>
                              <span className="crown-sm">🏆</span>
                              {scope === 'ind'
                                ? <Avatar name={win.name} size={28} />
                                : <div className={'avatar city-' + win.city} style={{ width: 28, height: 28, fontSize: 11 }}>{win.city}</div>}
                              <div className="lb-name">
                                <div className="nm" style={{ fontSize: 14 }}>
                                  {scope === 'ind' ? win.name : CITY_NAMES[win.city]}
                                </div>
                              </div>
                              <div className="lb-score" style={{ fontSize: 18, color: 'var(--gold-soft)' }}>
                                {gran === 'day'
                                  ? (scope === 'ind' ? fmtIdx(win.index) : fmtIdx(win.avg))
                                  : fmtPts(win.avgPoints)}
                              </div>
                            </>
                          : <div className="lb-name" style={{ flex: 1 }}>
                              <div className="nm" style={{ fontSize: 13, color: '#8088c8' }}>
                                {noQualifier ? 'No qualifier' : 'No data'}
                              </div>
                            </div>}
                        <div className={'chev ' + (isOpen ? 'up' : '')}>▾</div>
                      </div>
                      {isOpen && (
                        <div className="arch-detail">
                          {noQualifier
                            ? <div style={{ padding: '10px 12px', fontSize: 12, color: '#8088c8', fontFamily: "'Oswald',sans-serif", lineHeight: 1.5 }}>
                                No player appeared in ≥30% of game-nights this period.
                              </div>
                            : (rows || []).map((r, i) => {
                                const val = gran === 'day'
                                  ? (scope === 'ind' ? fmtIdx(r.index) : fmtIdx(r.avg))
                                  : fmtPts(r.avgPoints);
                                const valColor = gran === 'day'
                                  ? (scope === 'ind' ? idxColor(r.index) : idxColor(r.avg))
                                  : 'var(--text)';
                                return (
                                  <div className="detail-row" key={(r.name || r.city) + i}>
                                    <span className="dr-rank">{i + 1}</span>
                                    {scope === 'ind'
                                      ? <Avatar name={r.name} size={24} />
                                      : <div className={'avatar city-' + r.city} style={{ width: 24, height: 24, fontSize: 9 }}>{r.city}</div>}
                                    <span className="dr-name">{scope === 'ind' ? r.name : CITY_NAMES[r.city]}</span>
                                    {gran === 'day' && scope === 'ind' &&
                                      <span className="dr-sub">exp {r.expected.toFixed(1)}</span>}
                                    <span className="dr-idx" style={{ color: valColor }}>
                                      {val}
                                    </span>
                                  </div>
                                );
                              })}
                        </div>
                      )}
                    </div>
                  );
                })}
          </div>
        )}
        <div className="hint">
          Tap any {granSingular.toLowerCase()} to see the full breakdown.
        </div>
      </div>
    </div>
  );
}
