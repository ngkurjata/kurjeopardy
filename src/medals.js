import { dayResults } from './model.js';

// Olympic-style medal tables. Every game night ranks players (or cities)
// either "pure" (raw score) or "handicapped" (score vs target). 1st/2nd/3rd
// earn a gold/silver/bronze; points are 3/2/1. Ties share a place (1, 1, 3).

export const PLACE_POINTS = [0, 3, 2, 1];

// A night only counts for medals when enough took part.
export const MIN_FOR_MEDALS = { ind: 3, city: 2 };
export const nightCounts = (rows, scope) => rows.length >= MIN_FOR_MEDALS[scope];

// One night's ranking: [{ key, value, place, sub }], best first.
// scope: 'ind' | 'city'   mode: 'pure' | 'hcp'
export function nightRanking(date, couches, ratingMap, scope, mode) {
  const res = dayResults(date, couches, ratingMap);
  let rows;
  if (scope === 'ind') {
    rows = res.map(r => ({
      key: r.name, city: r.city, value: mode === 'pure' ? r.score : r.index,
      score: r.score, expected: r.expected, provisional: r.provisional,
    }));
  } else {
    const by = {};
    for (const r of res) {
      const b = (by[r.city] = by[r.city] || { sum: 0, n: 0 });
      b.sum += mode === 'pure' ? r.score : r.index;
      b.n++;
    }
    rows = Object.entries(by).map(([city, b]) => ({ key: city, value: b.sum / b.n, players: b.n }));
  }
  rows.sort((a, b) => b.value - a.value);
  // Competition ranking: equal values share a place.
  rows.forEach((r, i) => {
    r.place = i > 0 && Math.abs(r.value - rows[i - 1].value) < 1e-9 ? rows[i - 1].place : i + 1;
  });
  return rows;
}

// Medal table over a set of dates: [{ key, gold, silver, bronze, points, nights }]
export function medalTable(dates, couches, ratingMap, scope, mode) {
  const t = {};
  for (const d of dates) {
    const rows = nightRanking(d, couches, ratingMap, scope, mode);
    if (!nightCounts(rows, scope)) continue;
    for (const r of rows) {
      const row = (t[r.key] = t[r.key] || { key: r.key, gold: 0, silver: 0, bronze: 0, points: 0, nights: 0 });
      row.nights++;
      if (r.place === 1) row.gold++;
      else if (r.place === 2) row.silver++;
      else if (r.place === 3) row.bronze++;
      row.points += PLACE_POINTS[r.place] || 0;
    }
  }
  return Object.values(t).sort((a, b) =>
    b.points - a.points || b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze ||
    a.key.localeCompare(b.key));
}
