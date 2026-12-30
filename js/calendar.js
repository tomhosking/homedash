import { createService } from './oauth.js';
import { load, remove, save } from './store.js';
import { $, button, fit, formatDate, h, iconButton } from './ui.js';

const API = 'https://www.googleapis.com/calendar/v3';
const DAYS_AHEAD = 7;
const SHOWN = 4;

// Its state also holds calendars: [{ id, name, colour, on }]
export const google = createService({
  name: 'google',
  label: 'Google',
  authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenUrl: 'https://oauth2.googleapis.com/token',
  scope: 'https://www.googleapis.com/auth/calendar.readonly',
  authorizeParams: { access_type: 'offline', prompt: 'consent' },
});

export const getCalendars = () => google.state().calendars ?? [];

export function toggleCalendar(id, on) {
  google.update({ calendars: getCalendars().map((calendar) => (calendar.id === id ? { ...calendar, on } : calendar)) });
}

export function disconnectGoogle() {
  const { refreshToken } = google.state();
  fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', body: new URLSearchParams({ token: refreshToken }) }).catch(() => {});
  google.disconnect();
  remove('events');
}

const api = (path, params) => google.request(`${API}${path}?${new URLSearchParams(params)}`);

export async function fetchCalendars() {
  const { items = [] } = await api('/users/me/calendarList', { minAccessRole: 'reader', maxResults: 250 });
  const known = new Map(getCalendars().map((calendar) => [calendar.id, calendar.on]));
  const calendars = items.map((item) => ({
    id: item.id,
    name: item.summaryOverride ?? item.summary,
    colour: item.backgroundColor,
    on: known.get(item.id) ?? Boolean(item.selected),
  }));
  google.update({ calendars });
  return calendars;
}

async function fetchEvents(calendar) {
  const until = new Date();
  until.setHours(0, 0, 0, 0);
  until.setDate(until.getDate() + DAYS_AHEAD);
  const { items = [] } = await api(`/calendars/${encodeURIComponent(calendar.id)}/events`, {
    singleEvents: true,
    orderBy: 'startTime',
    timeMin: new Date().toISOString(),
    timeMax: until.toISOString(),
    maxResults: 50,
  });
  return items
    .filter((item) => item.status !== 'cancelled' && item.eventType !== 'workingLocation')
    .filter((item) => !item.attendees?.some((person) => person.self && person.responseStatus === 'declined'))
    .map((item) => ({
      calendar: calendar.id,
      key: `${item.iCalUID}|${item.start.dateTime ?? item.start.date}`,
      title: item.summary ?? 'Busy',
      place: item.location?.split(/[\n,]/)[0].trim().replace(/^https?:.*/, '') ?? '',
      allDay: Boolean(item.start.date),
      // An all-day date has no time zone. Adding a time makes it parse as local midnight.
      start: new Date(item.start.dateTime ?? `${item.start.date}T00:00`).getTime(),
      end: new Date(item.end.dateTime ?? `${item.end.date}T00:00`).getTime(),
      colour: calendar.colour,
    }));
}

let latest = 0;

export async function refreshEvents() {
  if (!google.isConnected() || google.state().problem) return;
  const run = ++latest;
  try {
    const calendars = (await fetchCalendars()).filter((calendar) => calendar.on);
    const results = await Promise.allSettled(calendars.map(fetchEvents));
    const failed = results.filter((result) => result.status === 'rejected').map((result) => result.reason);
    if (failed.length && failed.length === results.length) throw failed[0];
    // A newer run knows about calendars turned on since this one started.
    if (!google.isConnected() || run !== latest) return;
    save('events', results.flatMap((result) => result.value ?? []).sort((a, b) => a.start - b.start || b.allDay - a.allDay));
  } catch (error) {
    if (!google.isConnected()) return;
    if (error.reason === 'accessNotConfigured') google.update({ problem: 'Turn on the Google Calendar API in your Google Cloud project, then sign in again.' });
    else if (!google.explain(error)) throw error;
  }
}

// Checked again here so turning a calendar off takes effect at once. An event in several calendars shows once.
function shownEvents() {
  const on = new Set(getCalendars().filter((calendar) => calendar.on).map((calendar) => calendar.id));
  const events = new Map();
  for (const event of load('events', [])) {
    if (event.end > Date.now() && on.has(event.calendar) && !events.has(event.key)) events.set(event.key, event);
  }
  return [...events.values()];
}

function dayLabel(date) {
  const today = new Date();
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === tomorrow.toDateString()) return 'Tomorrow';
  return date.toLocaleDateString(navigator.language, { weekday: 'long', day: 'numeric', month: 'long' });
}

function eventRow(event, day) {
  const ongoing = !event.allDay && event.start <= Date.now();
  const when = event.allDay ? 'All day' : ongoing ? 'Now' : formatDate(new Date(event.start));
  const dot = h('i');
  if (event.colour) dot.style.background = event.colour;
  return h(`li${ongoing ? '.ongoing' : ''}`, { 'data-row': 'event' },
    h('span.quiet', {}, day), h('span.when', {}, when), dot,
    h('span.what', {}, event.title, ongoing && h('small', {}, `until ${formatDate(new Date(event.end))}`)));
}

// The one to show large: whatever is on now, unless it lasts most of the day, or else the next to start within a day.
function pickNext(events) {
  const now = Date.now();
  const timed = events.filter((event) => !event.allDay).sort((a, b) => a.start - b.start);
  return timed.findLast((event) => event.start <= now && event.end - event.start <= 4 * 3600e3)
    ?? timed.find((event) => event.start > now && event.start - now < 24 * 3600e3);
}

function countdown(start) {
  const minutes = Math.ceil((start - Date.now()) / 60e3);
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.round(minutes / 60);
  return `in ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
}

function nextEvent(event) {
  const start = new Date(event.start);
  const ongoing = event.start <= Date.now();
  const isToday = start.toDateString() === new Date().toDateString();
  const when = ongoing ? 'Now' : isToday ? formatDate(start) : `${dayLabel(start)} ${formatDate(start)}`;
  const detail = [ongoing ? `until ${formatDate(new Date(event.end))}` : isToday && countdown(event.start), event.place].filter(Boolean).join(', ');
  return h(`div.next${ongoing ? '.ongoing' : ''}`, {}, h('p.title', {}, event.title), h('p', {}, h('b.when', {}, when), ' ', h('span.quiet', {}, detail)));
}

export function renderEvents(openSettings, openCalendars) {
  const root = $('events');
  const { problem } = google.state();
  const connect = () => (google.isConnected() ? google.signIn() : openSettings('settings-google'));
  $('events-actions').replaceChildren(...(google.isConnected()
    ? [problem && button('Sign in again', connect), iconButton('calendar', 'Choose calendars', openCalendars)].filter(Boolean)
    : []));

  if (!google.isConnected()) {
    root.replaceChildren(h('p.empty', {}, problem ?? 'Your Google Calendar events for the next week will show here.'), button('Connect Google Calendar', connect));
    return;
  }

  if (!problem && getCalendars().length && !getCalendars().some((calendar) => calendar.on)) {
    root.replaceChildren(h('p.empty', {}, 'No calendars chosen.'), button('Choose calendars', openCalendars));
    return;
  }

  const midnight = new Date().setHours(0, 0, 0, 0);
  const shown = shownEvents();
  const next = pickNext(shown);
  const dayOf = (event) => new Date(Math.max(event.start, midnight)).setHours(0, 0, 0, 0);
  const rest = shown.filter((event) => event !== next).sort((a, b) => dayOf(a) - dayOf(b)).slice(0, next ? SHOWN - 1 : SHOWN);
  const label = (day) => (day === midnight ? 'Today' : new Date(day).toLocaleDateString(navigator.language, { weekday: 'short' }));
  // Only the first event of each day names it.
  const rows = rest.map((event, i) => eventRow(event, i && dayOf(rest[i - 1]) === dayOf(event) ? '' : label(dayOf(event))));
  const empty = load('events') ? 'Nothing in the next week.' : 'Loading your events…';
  root.replaceChildren(...[problem && h('p.problem', {}, problem), next && nextEvent(next), rows.length ? h('ul', {}, rows) : !problem && !next && h('p.empty', {}, empty)].filter(Boolean));
  fit(root);
}
