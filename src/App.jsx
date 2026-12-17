import { useState, useEffect, useCallback } from 'react';
import { fmtDate, Ico } from './components/shared.jsx';
import { buildRatingMap, ALL_PLAYERS, PLAYER_CITY } from './model.js';
import { fetchGames, fetchPlayers, fetchRulings } from './db.js';
import { getMe, setMe as saveMe } from './viewer.js';
import { FEATURES } from './features.js';
import { APP_VERSION } from './version.js';
import { useFreshen } from './freshen.js';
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
  const [me, setMeState] = useState(getMe);           // who's viewing on this device
  const [askWho, setAskWho] = useState(() => !getMe());
  // After a game: show that night's results (with the rulings popup first, if it's on).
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

  // Stable across renders: the Rulings screen reloads whenever this changes.
  const reload = useCallback(async () => {
    const [data, pList] = await Promise.all([fetchGames(), fetchPlayers()]);
    setCouches(data);
    setRatingMap(buildRatingMap(data));
    setLastDate(data.length ? data[data.length - 1].date : '');
    setPlayers(pList);
    return data;
  }, []);

  useEffect(() => { reload(); }, []);
  useFreshen(!!editTarget || tab === 'rulings', reload);

  // Open rulings, for the badge on the Rulings tab. Polled, refreshed when the
  // app comes back into view, and updated whenever the Rulings screen loads.
  const [rulingsList, setRulingsList] = useState([]);
  const refreshRulings = useCallback(() => { fetchRulings().then(setRulingsList).catch(() => {}); }, []);
  useEffect(() => {
    refreshRulings();
    const t = setInterval(refreshRulings, 45000);
    const onShow = () => { if (document.visibilityState === 'visible') refreshRulings(); };
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener('focus', onShow);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onShow); window.removeEventListener('focus', onShow); };
  }, [refreshRulings]);
  const openRulings = rulingsList.filter(r => r.status === 'open' && Date.now() - Date.parse(r.created_at) < 24 * 3600 * 1000);
  const waitingForMe = me ? openRulings.filter(r => r.player !== me && !(r.votes || []).some(v => v.voter === me)) : [];

  function handleSaved(date, couchData) {
    const n = couchData.reduce((s, c) => s + Object.keys(c.players).length, 0);
    setToast(`${n} score${n > 1 ? 's' : ''} saved ✓`);
    setTimeout(() => setToast(''), 2600);
    if (FEATURES.rulingsPopup) setAskRulings(date); else showResults(date);
  }

  // Another phone submitted the shared game this phone was in.
  function handleRemoteSubmitted(date, by) {
    setToast(`${by || 'Someone'} submitted the game ✓`);
    setTimeout(() => setToast(''), 3200);
    showResults(date);
  }

  function handleEdit(date) {
    setResultsDate(date); // Edit lives on Results; come back to this night

    setEditTarget({ date, couches: couches.filter(c => c.date === date) });
  }

  function handleEditSaved(date, couchData) {
    setToast('Changes saved ✓');
    setTimeout(() => setToast(''), 2600);
    setEditTarget(null);
    // Go back to where Edit was tapped (Results or Standings), on that night.
    setResultsDate(date);
    setTab('results');
  }

  function handleEditDeleted(date) {
    setToast(`Deleted ${fmtDate(date)} ✓`);
    setTimeout(() => setToast(''), 2600);
    setEditTarget(null);
    setResultsDate(null);
    setTab('results');
  }

  if (!couches) {
    return (
      <>
        <header>
          <div className="wordmark"><span className="kur">KUR</span><span className="jeop">JEOPARDY</span></div>
          <div className="tagline">The Kurjata Family League<span className="ver">v{APP_VERSION}</span></div>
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
          <div className="tagline">The Kurjata Family League<span className="ver">v{APP_VERSION}</span></div>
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
        <div className="tagline">The Kurjata Family League<span className="ver">v{APP_VERSION}</span></div>
      </header>

      {tab === 'board' && <StandingsView couches={couches} ratingMap={ratingMap} />}
      {tab === 'entry' && <EntryView onSubmit={handleSaved} reload={reload} lastDate={lastDate} ratingMap={ratingMap} players={players}
        couches={couches} me={me} onChangeMe={() => setAskWho(true)} onRemoteSubmitted={handleRemoteSubmitted} />}
      {tab === 'rulings' && <RulingsView key={rulingDate || 'rulings'} me={me} onRulings={setRulingsList} onChangeMe={() => setAskWho(true)}
        couches={couches} reload={reload} startAskDate={rulingDate}
        onAskDone={rulingDate ? () => showResults(rulingDate) : null} />}
      {tab === 'results' && (resultsDate || lastDate) && (() => {
        const d = resultsDate || lastDate;
        return <NightResultsView date={d} couches={couches} ratingMap={ratingMap}
          onDate={setResultsDate} onEdit={handleEdit}
          onRuling={() => startRuling(d)} />;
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
        <button className={tab === 'board' ? 'on' : ''} onClick={() => setTab('board')}>
          {Ico.trophy}<span>Standings</span></button>
        <button className={`${tab === 'rulings' ? 'on' : ''} ${waitingForMe.length ? 'rul-waiting' : openRulings.length ? 'rul-open' : ''}`}
          onClick={() => setTab('rulings')}
          aria-label={waitingForMe.length ? `Rulings, ${waitingForMe.length} waiting for your vote` : 'Rulings'}>
          <span className="nav-ico">{Ico.gavel}
            {waitingForMe.length > 0 ? <span className="nav-badge">{waitingForMe.length}</span>
              : openRulings.length > 0 ? <span className="nav-dot" /> : null}</span>
          <span>Rulings</span></button>
      </nav>
    </>
  );
}
