// Shared live games: several phones keep score on the same game.
// Tables (live_games, live_scores) and the live_bump() RPC live in Supabase.

import { useEffect, useRef, useState } from 'react';
import { supabase } from './supabase.js';

// ── This phone's live game (so a refresh rejoins) ────────────────────────────
const KEY = 'kurjeopardy.live';

export function loadLive() {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) || 'null');
    return r && r.id ? r : null;
  } catch { return null; }
}

export function saveLive(r) {
  try { if (r) localStorage.setItem(KEY, JSON.stringify(r)); else localStorage.removeItem(KEY); }
  catch { /* storage blocked: a refresh just won't rejoin */ }
}

function deviceId() {
  try {
    let id = localStorage.getItem('kurjeopardy.device');
    if (!id) { id = Math.random().toString(36).slice(2, 10); localStorage.setItem('kurjeopardy.device', id); }
    return id;
  } catch { return Math.random().toString(36).slice(2, 10); }
}

// ── Database calls ───────────────────────────────────────────────────────────

// Creates the game and its score rows; returns the game id.
export async function createLiveGame(date, host, names) {
  const { data, error } = await supabase.from('live_games')
    .insert({ date, host, status: 'open' }).select('id').single();
  if (error) throw error;
  if (names.length) {
    const { error: e2 } = await supabase.from('live_scores')
      .insert(names.map((player, position) => ({ game_id: data.id, player, position, score: 0 })));
    if (e2) throw e2;
  }
  return data.id;
}

// Open games touched in the last 12 hours, newest first, each with its players in card order.
export async function fetchOpenLiveGames() {
  const since = new Date(Date.now() - 12 * 3600 * 1000).toISOString();
  const { data, error } = await supabase.from('live_games')
    .select('id, date, host, updated_at, live_scores(player, position)')
    .eq('status', 'open').gte('updated_at', since)
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return data.map(g => ({
    ...g,
    players: [...(g.live_scores || [])].sort((a, b) => a.position - b.position).map(s => s.player),
  }));
}

export async function fetchLiveGame(id) {
  const { data, error } = await supabase.from('live_games')
    .select('*').eq('id', id).maybeSingle(); // '*' so a missing round column isn't an error

  if (error) throw error;
  return data; // null if it's gone
}

export async function fetchLiveScores(id) {
  const { data, error } = await supabase.from('live_scores')
    .select('player, position, score').eq('game_id', id)
    .order('position', { ascending: true });
  if (error) throw error;
  return data;
}

// Atomic +/−; returns the new score.
export async function liveBump(id, player, delta) {
  const { data, error } = await supabase.rpc('live_bump', { gid: id, p: player, delta });
  if (error) throw error;
  return data;
}

export async function liveAddPlayer(id, player, position) {
  const { error } = await supabase.from('live_scores')
    .insert({ game_id: id, player, position, score: 0 });
  if (error && error.code !== '23505') throw error; // already there is fine
}

export async function liveRemovePlayer(id, player) {
  const { error } = await supabase.from('live_scores').delete().eq('game_id', id).eq('player', player);
  if (error) throw error;
}

export async function liveSetOrder(id, names) {
  const res = await Promise.all(names.map((player, position) =>
    supabase.from('live_scores').update({ position }).eq('game_id', id).eq('player', player)));
  const bad = res.find(r => r.error);
  if (bad) throw bad.error;
}

export async function liveResetScores(id) {
  const { error } = await supabase.from('live_scores').update({ score: 0 }).eq('game_id', id);
  if (error) throw error;
}

export async function liveSetDate(id, date) {
  const { error } = await supabase.from('live_games').update({ date }).eq('id', id);
  if (error) throw error;
}

export async function liveSetRound(id, round) {
  const { error } = await supabase.from('live_games').update({ round }).eq('id', id);
  if (error) throw error;
}

// Claims the submit. True only for the one phone that flips it from open.
export async function claimLiveSubmit(id) {
  const { data, error } = await supabase.from('live_games')
    .update({ status: 'submitted' }).eq('id', id).eq('status', 'open').select('id');
  if (error) throw error;
  return data.length > 0;
}

// Undo a claim if saving the scores failed.
export async function reopenLiveGame(id) {
  await supabase.from('live_games').update({ status: 'open' }).eq('id', id).eq('status', 'submitted');
}

export async function cancelLiveGame(id) {
  const { error } = await supabase.from('live_games')
    .update({ status: 'cancelled' }).eq('id', id).eq('status', 'open');
  if (error) throw error;
}

// ── Sync hook ────────────────────────────────────────────────────────────────
// Realtime changes + a 3s poll as a fallback. Handlers:
//   onSnapshot(game, rows)  full state (game may be null if deleted)
//   onRow(row)              one live_scores row changed
//   onMessage(event, data)  broadcast from another phone
// Returns { phones, send(event, data) }.
export function useLiveGame(id, me, handlers) {
  const [phones, setPhones] = useState(0);
  const h = useRef(handlers);
  h.current = handlers;
  const chRef = useRef(null);

  useEffect(() => {
    if (!id) { setPhones(0); return; }
    let alive = true;
    const pull = async () => {
      const seq = h.current.seq?.();
      try {
        const [game, rows] = await Promise.all([fetchLiveGame(id), fetchLiveScores(id)]);
        if (alive) h.current.onSnapshot(game, rows, seq);
      } catch { /* offline: try again next tick */ }
    };
    pull();
    // Score changes apply straight from the event; a quick follow-up read picks up
    // anything else (reorders, adds, removes).
    let soon = null;
    const pullSoon = () => { if (!soon) soon = setTimeout(() => { soon = null; pull(); }, 250); };

    const ch = supabase.channel(`live:${id}`, { config: { presence: { key: deviceId() }, broadcast: { self: false } } });
    ch.on('postgres_changes', { event: '*', schema: 'public', table: 'live_scores', filter: `game_id=eq.${id}` }, p => {
      if (p.eventType === 'UPDATE' && p.new?.player) h.current.onRow(p.new);
      pullSoon();
    })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'live_games', filter: `id=eq.${id}` }, () => pull())
      .on('broadcast', { event: 'msg' }, ({ payload }) => h.current.onMessage?.(payload?.event, payload?.data))
      .on('presence', { event: 'sync' }, () => { if (alive) setPhones(Object.keys(ch.presenceState()).length); })
      .subscribe(status => {
        if (status === 'SUBSCRIBED') { ch.track({ me: me || '' }); pull(); }
      });
    chRef.current = ch;

    const timer = setInterval(pull, 3000);
    const onVis = () => { if (document.visibilityState === 'visible') pull(); };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      alive = false;
      clearInterval(timer);
      clearTimeout(soon);
      document.removeEventListener('visibilitychange', onVis);
      supabase.removeChannel(ch);
      chRef.current = null;
    };
  }, [id, me]);

  const send = (event, data) =>
    chRef.current?.send({ type: 'broadcast', event: 'msg', payload: { event, data } });
  return { phones, send };
}
