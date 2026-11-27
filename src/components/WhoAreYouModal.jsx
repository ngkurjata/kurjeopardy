// One-time "Who are you?" picker. The choice is remembered on this device and
// used to put the viewer and their usual couch-mates first.
export default function WhoAreYouModal({ players, me, onPick, onSkip }) {
  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)',
      zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '0 20px',
    }}>
      <div style={{
        background: 'linear-gradient(160deg,var(--panel),var(--jeop-deep))',
        border: '1px solid var(--line)', borderRadius: 16,
        padding: '22px 18px', width: '100%', maxWidth: 380,
        boxShadow: '0 12px 40px rgba(0,0,0,0.6)',
      }}>
        <div style={{
          fontFamily: "'Oswald',sans-serif", fontWeight: 700, fontSize: 15,
          letterSpacing: 1.5, textTransform: 'uppercase', color: 'var(--gold-soft)',
          marginBottom: 6,
        }}>Who are you?</div>
        <div className="hint" style={{ textAlign: 'left', marginTop: 0, marginBottom: 14 }}>
          We'll put you and your usual couch-mates first. This is remembered on this device.
        </div>
        <div className="player-pick">
          {players.map(({ name }) => (
            <button key={name} className={`pp${me === name ? ' sel' : ''}`}
              onClick={() => onPick(name)}>{name}</button>
          ))}
        </div>
        <div className="hint" style={{ marginTop: 14 }}>
          <span style={{ textDecoration: 'underline', cursor: 'pointer' }} onClick={onSkip}>
            Skip for now
          </span>
        </div>
      </div>
    </div>
  );
}
