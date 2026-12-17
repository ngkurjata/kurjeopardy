// An installed app has no refresh button and can sit in the background for days.
// When it comes back into view: on a new day or a new version, reload the page;
// otherwise just re-read the scores. An unfinished game is kept (see draft.js).
import { useEffect, useRef } from 'react';
import { localToday } from './components/shared.jsx';

const TRIED = 'kurjeopardy.updateTried';
const bundleIn = html => html.match(/\/assets\/index-[\w-]+\.js/)?.[0];

// True if the live site is serving a different build than the one running here.
async function newVersionOut() {
  const mine = bundleIn([...document.scripts].map(s => s.src).join(' '));
  if (!mine) return false; // local dev
  const live = bundleIn(await (await fetch('/', { cache: 'no-store' })).text());
  if (!live || live === mine || sessionStorage.getItem(TRIED) === live) return false;
  sessionStorage.setItem(TRIED, live); // only try once per version, never loop
  return true;
}

// busy: someone may be typing or editing, so don't reload the page under them.
export function useFreshen(busy, reloadScores) {
  const isBusy = useRef(busy);
  isBusy.current = busy;
  useEffect(() => {
    const openedOn = localToday();
    const onShow = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        if (!isBusy.current && (localToday() !== openedOn || await newVersionOut()) && !isBusy.current) {
          location.reload();
          return;
        }
        await reloadScores();
      } catch { /* offline: carry on with what's here */ }
    };
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, [reloadScores]);
}
