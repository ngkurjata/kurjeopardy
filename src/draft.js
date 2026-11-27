// The Add Scores form auto-saves on this phone while a game is in progress,
// so closing the app mid-game doesn't lose the tally. Cleared on submit.

const KEY = 'kurjeopardy.draft';

export function loadDraft() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!d || !d.date || !Array.isArray(d.couches)) return null;
    // Only worth restoring if someone has actually scored.
    const scored = d.couches.some(c => Object.values(c.players || {}).some(v => v > 0));
    return scored ? d : null;
  } catch { return null; }
}

export function saveDraft(d) {
  try { if (d) localStorage.setItem(KEY, JSON.stringify(d)); else localStorage.removeItem(KEY); }
  catch { /* storage blocked: the tally just won't survive a reload */ }
}
