// Ghost race: replay another game's taps at the same point in the round.
// Pure functions only (no React, no Supabase) so they can be checked with node.
//
// A show has four segments: Jeopardy part 1 (J), part 2 after the contestant
// chat (J2), Double Jeopardy (DJ), and Final Jeopardy (FJ, untimed).

export const ROUND_ORDER = ['J', 'J2', 'DJ', 'FJ'];
export const ROUND_LABEL = { J: 'Jeopardy · Part 1', J2: 'Jeopardy · Part 2', DJ: 'Double Jeopardy', FJ: 'Final Jeopardy' };
export const ROUND_START_LABEL = { J: '▶ Start Jeopardy', J2: '▶ Start Part 2', DJ: '▶ Start Double', FJ: '▶ Final' };
export const ROUND_HINT = {
  J: 'Tap when Ken starts reading the first clue of the round.',
  J2: 'Tap when Ken reads the first clue after the contestant chat.',
  DJ: 'Tap when Ken starts reading the first clue of Double Jeopardy.',
  FJ: 'Tap when Ken starts reading the Final clue.',
};
export const TIMED = r => r === 'J' || r === 'J2' || r === 'DJ';

const toMs = t => (typeof t === 'number' ? t : Date.parse(t));

// The round a game is in: the furthest round that has been started.
export function currentRound(roundStarts) {
  let cur = null;
  for (const r of ROUND_ORDER) if (roundStarts && roundStarts[r] != null) cur = r;
  return cur;
}

// A ghost game's scores as they stood `elapsedMs` into `round`.
//   events:      [{ player, round, score, at }]  (score = player's total after that tap)
//   roundStarts: { J, J2, DJ, FJ } start times (ms or ISO) for the ghost's game
//   round:       the viewer's current round, or null if they haven't started
//   players:     names to include even if they never tapped (they show 0)
//   finished:    the ghost's game was submitted (counts as having reached Final)
// Taps from earlier segments always count. In a timed segment, taps count if
// they came no later than elapsedMs after the ghost started that segment (none
// if the ghost never started it). In Final, a ghost that reached Final (or
// finished) shows every tap; otherwise their score through their last segment.
export function ghostScoresAt(events, roundStarts, round, elapsedMs, players = [], finished = false) {
  const out = Object.fromEntries(players.map(p => [p, 0]));
  for (const e of events) if (!(e.player in out)) out[e.player] = 0;
  if (!round) return out;
  const ri = ROUND_ORDER.indexOf(round);
  const start = roundStarts?.[round] != null ? toMs(roundStarts[round]) : null;
  const reachedFinal = finished || roundStarts?.FJ != null;
  const sorted = [...events].sort((a, b) => toMs(a.at) - toMs(b.at));

  // The ghost skipped the Start tap for this timed segment but played past it:
  // estimate the segment evenly over SEGMENT_MINUTES instead of freezing.
  const laterStarted = ROUND_ORDER.slice(ri + 1).some(r => roundStarts?.[r] != null);
  if (round !== 'FJ' && start == null && (finished || laterStarted)) {
    const frac = Math.min(1, Math.max(0, elapsedMs / (SEGMENT_MINUTES * 60_000)));
    for (const name of Object.keys(out)) {
      const mine = sorted.filter(e => e.player === name);
      const lastScore = list => (list.length ? list[list.length - 1].score : null);
      const base = lastScore(mine.filter(e => ROUND_ORDER.indexOf(e.round) < ri)) ?? 0;
      const seg = mine.filter(e => e.round === round);
      // Taps logged in this segment, or else an even third of their pre-Final total.
      const preFinal = lastScore(mine.filter(e => e.round !== 'FJ')) ?? 0;
      const gain = seg.length ? lastScore(seg) - base : Math.max(0, (preFinal * (ri + 1)) / 3 - base);
      out[name] = base + gain * frac;
    }
    return out;
  }

  for (const e of sorted) {
    const ei = ROUND_ORDER.indexOf(e.round);
    let counts;
    if (round === 'FJ') counts = ei < ri || reachedFinal;
    else counts = ei < ri || (ei === ri && start != null && toMs(e.at) - start <= elapsedMs);
    if (counts) out[e.player] = e.score;
  }
  return out;
}

// m:ss for the round clock.
export function fmtClock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// ── Estimated ghosts: saved scores with no taps (e.g. someone used Enter scores) ──
// Their pre-Final score is spread evenly over the three timed segments and
// climbs with the viewer's clock, SEGMENT_MINUTES per segment. Final counts as
// one point, so a ✓ on Final is held back until the viewer reaches Final.
export const SEGMENT_MINUTES = 6;

export function estimatedScoreAt(score, finalCorrect, round, elapsedMs) {
  if (!round) return 0;
  if (round === 'FJ') return score;
  const preFinal = finalCorrect === true ? Math.max(0, score - 1) : score;
  const share = preFinal / 3;
  const done = ['J', 'J2', 'DJ'].indexOf(round);
  const frac = Math.min(1, Math.max(0, elapsedMs / (SEGMENT_MINUTES * 60_000)));
  return share * done + share * frac;
}

// ── Demo ghosts (?ghostdemo=1): fake timed taps, never saved anywhere ─────────
function rng(seed) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

export function demoGhostGames(exclude = []) {
  const pool = ['Julia', 'Carmen', 'Paul', 'Jackie', 'Naomi', 'Stevie'].filter(n => !exclude.includes(n));
  const names = pool.slice(0, 3);
  const rand = rng(42);
  const starts = { J: 0, J2: 1_800_000, DJ: 3_600_000, FJ: 7_200_000 };
  const minutes = { J: 6, J2: 6, DJ: 11 };
  const events = [];
  const finals = {};
  const score = Object.fromEntries(names.map(n => [n, 0]));
  for (const n of names) {
    const skill = 0.55 + rand() * 0.4;           // how often a tap is +1 rather than −1
    for (const r of ['J', 'J2', 'DJ']) {
      let t = 5_000 + rand() * 20_000;
      while (t < minutes[r] * 60_000) {
        const delta = rand() < skill ? 1 : -1;
        if (score[n] + delta >= 0) {
          score[n] += delta;
          events.push({ player: n, round: r, delta, score: score[n], at: starts[r] + t });
        }
        t += 30_000 + rand() * 45_000; // a tap every 30-75s: about 15-20 points by Final
      }
    }
    finals[n] = rand() < 0.6;
    if (finals[n]) {
      score[n] += 1;
      events.push({ player: n, round: 'FJ', delta: 1, score: score[n], at: starts.FJ + 20_000 + rand() * 30_000 });
    }
  }
  return [{ id: 'demo', host: 'Demo', players: names, starts, events, finals, demo: true }];
}

// One estimated demo ghost: an Enter-scores save of 18 with Final right.
export function demoEstimatedGhosts(exclude = []) {
  const name = ['Jonny', 'Kirsten', 'Beckett'].find(n => !exclude.includes(n));
  return name ? [{ name, score: 18, final: true, players: [name] }] : [];
}
