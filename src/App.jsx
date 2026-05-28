import { useState, useEffect } from 'react';
import { fmtDate, Ico } from './components/shared.jsx';
import { buildRatingMap, ALL_PLAYERS, PLAYER_CITY } from './model.js';
import { fetchGames, fetchPlayers } from './db.js';
import LeaderboardView from './components/LeaderboardView.jsx';
import EntryView from './components/EntryView.jsx';
import ChatView from './components/ChatView.jsx';

// Seed the players list with the hardcoded roster so the UI is never blank
// while the DB fetch is in-flight.
const INITIAL_PLAYERS = ALL_PLAYERS.map(name => ({ name, city: PLAYER_CITY[name] || 'DC' }));

export default function App() {
  const [tab, setTab] = useState('board');
  const [toast, setToast] = useState('');
  const [couches, setCouches] = useState(null);
  const [ratingMap, setRatingMap] = useState({});
  const [lastDate, setLastDate] = useState('');
  const [players, setPlayers] = useState(INITIAL_PLAYERS);
  const [editTarget, setEditTarget] = useState(null); // { date, couches } | null

  async function reload() {
    const [data, pList] = await Promise.all([fetchGames(), fetchPlayers()]);
    setCouches(data);
    setRatingMap(buildRatingMap(data));
    setLastDate(data.length ? data[data.length - 1].date : '');
    setPlayers(pList);
  }

  useEffect(() => { reload(); }, []);

  function handleSaved(date, couchData) {
    const n = couchData.reduce((s, c) => s + Object.keys(c.players).length, 0);
    setToast(`Logged ${n} score${n > 1 ? 's' : ''} for ${fmtDate(date)} ✓`);
    setTimeout(() => setToast(''), 2600);
    setTab('board');
  }

  function handleEdit(date) {
    setEditTarget({ date, couches: couches.filter(c => c.date === date) });
  }

  function handleEditSaved(date, couchData) {
    const n = couchData.reduce((s, c) => s + Object.keys(c.players).length, 0);
    setToast(`Updated ${n} score${n > 1 ? 's' : ''} for ${fmtDate(date)} ✓`);
    setTimeout(() => setToast(''), 2600);
    setEditTarget(null);
    setTab('board');
  }

  if (!couches) {
    return (
      <>
        <header>
          <div className="wordmark"><span className="kur">KUR</span><span className="jeop">JEOPARDY</span></div>
          <div className="tagline">The Kurjata Family League</div>
        </header>
        <div className="scroll" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="empty">Loading Kurjeopardy…</div>
        </div>
      </>
    );
  }

  if (editTarget) {
    return (
      <>
        <header>
          <div className="wordmark"><span className="kur">KUR</span><span className="jeop">JEOPARDY</span></div>
          <div className="tagline">The Kurjata Family League</div>
        </header>
        <EntryView
          key={editTarget.date}
          editDate={editTarget.date}
          editCouches={editTarget.couches}
          onCancel={() => setEditTarget(null)}
          onSubmit={handleEditSaved}
          reload={reload}
          lastDate={lastDate}
          ratingMap={ratingMap}
          players={players}
        />
        {toast && <div className="toast">{toast}</div>}
      </>
    );
  }

  return (
    <>
      <header>
        <div className="wordmark"><span className="kur">KUR</span><span className="jeop">JEOPARDY</span></div>
        <div className="tagline">The Kurjata Family League</div>
      </header>

      {tab === 'board' && <LeaderboardView couches={couches} ratingMap={ratingMap} lastDate={lastDate} players={players} onEdit={handleEdit} />}
      {tab === 'entry' && <EntryView onSubmit={handleSaved} reload={reload} lastDate={lastDate} ratingMap={ratingMap} players={players} />}
      {tab === 'chat' && <ChatView />}

      {toast && <div className="toast">{toast}</div>}

      <nav>
        <button className={tab === 'board' ? 'on' : ''} onClick={() => setTab('board')}>
          {Ico.trophy}<span>Standings</span></button>
        <button className={tab === 'entry' ? 'on' : ''} onClick={() => setTab('entry')}>
          {Ico.plus}<span>Add Scores</span></button>
        <button className={tab === 'chat' ? 'on' : ''} onClick={() => setTab('chat')}>
          {Ico.chat}<span>Chat</span></button>
      </nav>
    </>
  );
}
