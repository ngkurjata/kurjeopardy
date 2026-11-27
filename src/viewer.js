// Who is viewing the app on this device, and per-viewer ordering of players.
// There are no logins: the viewer picks their name once and it's remembered
// in localStorage on that device.

const KEY = 'kurjeopardy.me';

// A couch-mate counts as "regular" once you've shared a couch this many times.
// Below that, players stay in the tail (ordered by games played).
export const REGULAR_MIN_GAMES = 4;

export function getMe() {
  try { return localStorage.getItem(KEY) || ''; } catch { return ''; }
}

export function setMe(name) {
  try {
    if (name) localStorage.setItem(KEY, name); else localStorage.removeItem(KEY);
  } catch { /* storage blocked: choice just lasts this visit */ }
}

// How many couches each player has shared with `me`.
export function couchMateCounts(couches, me) {
  const counts = {};
  for (const c of couches || []) {
    const names = c.players.map(p => p.name);
    if (!names.includes(me)) continue;
    for (const n of names) if (n !== me) counts[n] = (counts[n] || 0) + 1;
  }
  return counts;
}

// How many couches each player has played on.
export function gamesPlayed(couches) {
  const n = {};
  for (const c of couches || []) for (const p of c.players) n[p.name] = (n[p.name] || 0) + 1;
  return n;
}

// Viewer first, then regular couch-mates (most games together first),
// then everyone else by games played (most first, ties alphabetical).
// The viewer and their regulars are flagged with `regular: true`.
export function orderPlayersFor(players, couches, me) {
  const played = gamesPlayed(couches);
  const byPlayed = (a, b) => (played[b.name] || 0) - (played[a.name] || 0) || a.name.localeCompare(b.name);
  if (!me || !players.some(p => p.name === me)) return [...players].sort(byPlayed);
  const counts = couchMateCounts(couches, me);
  const self = players.filter(p => p.name === me);
  const regulars = players
    .filter(p => p.name !== me && (counts[p.name] || 0) >= REGULAR_MIN_GAMES)
    .sort((a, b) => counts[b.name] - counts[a.name] || a.name.localeCompare(b.name));
  const top = new Set([me, ...regulars.map(p => p.name)]);
  const mark = p => ({ ...p, regular: true });
  return [...self.map(mark), ...regulars.map(mark), ...players.filter(p => !top.has(p.name)).sort(byPlayed)];
}
