import { useState, useEffect } from 'react';
import { fmtDate, Ico } from './components/shared.jsx';
import { buildRatingMap, ALL_PLAYERS, PLAYER_CITY } from './model.js';
import { fetchGames, fetchPlayers } from './db.js';
import { getMe, setMe as saveMe } from './viewer.js';
import WhoAreYouModal from './components/WhoAreYouModal.jsx';
import StandingsView from './components/StandingsView.jsx';
import EntryView from './components/EntryView.jsx';
import RulingsView from './components/RulingsView.jsx';
import NightResultsView from './components/NightResultsView.jsx';

// Seed the players list with the hardcoded roster so the UI is never blank
// while the DB fetch is in-flight.
const INITIAL_PLAYERS = ALL_PLAYERS.map(name => ({ name, city: PLAYER_CITY[name] || 'DC' }));

export default function App() {
  // Home is starting a game.
  const [tab, setTab] = useState('entry');
  const [toast, setToast] = useState('');
  const [couches, setCouches] = useState(null);
  const [ratingMap, setRatingMap] = useState({});
  const [lastDate, setLastDate] = useState('');
  const [players, setPlayers] = useState(INITIAL_PLAYERS);
  const [editTarget, setEditTarget] = useState(null); // { date, couches } | null
  const [boardNight, setBoardNight] = useState(null); // Standings night to open on
  const [me, setMeState] = useState(getMe);           // who's viewing on this device
  const [askWho, setAskWho] = useState(() => !getMe());
  // After a game: ask about rulings, then show that night's results.
  const [askRulings, setAskRulings] = useState(null); // date | null
  const [rulingDate, setRulingDate] = useState(null);  // prefill for Ask for a Ruling
  const [resultsDate, setResultsDate] = useState(null);

  function showResults(date) { setResultsDate(date); setRulingDate(null); setTab('results'); }
  function startRuling(date) { setRulingDate(date); setTab('rulings'); }

  function chooseMe(name) {
    saveMe(name);
    setMeState(name);
    setAskWho(false);
  }

  async function reload() {
    const [data, pList] = await Promise.all([fetchGames(), fetchPlayers()]);
    setCouches(data);
    setRatingMap(buildRatingMap(data));
    setLastDate(data.length ? data[data.length - 1].date : '');
    setPlayers(pList);
    return data;
  }

  useEffect(() => { reload(); }, []);

  function handleSaved(date, couchData) {
    const n = couchData.reduce((s, c) => s + Object.keys(c.players).length, 0);
    setToast(`Logged ${n} score${n > 1 ? 's' : ''} for ${fmtDate(date)} ✓`);
    setTimeout(() => setToast(''), 2600);
    setAskRulings(date);
  }

  // Another phone submitted the shared game this phone was in.
  function handleRemoteSubmitted(date, by) {
    setToast(`${by || 'Someone'} submitted the game ✓`);
    setTimeout(() => setToast(''), 3200);
    showResults(date);
  }

  function handleEdit(date) {
    setBoardNight(date); // come back to this night after editing

    setEditTarget({ date, couches: couches.filter(c => c.date === date) });
  }

  function handleEditSaved(date, couchData) {
    const n = couchData.reduce((s, c) => s + Object.keys(c.players).length, 0);
    setToast(`Updated ${n} score${n > 1 ? 's' : ''} for ${fmtDate(date)} ✓`);
    setTimeout(() => setToast(''), 2600);
    setEditTarget(null);
    // Go back to where Edit was tapped (Results or Standings), on that night.
    setResultsDate(date);
    setTab(t => (t === 'results' ? 'results' : 'board'));
  }

  function handleEditDeleted(date) {
    setToast(`Deleted ${fmtDate(date)} ✓`);
    setTimeout(() => setToast(''), 2600);
    setEditTarget(null);
    setResultsDate(null);
    setTab(t => (t === 'results' ? 'results' : 'board'));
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
          onDeleted={handleEditDeleted}
          reload={reload}
          lastDate={lastDate}
          ratingMap={ratingMap}
          players={players}
          couches={couches}
          me={me}
          onChangeMe={() => setAskWho(true)}
        />
        {toast && <div className="toast">{toast}</div>}
        {askWho && <WhoAreYouModal players={players} me={me} onPick={chooseMe} onSkip={() => setAskWho(false)} />}
      </>
    );
  }

  return (
    <>
      <header>
        <div className="wordmark"><span className="kur">KUR</span><span className="jeop">JEOPARDY</span></div>
        <div className="tagline">The Kurjata Family League</div>
      </header>

      {tab === 'board' && <StandingsView couches={couches} ratingMap={ratingMap} lastDate={lastDate} onEdit={handleEdit} me={me}
        startNight={boardNight} />}
      {tab === 'entry' && <EntryView onSubmit={handleSaved} reload={reload} lastDate={lastDate} ratingMap={ratingMap} players={players}
        couches={couches} me={me} onChangeMe={() => setAskWho(true)} onRemoteSubmitted={handleRemoteSubmitted} />}
      {tab === 'rulings' && <RulingsView key={rulingDate || 'rulings'} me={me} onChangeMe={() => setAskWho(true)}
        couches={couches} reload={reload} startAskDate={rulingDate}
        onAskDone={rulingDate ? () => showResults(rulingDate) : null} />}
      {tab === 'results' && (resultsDate || lastDate) && (() => {
        const d = resultsDate || lastDate;
        return <NightResultsView date={d} couches={couches} ratingMap={ratingMap}
          onDate={setResultsDate} onEdit={handleEdit}
          onRuling={() => startRuling(d)} onDone={() => { setBoardNight(d); setTab('board'); }} />;
      })()}
      {tab === 'results' && !(resultsDate || lastDate) && <div className="scroll"><div className="empty">No games yet.</div></div>}

      {askRulings && (
        <div className="modal-back">
          <div className="modal-box" style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 36 }}>⚖️</div>
            <div className="modal-title" style={{ marginTop: 6 }}>Need any rulings?</div>
            <div className="modal-text">Anyone say something close that should count?</div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button className="pp" style={{ flex: 1, padding: '12px 0', fontSize: 15 }}
                onClick={() => { const d = askRulings; setAskRulings(null); startRuling(d); }}>Yes</button>
              <button className="big-btn" style={{ flex: 1, marginTop: 0, padding: '12px 0', fontSize: 15 }}
                onClick={() => { const d = askRulings; setAskRulings(null); showResults(d); }}>No</button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
      {askWho && <WhoAreYouModal players={players} me={me} onPick={chooseMe} onSkip={() => setAskWho(false)} />}

      <nav>
        <button className={tab === 'entry' ? 'on' : ''} onClick={() => setTab('entry')}>
          {Ico.plus}<span>Play</span></button>
        <button className={tab === 'results' ? 'on' : ''} onClick={() => { setResultsDate(null); setRulingDate(null); setTab('results'); }}>
          {Ico.chart}<span>Results</span></button>
        <button className={tab === 'board' ? 'on' : ''} onClick={() => { setBoardNight(null); setTab('board'); }}>
          {Ico.trophy}<span>Standings</span></button>
        <button className={tab === 'rulings' ? 'on' : ''} onClick={() => setTab('rulings')}>
          {Ico.gavel}<span>Rulings</span></button>
      </nav>
    </>
  );
}
