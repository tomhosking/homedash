import { createService } from './oauth.js';
import { $, button, h, iconButton } from './ui.js';

const API = 'https://api.spotify.com/v1/me/player';
const PLAYING_EVERY = 10e3;
const IDLE_EVERY = 30e3;
const BACK_OFF = 2 * 60e3;

export const spotify = createService({
  name: 'spotify',
  label: 'Spotify',
  authorizeUrl: 'https://accounts.spotify.com/authorize',
  tokenUrl: 'https://accounts.spotify.com/api/token',
  scope: 'user-read-playback-state user-modify-playback-state',
});

let player = null;
let note = '';
let timer = 0;
let openSettings = () => {};

function readPlayer(state) {
  if (!state?.item) return null;
  const { item } = state;
  const images = item.album?.images ?? item.images ?? [];
  return {
    title: item.name,
    by: item.artists?.map((artist) => artist.name).join(', ') ?? item.show?.name ?? '',
    // Sizes come largest first; the middle one is about 300 px.
    art: (images[1] ?? images[0])?.url,
    link: item.external_urls?.spotify,
    playing: state.is_playing,
    left: item.duration_ms - state.progress_ms,
  };
}

function schedule(delay) {
  clearTimeout(timer);
  timer = setTimeout(refreshSpotify, delay);
}

export async function refreshSpotify() {
  clearTimeout(timer);
  if (!spotify.isConnected() || spotify.state().problem || document.visibilityState !== 'visible') return;
  let next = IDLE_EVERY;
  note = '';
  try {
    player = readPlayer(await spotify.request(`${API}?additional_types=track,episode`));
    // Check again as the track ends, so the next one shows promptly.
    if (player?.playing) next = Math.min(PLAYING_EVERY, Math.max(player.left, 0) + 1000);
  } catch (error) {
    next = Math.max(BACK_OFF, error.retryAfter || 0);
    if (error.status === 403) spotify.update({ problem: 'Spotify refused access. The account that made the Spotify app needs Premium.' });
    else if (!spotify.explain(error)) console.warn(error);
  }
  render();
  schedule(next);
}

async function send(method, path) {
  note = '';
  try {
    await spotify.request(`${API}/${path}`, { method });
  } catch (error) {
    // Spotify refuses "previous" on the first track, where a player would restart it.
    if (path === 'previous' && error.status === 403 && error.reason !== 'PREMIUM_REQUIRED') return send('PUT', 'seek?position_ms=0');
    if (error.reason === 'PREMIUM_REQUIRED') note = 'Spotify only allows this with Premium.';
    else if (error.status === 404) note = 'Start playing on one of your devices first.';
    else if (!spotify.explain(error)) note = 'Spotify didn’t respond. Try again.';
    render();
    schedule(5000);
    return undefined;
  }
  // Spotify takes a moment to report the change.
  schedule(600);
  return undefined;
}

function toggle() {
  const playing = Boolean(player?.playing);
  if (player) player.playing = !playing;
  render();
  send('PUT', playing ? 'pause' : 'play');
}

export function renderSpotify(settings = openSettings) {
  openSettings = settings;
  render();
}

function render() {
  const { problem } = spotify.state();
  const root = $('spotify');
  if (!spotify.isConnected() || problem) {
    const connect = () => (spotify.isConnected() ? spotify.signIn() : openSettings('settings-spotify'));
    $('spotify-actions').replaceChildren();
    root.replaceChildren(problem ? h('p.problem', {}, problem) : '', button(problem ? 'Sign in again' : 'Connect Spotify', connect));
    return;
  }
  // The buttons are only made once, so a refresh never swallows a tap or loses focus.
  const actions = $('spotify-actions');
  const mode = player?.playing ? 'pause' : 'play';
  if (!actions.childElementCount) {
    actions.append(iconButton('previous', 'Previous', () => send('POST', 'previous')), iconButton(mode, '', toggle), iconButton('next', 'Next', () => send('POST', 'next')));
  }
  const middle = actions.children[1];
  if (middle.dataset.mode !== mode) {
    const label = player?.playing ? 'Pause' : 'Play';
    middle.replaceChildren(...iconButton(mode, label).childNodes);
    Object.assign(middle, { title: label, ariaLabel: label });
    middle.dataset.mode = mode;
  }
  if (!player) {
    root.replaceChildren(h('p.empty', {}, note || 'Nothing playing.'));
    return;
  }
  root.replaceChildren(
    player.art ? h('img', { src: player.art, alt: '' }) : '',
    h('p', {}, h('a', { href: player.link, target: '_blank', rel: 'noopener' }, player.title), h('small', {}, note || player.by)),
  );
}
