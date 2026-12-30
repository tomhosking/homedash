import { renderActivities } from './activities.js';
import { updateAwake } from './awake.js';
import { refreshEvents, renderEvents } from './calendar.js';
import { editRecipe, renderCoffee } from './coffee.js';
import { applyFont } from './font.js';
import { finishSignIn } from './oauth.js';
import { refreshPlaces } from './places.js';
import { openCalendars, openSettings } from './settings.js';
import { refreshSpotify, renderSpotify } from './spotify.js';
import { prefs } from './store.js';
import { $, h, iconButton } from './ui.js';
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

function render() {
  document.documentElement.dataset.theme = prefs().theme;
  renderClock();
  renderWeather(settings);
  renderEvents(settings, calendars);
  renderActivities();
}

const report = (error) => console.warn(error);

let eventsAt = 0;

async function updateWeather() {
  if (Date.now() - (getWeather()?.fetchedAt ?? 0) >= WEATHER_EVERY) await refreshWeather().catch(report);
  render();
  await refreshPlaces().catch(report);
  renderActivities();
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
  updateWeather();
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

renderCoffee();
$('coffee-actions').append(iconButton('plus', 'Add a recipe', () => editRecipe()));
$('settings').append(iconButton('settings', 'Settings', () => settings()));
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
document.addEventListener('click', updateAwake);
window.addEventListener('online', refreshAll);
window.addEventListener('resize', render);
