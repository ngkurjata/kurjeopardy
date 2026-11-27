import { fc, expectedScore } from './model.js';

// Target score preview for `name` on a couch — uses the same formula as dayResults.
export function goalScore(name, playerNames, snapshot) {
  if (playerNames.length === 0) return '—';
  const idx = playerNames.indexOf(name);
  const ratings = playerNames.map(nm => { const r = snapshot[nm]; return r ? r.rating : fc(1); });
  const otherRatings = ratings.filter((_, i) => i !== idx);
  return expectedScore(ratings[idx], otherRatings).toFixed(1);
}

// Best snapshot from ratingMap for the selected date.
export function snapshotForDate(ratingMap, date) {
  if (ratingMap[date]) return ratingMap[date];
  const keys = Object.keys(ratingMap).sort();
  let best = null;
  for (const k of keys) { if (k <= date) best = k; }
  return best ? ratingMap[best] : {};
}
