// Curve params and season start are fixed constants derived from the original dataset fit.
const CURVE = {
  a: 16.793732809171207,
  b: 0.9586532406447151,
  raw: { 1: 16.8130081300813, 2: 8.426229508196721, 3: 5.920634920634921,
         4: 8.5625, 5: 6.0, 6: 5.666666666666667, 9: 4.0 },
};
export const SEASON_START = '2026-01-01';

// Per-person curve value at couch size n.
export function fc(n) {
  if (n <= 3) return CURVE.a / (1 + CURVE.b * (n - 1));
  const raw = CURVE.raw;
  if (raw[n] != null) return raw[n];
  const ks = Object.keys(raw).map(Number).filter(k => k >= 4).sort((a, b) => a - b);
  if (n <= ks[0]) return raw[ks[0]];
  if (n >= ks[ks.length - 1]) return raw[ks[ks.length - 1]];
  let lo = ks[0], hi = ks[ks.length - 1];
  for (const k of ks) { if (k <= n) lo = k; }
  for (let i = ks.length - 1; i >= 0; i--) { if (ks[i] >= n) hi = ks[i]; }
  if (lo === hi) return raw[lo];
  const f = (n - lo) / (hi - lo);
  return raw[lo] + f * (raw[hi] - raw[lo]);
}

// Solo benchmark: the expected score for a single player playing alone.
// Used as the unit for share-based ratings.
const SOLO_BENCHMARK = fc(1); // ≈ 16.79

// How much each point of opponent rating suppresses your expected score.
// Higher → stronger players crowd you out more. Lower → near-solo performance regardless of couch.
export const OPPONENT_PRESSURE = 0.25;

// Expected score for a player on a couch.
//   expected = R * (R / (R + C * sumOthers))
// Solo (sumOthers=0): expected = R (the player's ceiling).
// Adding any player lowers expected; stronger additions lower it more.
export function expectedScore(playerRating, otherRatings) {
  const sumOthers = otherRatings.reduce((a, b) => a + b, 0);
  return playerRating * (playerRating / (playerRating + OPPONENT_PRESSURE * sumOthers));
}

export const CITY_NAMES = { DC: 'Dawson Creek', PG: 'Prince George', WK: 'West Kelowna' };
export const PLAYER_CITY = {
  Jonny: 'DC', Julia: 'DC', Jackie: 'DC', Paul: 'DC', Carmen: 'DC', Beckett: 'DC',
  Naomi: 'PG', Stevie: 'PG', Nate: 'WK', Eberley: 'WK', Kirsten: 'WK', Helena: 'WK', Kevin: 'WK'
};
// City teams for scoring: fixed by player, not by where the game was played.
// Anyone not listed plays for Dawson Creek.
export const CITY_TEAM = {
  Naomi: 'PG', Stevie: 'PG',
  Nate: 'WK', Kirsten: 'WK', Eberley: 'WK', Helena: 'WK',
};
export const teamOf = name => CITY_TEAM[name] || 'DC';
export const ALL_PLAYERS = ['Jonny', 'Nate', 'Stevie', 'Naomi', 'Eberley', 'Kirsten', 'Julia',
  'Helena', 'Jackie', 'Paul', 'Carmen', 'Beckett', 'Kevin'];
export const MIN_GAMES = 5;

// Rolling form window: a rating averages only a player's most recent N games.
// Older games drop out entirely, so ratings track current form instead of
// ossifying into a lifetime average.
export const RATING_WINDOW = 20;

// ---------------------------------------------------------------------------
// Change 1: Share-based "solo-equivalent" rating
// ---------------------------------------------------------------------------
// For each game: share = player_score / couch_total (equal split if total = 0).
// Solo-equivalent for that game = share * SOLO_BENCHMARK.
// Player rating = mean(solo_equivalent) over their most recent RATING_WINDOW
// games.  This produces a number in the same units as a solo score, correctly
// penalises weak players regardless of who they sit with, and tracks form.

// ---------------------------------------------------------------------------
// Change 2: Locked historical ratings (as-of)
// ---------------------------------------------------------------------------
// buildRatingMap iterates dates in chronological order, maintaining a running
// accumulator.  Before processing each date's games it snapshots the current
// accumulator as "the ratings to use for that date's results".  This means
// every date's results are evaluated with the ratings that existed at the
// START of that day — late additions for a prior date never disturb other dates.
//
// Return value: { 'YYYY-MM-DD': { playerName: { rating, games }, … }, … }
//   where the value for date D is derived from games with date < D.
//
// The rating averages only the last RATING_WINDOW solo-equivalents; `games` is
// the player's lifetime count (it drives the provisional flag, not the rating).
export function buildRatingMap(allCouches) {
  // Partial games (glitch / didn't see the whole show) never move anyone's rating.
  const couches = allCouches.filter(c => !c.partial);
  const dates = [...new Set(couches.map(c => c.date))].sort();
  const acc = {}; // { playerName: { recent: number[], total: number } }
  const ratingMap = {};

  for (const date of dates) {
    // Snapshot BEFORE processing this date → used when computing date's results.
    const snapshot = {};
    for (const nm in acc) {
      const { recent, total } = acc[nm];
      snapshot[nm] = { rating: recent.reduce((a, b) => a + b, 0) / recent.length, games: total };
    }
    ratingMap[date] = snapshot;

    // Update running accumulator with this date's games.
    for (const couch of couches.filter(c => c.date === date)) {
      const couchTotal = couch.players.reduce((s, p) => s + p.score, 0);
      const n = couch.players.length;
      for (const p of couch.players) {
        const share = couchTotal > 0 ? p.score / couchTotal : 1 / n;
        const soloEq = share * SOLO_BENCHMARK;
        if (!acc[p.name]) acc[p.name] = { recent: [], total: 0 };
        const a = acc[p.name];
        a.recent.push(soloEq);
        if (a.recent.length > RATING_WINDOW) a.recent.shift();
        a.total++;
      }
    }
  }

  return ratingMap;
}

// Look up a single player's as-of rating from a snapshot.
// Unknown players (no prior games) default to SOLO_BENCHMARK with games=0.
function ratingForPlayer(name, snapshot) {
  const r = snapshot[name];
  if (!r) return { rating: SOLO_BENCHMARK, games: 0, provisional: true };
  return { rating: r.rating, games: r.games, provisional: r.games < MIN_GAMES };
}

// ---------------------------------------------------------------------------
// dayResults — compute per-player results for a single date.
//
// expected = the player's target score for the night, from expectedScore():
//   rating * (rating / (rating + OPPONENT_PRESSURE * Σ others))
// Solo this is just the rating; each couch-mate pulls it down, stronger ones more.
//
// index = score - expected, i.e. raw points above/below target. Same units as
// the score itself, so a +3 night means the same thing for every player.
//
// ratingMap must be the map returned by buildRatingMap.
// ---------------------------------------------------------------------------
// Partial couches are left out unless includePartial is set; their rows carry
// partial: true and are for display only (no place, medal or index).
export function dayResults(date, couches, ratingMap, includePartial = false) {
  const snapshot = ratingMap[date] || {};
  const out = [];
  for (const c of couches.filter(co => co.date === date && (includePartial || !co.partial))) {
    const n = c.players.length;
    const playerRatings = c.players.map(p => ratingForPlayer(p.name, snapshot));
    for (let i = 0; i < c.players.length; i++) {
      const p = c.players[i];
      const r = playerRatings[i];
      const otherRatings = playerRatings.filter((_, j) => j !== i).map(x => x.rating);
      const expected = expectedScore(r.rating, otherRatings);
      // Index = raw points above/below target, in the same units as the score.
      const index = p.score - expected;
      out.push({
        name: p.name, city: teamOf(p.name), score: p.score, size: n,
        expected, index, provisional: r.provisional, games: r.games, partial: !!c.partial,
        final: typeof p.final === 'boolean' ? p.final : null, // Final Jeopardy right/wrong, if marked
      });
    }
  }
  return out;
}

export function rangeBoard(fromDate, toDate, couches, ratingMap) {
  const ind = {}, city = {};
  const dates = [...new Set(couches.map(c => c.date))]
    .filter(d => d >= fromDate && d <= toDate).sort();

  // 40% threshold: player must appear on at least 40% of game-nights in the period.
  const totalNights = dates.length;
  const threshold = Math.ceil(totalNights * 0.4);
  const playerNights = {}; // { name: number of distinct nights }

  for (const d of dates) {
    const res = dayResults(d, couches, ratingMap);
    const seenToday = new Set();
    for (const r of res) {
      if (!ind[r.name]) ind[r.name] = { sum: 0, n: 0, prov: r.provisional };
      ind[r.name].sum += r.index; ind[r.name].n++; ind[r.name].prov = r.provisional;
      if (!seenToday.has(r.name)) {
        seenToday.add(r.name);
        playerNights[r.name] = (playerNights[r.name] || 0) + 1;
      }
    }
    const byCity = {};
    for (const r of res) { (byCity[r.city] = byCity[r.city] || []).push(r.index); }
    for (const c in byCity) {
      const avg = byCity[c].reduce((a, b) => a + b, 0) / byCity[c].length;
      if (!city[c]) city[c] = { sum: 0, n: 0 };
      city[c].sum += avg; city[c].n++;
    }
  }
  const indArr = Object.entries(ind).map(([nm, v]) => ({
    name: nm, avg: v.sum / v.n, games: v.n, provisional: v.prov,
  }))
    .filter(p => (playerNights[p.name] || 0) >= threshold)
    .sort((a, b) => b.avg - a.avg);
  const cityArr = Object.entries(city).map(([c, v]) => ({ city: c, avg: v.sum / v.n, days: v.n }))
    .sort((a, b) => b.avg - a.avg);
  return { indArr, cityArr, dates };
}

export function daysWonTally(fromDate, couches, ratingMap) {
  const dw = {}, cw = {};
  const dates = [...new Set(couches.map(c => c.date))].filter(d => d >= fromDate).sort();
  for (const d of dates) {
    const res = dayResults(d, couches, ratingMap).filter(r => !r.provisional);
    if (!res.length) continue;
    const best = Math.max(...res.map(r => r.index));
    const winners = res.filter(r => Math.abs(r.index - best) < 1e-6);
    winners.forEach(w => dw[w.name] = (dw[w.name] || 0) + 1 / winners.length);
    const byCity = {};
    res.forEach(r => (byCity[r.city] = byCity[r.city] || []).push(r.index));
    const cAvg = Object.entries(byCity).map(([c, v]) =>
      [c, v.reduce((a, b) => a + b, 0) / v.length]);
    const cBest = Math.max(...cAvg.map(x => x[1]));
    const cWin = cAvg.filter(x => Math.abs(x[1] - cBest) < 1e-6);
    cWin.forEach(x => cw[x[0]] = (cw[x[0]] || 0) + 1 / cWin.length);
  }
  return { dw, cw };
}

// ── 3/2/1/0 daily points ──────────────────────────────────────────────────────

// Standard competition ranking: rank = (# with strictly higher index) + 1.
// Points: 1st=3, 2nd=2, 3rd=1, 4th+=0.
function assignPlayerPoints(sorted) {
  return sorted.map(r => {
    const rank = sorted.filter(x => x.index > r.index + 1e-9).length + 1;
    const pts = rank === 1 ? 3 : rank === 2 ? 2 : rank === 3 ? 1 : 0;
    return { ...r, points: pts };
  });
}

// City points (3/2/1/0) by avg index competition ranking.
function assignCityPoints(sorted) {
  return sorted.map(r => {
    const rank = sorted.filter(x => x.avg > r.avg + 1e-9).length + 1;
    const pts = rank === 1 ? 3 : rank === 2 ? 2 : rank === 3 ? 1 : 0;
    return { ...r, cPoints: pts };
  });
}

// Daily player points for a date, sorted desc by index.
export function dailyPoints(date, couches, ratingMap) {
  const res = dayResults(date, couches, ratingMap).sort((a, b) => b.index - a.index);
  return assignPlayerPoints(res);
}

// City points for a date: [{ city, avg, cPoints }]
export function dailyCityPoints(date, couches, ratingMap) {
  const res = dayResults(date, couches, ratingMap);
  const byCity = {};
  for (const r of res) {
    if (!byCity[r.city]) byCity[r.city] = { sum: 0, n: 0 };
    byCity[r.city].sum += r.index;
    byCity[r.city].n++;
  }
  const sorted = Object.entries(byCity)
    .map(([city, v]) => ({ city, avg: v.sum / v.n }))
    .sort((a, b) => b.avg - a.avg);
  return assignCityPoints(sorted);
}

// Period board: avg 3/2/1/0 points per player/city over a date range.
// Returns { indArr: [{name,avgPoints,avgIndex,games,provisional}], cityArr: [{city,avgPoints,days}], dates }
// indArr filtered by 30% game-night threshold; cityArr not filtered.
export function periodBoard(fromDate, toDate, couches, ratingMap) {
  const dates = [...new Set(couches.map(c => c.date))]
    .filter(d => d >= fromDate && d <= toDate).sort();
  const threshold = Math.ceil(dates.length * 0.3);
  const pAgg = {}, cAgg = {}, pNights = {};
  for (const d of dates) {
    const pts = dailyPoints(d, couches, ratingMap);
    const cPts = dailyCityPoints(d, couches, ratingMap);
    const seen = new Set();
    for (const r of pts) {
      if (!pAgg[r.name]) pAgg[r.name] = { sum: 0, n: 0, prov: r.provisional, indexSum: 0 };
      pAgg[r.name].sum += r.points;
      pAgg[r.name].n++;
      pAgg[r.name].prov = r.provisional;
      pAgg[r.name].indexSum += r.index;
      if (!seen.has(r.name)) { seen.add(r.name); pNights[r.name] = (pNights[r.name] || 0) + 1; }
    }
    for (const c of cPts) {
      if (!cAgg[c.city]) cAgg[c.city] = { sum: 0, n: 0 };
      cAgg[c.city].sum += c.cPoints;
      cAgg[c.city].n++;
    }
  }
  const indArr = Object.entries(pAgg)
    .map(([name, v]) => ({
      name, avgPoints: v.sum / v.n, avgIndex: v.indexSum / v.n,
      games: v.n, provisional: v.prov,
    }))
    .filter(p => (pNights[p.name] || 0) >= threshold)
    .sort((a, b) => b.avgPoints - a.avgPoints);
  const cityArr = Object.entries(cAgg)
    .map(([city, v]) => ({ city, avgPoints: v.sum / v.n, days: v.n }))
    .sort((a, b) => b.avgPoints - a.avgPoints);
  return { indArr, cityArr, dates };
}

// Key functions mirrored from shared.jsx (no React dependency here).
// Use local date string to avoid UTC-midnight day-shift bugs.
function _localDateStr(dt) {
  return `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}-${String(dt.getDate()).padStart(2,'0')}`;
}
function _weekKey(d) {
  const dt = new Date(d + 'T00:00:00');
  const day = (dt.getDay() + 6) % 7;
  dt.setDate(dt.getDate() - day);
  return _localDateStr(dt);
}
const _monthKey = d => d.slice(0, 7);
const _yearKey = d => d.slice(0, 4);

// Is the given bucket key the currently-in-progress period?
function _isBucketCurrent(gran, key) {
  const today = _localDateStr(new Date());
  if (gran === 'week') {
    const endDt = new Date(key + 'T00:00:00'); endDt.setDate(endDt.getDate() + 6);
    return today >= key && today <= _localDateStr(endDt);
  }
  if (gran === 'month') return today.slice(0, 7) === key;
  if (gran === 'year') return today.slice(0, 4) === key;
  return false;
}

// Days Won tally (season-to-date).
// Players: daily 3-point earner gets the day; genuine tie (both rank-1) splits 0.5 each.
// Cities: top city-points earner gets the day; ties split.
export function dailyWins(fromDate, couches, ratingMap) {
  const dates = [...new Set(couches.map(c => c.date))].filter(d => d >= fromDate).sort();
  const pW = {}, cW = {};
  for (const d of dates) {
    const pts = dailyPoints(d, couches, ratingMap);
    const top = pts.filter(r => r.points === 3);
    top.forEach(r => pW[r.name] = (pW[r.name] || 0) + 1 / top.length);
    const cPts = dailyCityPoints(d, couches, ratingMap);
    const cTop = cPts.filter(c => c.cPoints === 3);
    cTop.forEach(c => cW[c.city] = (cW[c.city] || 0) + 1 / cTop.length);
  }
  return {
    player: Object.entries(pW).map(([name, wins]) => ({ name, wins })).sort((a, b) => b.wins - a.wins),
    city: Object.entries(cW).map(([city, wins]) => ({ city, wins })).sort((a, b) => b.wins - a.wins),
  };
}

// Period wins tally for completed weeks/months/years.
// Single champion per period: highest avgPoints, tiebreak by avgIndex.
// Returns whole-number win counts.
export function periodWins(couches, ratingMap, gran) {
  const keyFn = { week: _weekKey, month: _monthKey, year: _yearKey }[gran];
  const dates = [...new Set(couches.map(c => c.date))].filter(d => d >= SEASON_START).sort();
  const buckets = {};
  for (const d of dates) { const k = keyFn(d); (buckets[k] = buckets[k] || []).push(d); }
  const pW = {}, cW = {};
  for (const [k, ds] of Object.entries(buckets)) {
    if (_isBucketCurrent(gran, k)) continue; // skip in-progress period
    const board = periodBoard(ds[0], ds[ds.length - 1], couches, ratingMap);
    if (board.indArr.length) {
      // Primary: avgPoints desc; tiebreak: avgIndex desc
      const sorted = [...board.indArr].sort((a, b) =>
        Math.abs(b.avgPoints - a.avgPoints) > 1e-9
          ? b.avgPoints - a.avgPoints
          : b.avgIndex - a.avgIndex
      );
      pW[sorted[0].name] = (pW[sorted[0].name] || 0) + 1;
    }
    if (board.cityArr.length) {
      pW; // cities: just take the top avgPoints; ties broken by city name (stable sort)
      cW[board.cityArr[0].city] = (cW[board.cityArr[0].city] || 0) + 1;
    }
  }
  return {
    player: Object.entries(pW).map(([name, wins]) => ({ name, wins })).sort((a, b) => b.wins - a.wins),
    city: Object.entries(cW).map(([city, wins]) => ({ city, wins })).sort((a, b) => b.wins - a.wins),
  };
}
