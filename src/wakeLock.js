// Keeps the phone's screen on while keeping score, like a recipe page.
// The phone drops the lock whenever the app is hidden, so it's taken again on
// return. After IDLE_MS without a tap it lets go, so a phone left on the Play
// screen doesn't stay lit all night; the next tap turns it back on.
import { useEffect } from 'react';

const IDLE_MS = 60 * 60 * 1000;

export function useKeepAwake(on) {
  useEffect(() => {
    if (!on || !navigator.wakeLock) return; // older phones: the screen just sleeps as usual
    let lock = null, asking = false, stopped = false, idle = null;

    const release = () => { lock?.release().catch(() => {}); lock = null; };
    const acquire = async () => {
      if (stopped || asking || (lock && !lock.released) || document.visibilityState !== 'visible') return;
      asking = true;
      try {
        const l = await navigator.wakeLock.request('screen');
        if (stopped) l.release().catch(() => {}); else lock = l;
      } catch { /* refused, e.g. battery saver: try again on the next tap */ }
      asking = false;
    };
    const active = () => {
      clearTimeout(idle);
      idle = setTimeout(release, IDLE_MS);
      acquire();
    };
    const onVisible = () => { if (document.visibilityState === 'visible') active(); };

    active();
    document.addEventListener('visibilitychange', onVisible);
    document.addEventListener('pointerdown', active);
    return () => {
      stopped = true;
      clearTimeout(idle);
      document.removeEventListener('visibilitychange', onVisible);
      document.removeEventListener('pointerdown', active);
      release();
    };
  }, [on]);
}
