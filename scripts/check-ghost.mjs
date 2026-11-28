// Quick checks for the ghost-race math: node scripts/check-ghost.mjs
import assert from 'node:assert/strict';
import { ghostScoresAt, currentRound, fmtClock, demoGhostGames } from '../src/ghost.js';

const T = 1_000_000;
const starts = { J: T, DJ: T + 3_600_000 };
const ev = [
  { player: 'Jonny', round: 'J', score: 1, at: T + 10_000 },
  { player: 'Jonny', round: 'J', score: 2, at: T + 200_000 },
  { player: 'Julia', round: 'J', score: 1, at: T + 50_000 },
  { player: 'Jonny', round: 'DJ', score: 3, at: T + 3_600_000 + 30_000 },
  { player: 'Jonny', round: 'DJ', score: 2, at: T + 3_600_000 + 90_000 },
  { player: 'Julia', round: 'FJ', score: 2, at: T + 9_000_000 },
];

// Not started yet: everyone 0, listed players included.
assert.deepEqual(ghostScoresAt(ev, starts, null, 0, ['Kevin']), { Kevin: 0, Jonny: 0, Julia: 0 });
// Tap before / after the elapsed point in the same round.
assert.deepEqual(ghostScoresAt(ev, starts, 'J', 60_000), { Jonny: 1, Julia: 1 });
assert.deepEqual(ghostScoresAt(ev, starts, 'J', 9_999), { Jonny: 0, Julia: 0 });
assert.deepEqual(ghostScoresAt(ev, starts, 'J', 10_000), { Jonny: 1, Julia: 0 }); // exactly at = counts
// Earlier rounds carry over; DJ taps replay by elapsed time.
assert.deepEqual(ghostScoresAt(ev, starts, 'DJ', 0), { Jonny: 2, Julia: 1 });
assert.deepEqual(ghostScoresAt(ev, starts, 'DJ', 45_000), { Jonny: 3, Julia: 1 });
assert.deepEqual(ghostScoresAt(ev, starts, 'DJ', 120_000), { Jonny: 2, Julia: 1 }); // a −1 is replayed too
// Ghost never started Final: final = their score after earlier rounds; FJ taps ignored.
assert.deepEqual(ghostScoresAt(ev, starts, 'FJ', 999_999_999), { Jonny: 2, Julia: 1 });
// ISO timestamps work the same as ms.
const iso = ev.map(e => ({ ...e, at: new Date(e.at).toISOString() }));
const isoStarts = { J: new Date(starts.J).toISOString(), DJ: new Date(starts.DJ).toISOString() };
assert.deepEqual(ghostScoresAt(iso, isoStarts, 'DJ', 45_000), { Jonny: 3, Julia: 1 });

assert.equal(currentRound({}), null);
assert.equal(currentRound({ J: 1, DJ: 2 }), 'DJ');
assert.equal(fmtClock(210_000), '3:30');
assert.equal(fmtClock(-5), '0:00');

const [demo] = demoGhostGames(['Jonny']);
assert.ok(!demo.players.includes('Jonny'));
assert.ok(demo.events.every(e => e.score >= 0));
const atEnd = ghostScoresAt(demo.events, demo.starts, 'FJ', 3_600_000);
for (const p of demo.players) {
  const last = demo.events.filter(e => e.player === p).at(-1);
  assert.equal(atEnd[p], last ? last.score : 0);
}
console.log('ghost checks passed');
