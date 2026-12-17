// Feature switches. Turned-off features stay in the code (and their data stays
// in the database and still counts in the math); only their screens are hidden.
export const FEATURES = {
  liveGame: false,      // shared live games, round clock, live leaderboard, ghosts
  partialGame: false,   // "Partial game" checkbox and partial tags
  finalJeopardy: false, // Final ✓/✗ marks, Final column and Final results section
  rulingsPopup: false,  // "Need any rulings?" popup after every submit (Results has a button instead)
};
