import { createService } from './oauth.js';
import { $, button, h, iconButton, link, setIcon, signInProblem } from './ui.js';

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
let drawn = '';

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
    const state = await spotify.request(`${API}?additional_types=track,episode`);
    player = readPlayer(state);
    // Check again as the track ends, so the next one shows promptly.
    if (player?.playing) next = Math.min(PLAYING_EVERY, Math.max(state.item.duration_ms - state.progress_ms, 0) + 1000);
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
  // Most checks find nothing new, and drawing again would reload the artwork.
  const latest = JSON.stringify([spotify.isConnected(), problem, note, player]);
  if (latest === drawn) return;
  drawn = latest;
  const root = $('spotify');
  if (!spotify.isConnected() || problem) {
    const connect = () => (spotify.isConnected() ? spotify.signIn() : openSettings('settings-spotify'));
    $('spotify-actions').replaceChildren();
    root.replaceChildren(problem ? signInProblem(problem, connect) : button('Connect Spotify', connect));
    return;
  }
  // The buttons are only made once, so a refresh never swallows a tap or loses focus.
  const actions = $('spotify-actions');
  if (!actions.childElementCount) {
    actions.append(iconButton('previous', 'Previous', () => send('POST', 'previous')), iconButton('play', 'Play', toggle), iconButton('next', 'Next', () => send('POST', 'next')));
  }
  if (player?.playing) setIcon(actions.children[1], 'pause', 'Pause');
  else setIcon(actions.children[1], 'play', 'Play');
  if (!player) {
    root.replaceChildren(h('p.empty', {}, note || 'Nothing playing.'));
    return;
  }
  root.replaceChildren(
    player.art ? h('img', { src: player.art, alt: '' }) : '',
    h('p', {}, link(player.link, player.title), h('small', {}, note || player.by)),
  );
}
