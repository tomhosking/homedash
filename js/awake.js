import { prefs } from './store.js';
import { $ } from './ui.js';

let lock = null;
let asking = false;

export const canStayAwake = () => 'wakeLock' in navigator;

// Safe to call often. The device drops the lock whenever it likes (app switch, low battery), and
// Safari refuses the first request on each page load until the screen is tapped, so app.js calls
// this on every tick, tap and return to the page.
export async function updateAwake() {
  if (!canStayAwake() || asking) return;
  if (!prefs().awake) {
    await lock?.release();
    lock = null;
  } else if ((!lock || lock.released) && document.visibilityState === 'visible') {
    asking = true;
    try {
      lock = await navigator.wakeLock.request('screen');
      // The setting may have been turned off while the request was pending.
      if (!prefs().awake) await lock.release();
    } catch {
      lock = null;
    }
    asking = false;
  }
  $('awake-hint').hidden = !prefs().awake || Boolean(lock && !lock.released);
}
