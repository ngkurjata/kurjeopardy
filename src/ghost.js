// Ghost race: replay another game's taps at the same point in the round.
// Pure functions only (no React, no Supabase) so they can be checked with node.

export const ROUND_ORDER = ['J', 'DJ', 'FJ'];
export const ROUND_LABEL = { J: 'Jeopardy', DJ: 'Double', FJ: 'Final' };

const toMs = t => (typeof t === 'number' ? t : Date.parse(t));

// The round a game is in: the furthest round that has been started.
export function currentRound(roundStarts) {
  let cur = null;
  for (const r of ROUND_ORDER) if (roundStarts && roundStarts[r] != null) cur = r;
  return cur;
}

// A ghost game's scores as they stood `elapsedMs` into `round`.
//   events:      [{ player, round, score, at }]  (score = player's total after that tap)
//   roundStarts: { J, DJ, FJ } start times (ms or ISO) for the ghost's game
//   round:       the viewer's current round, or null if they haven't started
//   players:     names to include even if they never tapped (they show 0)
// Counts every tap from earlier rounds, plus taps in `round` made no later than
// elapsedMs after the ghost started that round. If the ghost never started that
// round, only earlier rounds count.
export function ghostScoresAt(events, roundStarts, round, elapsedMs, players = []) {
  const out = Object.fromEntries(players.map(p => [p, 0]));
  for (const e of events) if (!(e.player in out)) out[e.player] = 0;
  if (!round) return out;
  const ri = ROUND_ORDER.indexOf(round);
  const start = roundStarts?.[round] != null ? toMs(roundStarts[round]) : null;
  const sorted = [...events].sort((a, b) => toMs(a.at) - toMs(b.at));
  for (const e of sorted) {
    const ei = ROUND_ORDER.indexOf(e.round);
    const counts = ei < ri || (ei === ri && start != null && toMs(e.at) - start <= elapsedMs);
    if (counts) out[e.player] = e.score;
  }
  return out;
}

// m:ss for the round clock.
export function fmtClock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// ── Demo ghosts (?ghostdemo=1): fake timed taps, never saved anywhere ─────────
function rng(seed) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

export function demoGhostGames(exclude = []) {
  const pool = ['Jonny', 'Julia', 'Carmen', 'Paul', 'Jackie', 'Naomi'].filter(n => !exclude.includes(n));
  const names = pool.slice(0, 3);
  const rand = rng(42);
  const starts = { J: 0, DJ: 3_600_000, FJ: 7_200_000 };
  const events = [];
  const score = Object.fromEntries(names.map(n => [n, 0]));
  for (const n of names) {
    const skill = 0.55 + rand() * 0.4;           // how often a tap is +1 rather than −1
    for (const r of ['J', 'DJ']) {
      let t = 5_000 + rand() * 20_000;
      while (t < 11 * 60_000) {
        const delta = rand() < skill ? 1 : -1;
        if (score[n] + delta >= 0) {
          score[n] += delta;
          events.push({ player: n, round: r, delta, score: score[n], at: starts[r] + t });
        }
        t += 15_000 + rand() * 25_000;
      }
    }
    const fj = rand() < 0.6 ? 1 : -1;
    if (score[n] + fj >= 0) {
      score[n] += fj;
      events.push({ player: n, round: 'FJ', delta: fj, score: score[n], at: starts.FJ + 20_000 + rand() * 30_000 });
    }
  }
  return [{ id: 'demo', host: 'Demo', players: names, starts, events, demo: true }];
}
