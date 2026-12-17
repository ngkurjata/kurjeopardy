# Kurjeopardy

The Kurjata family's Jeopardy score app. Family members in three cities watch the show, log their scores on their phones, and compete in nightly results and standings. Owner: Nate.

## Rules for working here

1. **Deploy automatically.** When Nate asks for a change, make it, test it, and push it to `main` without waiting for approval or showing a preview (his decision, Dec 17 2026). A push to `main` auto-deploys to https://kurjeopardy.vercel.app. If a request is unclear, or a change could lose or alter saved scores, ask first.
   - **With every deploy, add 1 to `APP_VERSION` in `src/version.js`**, put `(vXXX)` at the end of the commit message, and tell Nate which version has the change. The number shows in the app header.
   - If a change needs SQL, give Nate the SQL first and deploy after he says it has run, unless the app works fine without it.
2. **Database changes: give Nate SQL to paste into the Supabase SQL Editor.** Don't run it yourself, through any tool. The Supabase project is `kurjeopardy`.
3. **Keep unused old features in the code** (live game, partial games, Final round, rulings popup). They are switched off on purpose in `src/features.js`. Don't delete them or tidy them away.

Give Nate clear, step-by-step instructions when he has something to do.

## Stack

- Vite 5, React 18, plain JavaScript, one stylesheet (`src/styles.css`). Phone-first, max width 520px.
- Supabase through `@supabase/supabase-js`. No logins: each device remembers who is using it.
- Env vars: `VITE_SUPABASE_URL`, `VITE_SUPABASE_KEY` (see `.env.example`). Never commit `.env` or `SupabasePW.txt`.
- Assume local and preview builds use the real database unless you have checked. Don't save, edit or delete test scores there, or vote on rulings.

```
npm install
npm run dev
npm run build                  # run before every deploy; if installs are blocked, bundle with esbuild instead and say so
node scripts/check-ghost.mjs   # checks for the ghost math; the only tests
```

## Screens (bottom tabs, in `src/App.jsx`)

| Tab | File in `src/components/` | What it does |
|---|---|---|
| Play (home) | `EntryView.jsx` | Pick players, tap scores, submit. Also edits or deletes a past night. |
| Results | `NightResultsView.jsx` | One night: winner boxes and a sortable list. |
| Standings | `StandingsView.jsx` | Medal tables by week, month, year, all time; plus Records. |
| Rulings | `RulingsView.jsx` | Family votes on disputed answers. Also reached from a button on Results. |

After a submit, the app goes straight to that night's results.

**Keep it simple.** Nate's design rule is "Don't make me think". Every screen should have one obvious next step, plain words, and no question the app can answer itself. Put rare options behind a link. Use "Tonight" / "Last night" (`nightName()`) and "3.3 to go" / "0.4 over" (`VsTarget`), not shorthand like "HCP". Don't add popups or extra rows of buttons without a strong reason.

## Other files in `src/`

- `model.js`: ratings, targets, nightly results, city teams. Also holds older standings functions that no screen uses.
- `medals.js`: nightly rankings and medal tables.
- `targets.js`: target scores shown during play.
- `db.js`: all Supabase calls, except live games (`live.js`).
- `viewer.js`: who is on this device, and player ordering.
- `draft.js`: saves an unfinished game on the phone.
- `wakeLock.js`: keeps the screen on while the Play tab is open (lets go after 60 minutes without a tap).
- `freshen.js`: when the app comes back into view, reloads for a new day or version, otherwise re-reads scores.
- `version.js`: the version number in the header.
- `features.js`: on/off switches for old features.
- `live.js`, `ghost.js`: the switched-off live game and ghost race.
- `data.js`: old bundled score history. Not imported; the app reads Supabase.

**Installable app:** `public/` holds the manifest and icons, and `index.html` links them. There's no service worker, on purpose: the app needs the internet anyway, and a cache could leave phones on old versions.

## Scoring rules

**Standings**
- Medal table: 1st = 3 points, 2nd = 2, 3rd = 1. Ties share a place (1, 1, 3).
- A night counts for players with 3+ players, and for cities with 2+ cities.

**Two views**
- Straight Up: raw score.
- Handicapped: score minus target. The target comes from the player's last 20 games and who shared their couch. It uses ratings from before that night.
- Handicapped winners leave out players with under 5 games, in the Results winner box, the Standings medal table and Records. Everyone below them moves up. They still count toward the 3+ players a night needs, and toward their city's average.

**Cities are fixed teams**, whatever couch or city someone played from (`CITY_TEAM` in `model.js`):
- Prince George (PG): Naomi, Stevie
- West Kelowna (WK): Nate, Kirsten, Eberley, Helena
- Dawson Creek (DC): everyone else, including Kevin

Straight Up city score = total of its players' scores. Handicapped city score = their average.

**Records** (under Standings): top 10 single nights, with ties for a place included. A city night needs 2+ of its players.

**Rulings**: a family vote that can only add +1 to the player's score for that night. First side to 3 votes wins; otherwise whoever is ahead after 24 hours, and a tie is a no. You can't vote on your own.

## Database

- `games`: one row per player per night (`date`, `couch_id`, `player`, `city`, `score`, optional `final_correct`, `partial`). A couch is a group who played on one screen.
- `players`: `name`, `city`.
- `rulings`, `ruling_votes`: set up by `rulings_setup.sql`.
- `live_games`, `live_scores`, `live_events`, `live_round_starts`: for the switched-off live game.
- Functions: `replace_day` (edit a night in one transaction), `resolve_ruling`, `live_bump`, `live_start_round`.

Only the rulings SQL is in the repo. Everything else exists only in Supabase, so check the real definition before writing SQL that changes it.

## Easy to get wrong

- `PLAYER_CITY` is not the team list. It sets the city saved on each row (it still has Kevin as WK). Scoring uses `teamOf()` / `CITY_TEAM`.
- A player added in the app always plays for Dawson Creek, so the app doesn't ask for a city. To put someone on another team, add them to `CITY_TEAM`.
- Submitting re-reads the scores first and warns if a picked player already has one that night. Two phones submitting the same game has caused duplicates before.
- Build dates from the local clock (`localToday()`), never `toISOString()`, which can shift the day.
- The 3-vote and 24-hour ruling limits are in both `RulingsView.jsx` and `resolve_ruling()`. Change them together.
- Partial games still in the data stay out of ratings, medals and records, even with the switch off.
- Supabase returns at most 1000 rows per request; `fetchGames()` pages through them.
