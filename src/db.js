import { supabase } from './supabase.js';
import { PLAYER_CITY } from './model.js';

// True once loaded games rows turn out to have the 'partial' column, so saves
// only send it when the database can take it.
export let partialSupported = false;

export async function fetchGames() {
  // PostgREST caps each response at 1000 rows, so page through the table.
  const PAGE = 1000;
  let data = [];
  for (let from = 0; ; from += PAGE) {
    const { data: rows, error } = await supabase
      .from('games')
      .select('*') // '*' so optional columns (final_correct) never break loading
      .order('date', { ascending: true })
      .order('couch_id', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw error;
    data = data.concat(rows);
    if (rows.length < PAGE) break;
  }

  if (data.length) partialSupported = 'partial' in data[0];

  // Group flat rows by couch_id, preserving insertion order (date+couch_id sorted).
  const couchMap = new Map();
  for (const row of data) {
    if (!couchMap.has(row.couch_id)) {
      couchMap.set(row.couch_id, { date: row.date, couch_id: row.couch_id, players: [], partial: false });
    }
    if (row.partial === true) couchMap.get(row.couch_id).partial = true;
    couchMap.get(row.couch_id).players.push({ name: row.player, city: row.city, score: row.score, final: row.final_correct ?? null });
  }

  return [...couchMap.values()];
}

// Fetch all players from the players table, ordered by name.
export async function fetchPlayers() {
  const { data, error } = await supabase
    .from('players')
    .select('name, city')
    .order('name', { ascending: true });
  if (error) throw error;
  return data; // [{ name, city }, ...]
}

// Insert a new player into the players table.
export async function addPlayer(name, city) {
  const { error } = await supabase.from('players').insert({ name, city });
  if (error) throw error;
}

// Replace every row for a date with the corrected couches. The replace_day()
// database function deletes and inserts in one transaction, so a failed or
// blocked delete can never leave duplicates behind.
// `finals` is an optional { name: true|false } of Final Jeopardy right/wrong.
export async function replaceDay(date, couches, playerCityFn, finals) {
  const rows = gameRows(date, couches, playerCityFn, finals).map(({ date: _d, ...row }) => row);
  const { error } = await supabase.rpc('replace_day', { d: date, rows });
  if (error) throw error;
}

// Delete every couch and score for a date.
export async function deleteDay(date) {
  const { error } = await supabase.from('games').delete().eq('date', date);
  if (error) throw error;
}

// Insert game results. `playerCityFn` is an optional (name => city) lookup;
// falls back to the hardcoded PLAYER_CITY map for known players.
export async function insertGame(date, couches, playerCityFn, finals) {
  const { error } = await supabase.from('games').insert(gameRows(date, couches, playerCityFn, finals));
  if (error) throw error;
}

// Flat games rows for a night: one couch_id per couch.
function gameRows(date, couches, playerCityFn, finals = {}) {
  const cityOf = playerCityFn || (name => PLAYER_CITY[name] || 'DC');
  const rows = [];
  for (const couch of couches) {
    const names = Object.keys(couch.players);
    if (!names.length) continue;
    const city = cityOf(names[0]);
    const suffix = Math.random().toString(36).slice(2, 8);
    const couch_id = `${date}_${city}_${suffix}`;
    for (const name of names) {
      rows.push({
        date,
        couch_id,
        player: name,
        city: cityOf(name),
        score: couch.players[name],
        // Only sent when marked, so unmarked rows don't need the column.
        ...(typeof finals[name] === 'boolean' ? { final_correct: finals[name] } : {}),
        // Partial game (stream glitch etc.): kept, but left out of ratings and medals.
        ...(partialSupported ? { partial: !!couch.partial } : {}),
      });
    }
  }
  return rows;
}

// ── Rulings ──────────────────────────────────────────────────────────────────
// Tables and the resolve_ruling() function are created by rulings_setup.sql.

// All rulings, newest first, each with its votes: [{ ..., votes: [{ voter, vote }] }]
export async function fetchRulings() {
  const [{ data: rulings, error: e1 }, { data: votes, error: e2 }] = await Promise.all([
    supabase.from('rulings').select('*').order('created_at', { ascending: false }).limit(100),
    supabase.from('ruling_votes').select('ruling_id, voter, vote'),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  return rulings.map(r => ({ ...r, votes: votes.filter(v => v.ruling_id === r.id) }));
}

export async function askRuling({ date, player, answer, said, note }) {
  const { error } = await supabase.from('rulings').insert({ date, player, answer, said, note: note || null });
  if (error) throw error;
}

export async function castVote(rulingId, voter, vote) {
  const { error } = await supabase.from('ruling_votes')
    .upsert({ ruling_id: rulingId, voter, vote }, { onConflict: 'ruling_id,voter' });
  if (error) throw error;
}

// Asks the database to decide the ruling if it's ready. Returns 'open' | 'passed' | 'denied'.
export async function resolveRuling(rulingId) {
  const { data, error } = await supabase.rpc('resolve_ruling', { rid: rulingId });
  if (error) throw error;
  return data;
}
