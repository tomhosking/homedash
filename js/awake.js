import { prefs, setPref } from './store.js';
import { $, icon, iconButton } from './ui.js';

// Before iPadOS 18.4, Home Screen apps are given a wake lock that does nothing (webkit.org/b/254545).
// Nothing reports that directly, but the Cookie Store API arrived in the same release as the fix.
const canLock = 'wakeLock' in navigator && !(navigator.standalone && !('cookieStore' in window));

let lock = null;
let video = null;
let asking = false;
let failed = false;

const isAwake = () => Boolean((lock && !lock.released) || (video && !video.paused));

async function takeLock() {
  const taken = await navigator.wakeLock.request('screen');
  taken.addEventListener('release', () => updateAwake());
  lock = taken;
}

// The fallback. Safari keeps the screen on for a playing video only if it has a sound track, isn't
// muted and doesn't have loop set, so this one is silent and jumps back before it ends.
async function playVideo() {
  // Mixes with music from other apps instead of stopping it.
  if (navigator.audioSession) navigator.audioSession.type = 'ambient';
  if (!video) {
    video = document.createElement('video');
    Object.assign(video, { src: 'awake.mp4', playsInline: true, disablePictureInPicture: true, disableRemotePlayback: true, className: 'awake' });
    video.setAttribute('aria-hidden', 'true');
    video.addEventListener('timeupdate', () => { if (video.currentTime > 20) video.currentTime = 0; });
    video.addEventListener('pause', renderAwake);
    document.body.append(video);
  }
  await video.play();
}

function release() {
  lock?.release();
  lock = null;
  video?.pause();
}

// Safe to call often. The device lets go whenever it likes (app switch, low battery), and Safari
// refuses the first request on each page load until the screen is tapped, so app.js calls this on
// every tick, tap and return to the page. Playing the video has to start within the tap itself.
export async function updateAwake({ tapped = false } = {}) {
  if (prefs().awake && !isAwake() && !asking && document.visibilityState === 'visible') {
    asking = true;
    try {
      if (canLock) await takeLock();
      else if (tapped || video) await playVideo();
    } catch {
      if (canLock && (tapped || video)) await playVideo().catch(() => {});
    }
    asking = false;
  }
  if (!prefs().awake) release();
  if (isAwake()) failed = false;
  renderAwake();
}

const awakeButton = iconButton('awakeOff', '', async () => {
  const turnOn = !isAwake();
  setPref('awake', turnOn);
  await updateAwake({ tapped: true });
  failed = turnOn && !isAwake();
  renderAwake();
});

function renderAwake() {
  const awake = isAwake();
  const label = awake ? 'Screen stays on. Tap to let it sleep' : 'Keep the screen on';
  if (awakeButton.title !== label) {
    awakeButton.replaceChildren(icon(awake ? 'awake' : 'awakeOff'));
    Object.assign(awakeButton, { title: label, ariaLabel: label });
    awakeButton.classList.toggle('on', awake);
  }
  const hint = $('awake-hint');
  hint.hidden = awake || !prefs().awake;
  hint.textContent = failed ? 'Couldn’t keep the screen on. Set Auto-Lock to Never in the Settings app.' : 'Tap anywhere to keep the screen on';
}

export function setUpAwake() {
  renderAwake();
  // Safari on iPad sends no click for a tap on plain text or empty space, but it does send touchend.
  for (const type of ['touchend', 'click']) {
    document.addEventListener(type, (event) => {
      if (!awakeButton.contains(event.target)) updateAwake({ tapped: true });
    }, { passive: true });
  }
  return awakeButton;
}
