import { renderActivities } from './activities.js';
import { setUpAwake, updateAwake } from './awake.js';
import { refreshEvents, renderEvents } from './calendar.js';
import { editRecipe, renderCoffee } from './coffee.js';
import { applyFont } from './font.js';
import { setUpFullscreen } from './fullscreen.js';
import { refreshLocal } from './local.js';
import { finishSignIn } from './oauth.js';
import { refreshPlaces } from './places.js';
import { openCalendars, openSettings } from './settings.js';
import { refreshSpotify, renderSpotify } from './spotify.js';
import { prefs, setPref } from './store.js';
import { $, h, iconButton, setIcon } from './ui.js';
import { getWeather, refreshWeather, renderWeather } from './weather.js';

const WEATHER_EVERY = 15 * 60e3;
const EVENTS_EVERY = 5 * 60e3;

const settings = (section) => openSettings(refreshAll, section);
const calendars = () => openCalendars(refreshAll);

function renderClock() {
  const now = new Date();
  const hours = now.getHours();
  const twelve = prefs().clock === '12';
  const minutes = String(now.getMinutes()).padStart(2, '0');
  $('clock').replaceChildren(String(twelve ? hours % 12 || 12 : String(hours).padStart(2, '0')), h('span', {}, ':'), minutes,
    ...(twelve ? [h('small', {}, hours < 12 ? 'am' : 'pm')] : []));
  $('clock').dateTime = `${String(hours).padStart(2, '0')}:${minutes}`;
  $('date').textContent = now.toLocaleDateString(navigator.language, { weekday: 'long', day: 'numeric', month: 'long' });
}

const deviceDark = matchMedia('(prefers-color-scheme: dark)');
const isDark = () => (prefs().theme === 'auto' ? deviceDark.matches : prefs().theme === 'dark');

const themeButton = iconButton('moon', '', () => {
  setPref('theme', isDark() ? 'light' : 'dark');
  renderTheme();
});

function renderTheme() {
  const dark = isDark();
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => { meta.content = dark ? '#0d1521' : '#f7f9fc'; });
  setIcon(themeButton, dark ? 'sun' : 'moon', dark ? 'Switch to light mode' : 'Switch to dark mode');
}

function render() {
  renderTheme();
  renderClock();
  renderWeather(settings);
  renderEvents(settings, calendars);
  renderActivities();
}

const report = (error) => console.warn(error);

let eventsAt = 0;

async function updateWeather() {
  if (Date.now() - (getWeather()?.fetchedAt ?? 0) < WEATHER_EVERY) return;
  await refreshWeather().catch(report);
  renderWeather(settings);
  renderActivities();
}

function updateNearby() {
  for (const refresh of [refreshPlaces, refreshLocal]) refresh().then((changed) => changed && renderActivities()).catch(report);
}

async function updateEvents() {
  if (Date.now() - eventsAt < EVENTS_EVERY) return;
  eventsAt = Date.now();
  await refreshEvents().catch(report);
  renderEvents(settings, calendars);
}

function update() {
  render();
  updateAwake();
  updateWeather().then(updateNearby);
  updateEvents();
}

function refreshAll() {
  eventsAt = 0;
  update();
  renderSpotify();
  refreshSpotify();
}

function tick() {
  update();
  setTimeout(tick, 60000 - (Date.now() % 60000) + 50);
}

renderTheme();
renderCoffee();
$('coffee-actions').append(iconButton('plus', 'Add a recipe', () => editRecipe()));
$('settings').append(setUpFullscreen(), setUpAwake(), themeButton, iconButton('settings', 'Settings', () => settings()));
await finishSignIn();
renderSpotify(settings);
refreshSpotify();
tick();
applyFont().catch(report).then(() => document.fonts.ready).then(render);
navigator.storage?.persist?.().catch(report);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  update();
  refreshSpotify();
});
window.addEventListener('online', refreshAll);
// Turning or resizing the screen sends a burst of these, so draw once per frame.
let frame = 0;
window.addEventListener('resize', () => {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(render);
});
deviceDark.addEventListener('change', renderTheme);
