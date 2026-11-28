// Quick checks for the ghost-race math: node scripts/check-ghost.mjs
import assert from 'node:assert/strict';
import { ghostScoresAt, currentRound, fmtClock, demoGhostGames, estimatedScoreAt, SEGMENT_MINUTES, demoEstimatedGhosts } from '../src/ghost.js';

const T = 1_000_000;
const H = 3_600_000;
const starts = { J: T, J2: T + H, DJ: T + 2 * H };
const ev = [
  { player: 'Jonny', round: 'J', score: 1, at: T + 10_000 },
  { player: 'Jonny', round: 'J', score: 2, at: T + 200_000 },
  { player: 'Julia', round: 'J', score: 1, at: T + 50_000 },
  { player: 'Julia', round: 'J2', score: 2, at: T + H + 20_000 },
  { player: 'Jonny', round: 'DJ', score: 3, at: T + 2 * H + 30_000 },
  { player: 'Jonny', round: 'DJ', score: 2, at: T + 2 * H + 90_000 },
  { player: 'Julia', round: 'FJ', score: 3, at: T + 3 * H },
];

// Not started yet: everyone 0, listed players included.
assert.deepEqual(ghostScoresAt(ev, starts, null, 0, ['Kevin']), { Kevin: 0, Jonny: 0, Julia: 0 });
// Tap before / at / after the elapsed point in the same segment.
assert.deepEqual(ghostScoresAt(ev, starts, 'J', 60_000), { Jonny: 1, Julia: 1 });
assert.deepEqual(ghostScoresAt(ev, starts, 'J', 9_999), { Jonny: 0, Julia: 0 });
assert.deepEqual(ghostScoresAt(ev, starts, 'J', 10_000), { Jonny: 1, Julia: 0 });
// Part 2: part 1 carries over, part 2 replays by elapsed time.
assert.deepEqual(ghostScoresAt(ev, starts, 'J2', 0), { Jonny: 2, Julia: 1 });
assert.deepEqual(ghostScoresAt(ev, starts, 'J2', 25_000), { Jonny: 2, Julia: 2 });
// Double: earlier segments carry over; a −1 is replayed too.
assert.deepEqual(ghostScoresAt(ev, starts, 'DJ', 45_000), { Jonny: 3, Julia: 2 });
assert.deepEqual(ghostScoresAt(ev, starts, 'DJ', 120_000), { Jonny: 2, Julia: 2 });
// Ghost hasn't reached a timed segment yet (still playing): only earlier segments count.
const onlyJ = { J: T };
assert.deepEqual(ghostScoresAt(ev, onlyJ, 'J2', 999_999), { Jonny: 2, Julia: 1 });
// Final: ghost hasn't reached Final -> score through their last segment (no FJ taps).
assert.deepEqual(ghostScoresAt(ev, starts, 'FJ', 0), { Jonny: 2, Julia: 2 });
// Final: ghost reached Final -> every tap counts, regardless of time.
assert.deepEqual(ghostScoresAt(ev, { ...starts, FJ: T + 3 * H + 99 }, 'FJ', 0), { Jonny: 2, Julia: 3 });
// Final: a submitted game counts as having reached Final.
assert.deepEqual(ghostScoresAt(ev, starts, 'FJ', 0, [], true), { Jonny: 2, Julia: 3 });
// ISO timestamps work the same as ms.
const iso = ev.map(e => ({ ...e, at: new Date(e.at).toISOString() }));
const isoStarts = Object.fromEntries(Object.entries(starts).map(([k, v]) => [k, new Date(v).toISOString()]));
assert.deepEqual(ghostScoresAt(iso, isoStarts, 'DJ', 45_000), { Jonny: 3, Julia: 2 });

assert.equal(currentRound({}), null);
assert.equal(currentRound({ J: 1, J2: 2 }), 'J2');
assert.equal(currentRound({ J: 1, J2: 2, DJ: 3, FJ: 4 }), 'FJ');
assert.equal(fmtClock(210_000), '3:30');
assert.equal(fmtClock(-5), '0:00');

const [demo] = demoGhostGames(['Jonny']);
assert.ok(!demo.players.includes('Jonny'));
assert.ok(demo.events.every(e => e.score >= 0));
assert.deepEqual(Object.keys(demo.finals).sort(), [...demo.players].sort());
assert.ok(['J', 'J2', 'DJ'].every(r => demo.events.some(e => e.round === r)));
const atEnd = ghostScoresAt(demo.events, demo.starts, 'FJ', 0, demo.players);
for (const p of demo.players) {
  const last = demo.events.filter(e => e.player === p).at(-1);
  assert.equal(atEnd[p], last ? last.score : 0);
}
// Ghost skipped the Start tap for Part 2 but went on to Double: Part 2 is
// estimated over SEGMENT_MINUTES from their Part 2 taps (Julia) or an even
// third of their pre-Final total (Jonny, no Part 2 taps: 2/3 of 2 < base 2 -> stays 2).
const noJ2 = { J: T, DJ: T + 2 * H };
{
  const MINUTE = 60_000;
  const at0 = ghostScoresAt(ev, noJ2, 'J2', 0);
  assert.deepEqual(at0, { Jonny: 2, Julia: 1 });
  const half = ghostScoresAt(ev, noJ2, 'J2', 3 * MINUTE);
  assert.equal(half.Julia, 1.5);                      // halfway from 1 to 2
  assert.equal(half.Jonny, 2);
  assert.deepEqual(ghostScoresAt(ev, noJ2, 'J2', 60 * MINUTE), { Jonny: 2, Julia: 2 });
  // No Part 2 taps and behind an even pace: climbs toward 2/3 of pre-Final total.
  const ev2 = [
    { player: 'Kev', round: 'J', score: 1, at: T + 1000 },
    { player: 'Kev', round: 'DJ', score: 9, at: T + 2 * H + 1000 },
  ];
  assert.equal(ghostScoresAt(ev2, noJ2, 'J2', 6 * MINUTE).Kev, 6);  // 9 * 2/3
  assert.equal(ghostScoresAt(ev2, noJ2, 'J2', 3 * MINUTE).Kev, 3.5); // halfway from 1 to 6
  // Submitted game counts as having played past it too.
  assert.equal(ghostScoresAt(ev2, { J: T }, 'J2', 6 * MINUTE, [], true).Kev, 6);
}

// Estimated ghosts (saved score, no taps). 18 with Final ✓ -> 17 before Final.
const MIN = 60_000;
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
assert.equal(SEGMENT_MINUTES, 6);
near(estimatedScoreAt(18, true, null, 0), 0);                  // not started
near(estimatedScoreAt(18, true, 'J', 0), 0);                   // start of part 1
near(estimatedScoreAt(18, true, 'J', 3 * MIN), 17 / 6);        // halfway through part 1
near(estimatedScoreAt(18, true, 'J', 20 * MIN), 17 / 3);       // capped at part 1's share
near(estimatedScoreAt(18, true, 'J2', 0), 17 / 3);             // part 1 counted in full
near(estimatedScoreAt(18, true, 'DJ', 6 * MIN), 17);           // all pre-Final points
near(estimatedScoreAt(18, true, 'FJ', 0), 18);                 // Final adds the ✓ point
near(estimatedScoreAt(18, false, 'DJ', 99 * MIN), 18);         // ✗: everything is pre-Final
near(estimatedScoreAt(18, null, 'J2', 3 * MIN), 9);            // unmarked: full score spread
near(estimatedScoreAt(0, true, 'J', 3 * MIN), 0);              // never negative
assert.equal(demoEstimatedGhosts(['Jonny'])[0].name, 'Kirsten');
assert.equal(demoEstimatedGhosts([])[0].score, 18);

console.log('ghost checks passed');
