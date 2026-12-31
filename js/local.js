import { attempt, distanceKm } from './places.js';
import { ADULT, load, save } from './store.js';
import { getLocation, getWeather, isWet, localNow, locationKey } from './weather.js';

const DAYS_AHEAD = 7;
const HOUR = 3600e3;
const PARKRUN = 'https://images.parkrun.com/events.json';
const PARKRUN_JUNIOR = 2;
const PARKRUN_KM = 10;
// Junior parkruns start at 09:30 on Sundays in the UK and Ireland. Other countries set their own times.
const PARKRUN_SITES = { 97: 'www.parkrun.org.uk', 42: 'www.parkrun.ie' };
const AREA_FEEDS = [
  { key: 'edinburgh', lat: 55.9533, lon: -3.1883, km: 20, url: './data/edinburgh-events.json' },
];

const CHILDREN = /\b(famil(y|ies)|child(ren)?|kids?|toddlers?|bab(y|ies)|juniors?|storytime|story time|bookbug|rhyme ?time|puppets?|half[- ]term|easter egg|santa)\b/i;
const NOT_CHILDREN = /\b(adults? only|for adults|over[- ]18s?|18\+|dementia|wedding|webinar|online)\b/i;
const OFF = /\b(cancelled|canceled|postponed|sold out|fully booked)\b/i;

const addDays = (date, days) => new Date(Date.parse(`${date}T12:00Z`) + days * 86400e3).toISOString().slice(0, 10);
const weekday = (date) => new Date(`${date}T12:00Z`).getUTCDay();

// Venues: [{ host, fetchedAt, events }]
export const getVenues = () => load('venues', []);
export const removeVenue = (host) => save('venues', getVenues().filter((venue) => venue.host !== host));

const plain = (html) => new DOMParser().parseFromString(html ?? '', 'text/html').body.textContent.replace(/\s+/g, ' ').trim();

function readAges(text) {
  const range = text.match(/\bage[sd]?:?\s*\(?(\d{1,2})\s*(?:-|–|—|to)\s*(\d{1,2})\b/i) ?? text.match(/\b(\d{1,2})\s*(?:-|–|—|to)\s*(\d{1,2})[\s-]*(?:years?|yrs?)\b/i);
  if (range) return [Number(range[1]), Math.min(Number(range[2]), ADULT)];
  const from = text.match(/\bage[sd]?:?\s*(\d{1,2})\s*(?:\+|and (?:over|up|above))/i) ?? text.match(/(?<![£$€\d.])\b(\d{1,2})(?:\+|\s*(?:years|yrs) and (?:over|up|above))/i);
  if (from) return [Math.min(Number(from[1]), ADULT), ADULT];
  const under = text.match(/\bunder[- ]?(\d)s?\b/i);
  return under ? [0, Number(under[1]) - 1] : null;
}

function readEvent(item) {
  const title = plain(item.title);
  const text = plain(item.description);
  const heading = [title, ...(item.categories ?? []).map((category) => plain(category.name))].join('. ');
  const venue = Array.isArray(item.venue) ? null : item.venue;
  return {
    title: title.replace(/\s*\([^)]*\b(ages?|years?|yrs?)\b[^)]*\)/i, ''),
    start: item.start_date.slice(0, 16).replace(' ', 'T'),
    end: item.end_date.slice(0, 16).replace(' ', 'T'),
    allDay: Boolean(item.all_day),
    place: plain(venue?.venue),
    url: /^https?:/.test(item.url) ? item.url : null,
    ages: readAges(title) ?? readAges(text),
    children: CHILDREN.test(`${heading}. ${text}`),
    grownUp: NOT_CHILDREN.test(heading),
    off: OFF.test(title),
  };
}

// The Events Calendar, a common WordPress plugin, publishes a site's events at this address.
async function fetchVenue(host) {
  const today = localNow(getWeather()?.timezone).slice(0, 10);
  const params = new URLSearchParams({ per_page: 50, start_date: today, end_date: `${addDays(today, DAYS_AHEAD)} 23:59:59` });
  const response = await fetch(`https://${host}/wp-json/tribe/events/v1/events?${params}`);
  // It answers 404 when nothing is on, but still as itself.
  const data = await response.json();
  if (!Array.isArray(data.events) && !(response.status === 404 && /event/.test(data.code))) throw new Error(`No events calendar at ${host}`);
  return { host, fetchedAt: Date.now(), events: (data.events ?? []).map(readEvent) };
}

async function fetchJsonFeed(url, host) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Events feed failed (${response.status})`);
  const data = await response.json();
  if (!Array.isArray(data.events)) throw new Error(`No events feed at ${url}`);
  return { host, url, fetchedAt: Date.now(), events: data.events };
}

export async function addVenue(address) {
  const parsed = new URL(/^https?:\/\//i.test(address) ? address : `https://${address}`);
  const { host } = parsed;
  const other = host.startsWith('www.') ? host.slice(4) : `www.${host}`;
  const hasPath = parsed.pathname.length > 1;
  const venue = await (hasPath
    ? fetchJsonFeed(parsed.href, host).catch(() => fetchVenue(host)).catch(() => fetchVenue(other))
    : fetchVenue(host).catch(() => fetchVenue(other)));
  save('venues', [...getVenues().filter((known) => ![host, other].includes(known.host)), venue]);
}

// The whole list is downloaded and searched here, so parkrun never learns the location.
async function fetchParkruns(location) {
  const response = await fetch(PARKRUN);
  if (!response.ok) throw new Error(`parkrun list failed (${response.status})`);
  const { events } = await response.json();
  return events.features
    .filter(({ properties }) => properties.seriesid === PARKRUN_JUNIOR && PARKRUN_SITES[properties.countrycode])
    .map(({ properties, geometry: { coordinates: [lon, lat] } }) => ({
      place: properties.EventLongName.replace(/ junior parkrun.*/i, ''),
      url: `https://${PARKRUN_SITES[properties.countrycode]}/${encodeURIComponent(properties.eventname)}/`,
      km: distanceKm(location.lat, location.lon, lat, lon),
    }))
    .filter(({ km }) => km <= PARKRUN_KM);
}

function areaFeedsFor(location) {
  return location ? AREA_FEEDS.filter(({ lat, lon, km }) => distanceKm(location.lat, location.lon, lat, lon) <= km) : [];
}

function areaEvents(location) {
  return areaFeedsFor(location).flatMap(({ key }) => load(`feed:${key}`, { events: [] }).events);
}

async function fetchAreaFeed(feed) {
  const response = await fetch(feed.url);
  if (!response.ok) throw new Error(`Area events failed (${response.status})`);
  const data = await response.json();
  if (!Array.isArray(data.events)) throw new Error(`Bad area events at ${feed.url}`);
  return { fetchedAt: Date.now(), events: data.events };
}

export async function refreshLocal() {
  const location = getLocation();
  if (!location) return false;
  const key = locationKey();
  const cached = load('parkruns');
  const tasks = getVenues().filter((venue) => Date.now() - venue.fetchedAt > 12 * HOUR).map(({ host, url }) => attempt(host, async () => {
    const venue = url ? await fetchJsonFeed(url, host) : await fetchVenue(host);
    save('venues', getVenues().map((known) => (known.host === host ? venue : known)));
    return true;
  }));
  for (const feed of areaFeedsFor(location)) {
    const stored = load(`feed:${feed.key}`);
    if (!stored || Date.now() - stored.fetchedAt > 12 * HOUR) {
      tasks.push(attempt(`feed|${feed.key}`, async () => {
        save(`feed:${feed.key}`, await fetchAreaFeed(feed));
        return true;
      }));
    }
  }
  if (cached?.key !== key || Date.now() - cached.fetchedAt > 7 * 24 * HOUR) {
    tasks.push(attempt(`parkrun|${key}`, async () => {
      const items = await fetchParkruns(location);
      if (locationKey() !== key) return false;
      save('parkruns', { key, fetchedAt: Date.now(), items });
      return true;
    }));
  }
  const results = await Promise.allSettled(tasks);
  results.filter((result) => result.status === 'rejected').forEach((result) => console.warn(result.reason));
  return results.some((result) => result.value);
}

function parkruns(today) {
  const cached = load('parkruns');
  if (!cached || cached.key !== locationKey()) return [];
  const sunday = addDays(today, (7 - weekday(today)) % 7);
  return [sunday, addDays(sunday, 7)].flatMap((date) => cached.items.map((item) => (
    { ...item, title: 'Junior parkrun', start: `${date}T09:30`, end: `${date}T10:15`, ages: [4, 14], children: true, out: true })));
}

function suitsAges({ ages, children, grownUp }, [youngest, oldest]) {
  if (youngest < 12 && grownUp) return false;
  if (ages) return ages[0] <= oldest && ages[1] >= youngest;
  return youngest < 12 ? children : true;
}

// The forecast only reaches tomorrow, so anything later is given the benefit of the doubt.
function goodWeather(event, hours) {
  const hour = event.out && hours.find(({ time }) => time.slice(0, 13) === event.start.slice(0, 13));
  return !hour || !(isWet(hour) || hour.wind > 50 || hour.feels < -8);
}

// What's still to come over the next week.
export function getLocalEvents({ nowIso, hours, ages }) {
  const today = nowIso.slice(0, 10);
  const tomorrow = addDays(today, 1);
  const evening = nowIso.slice(11) >= '15:00';
  const last = addDays(today, DAYS_AHEAD - 1);
  const seen = new Set();
  return [...getVenues().flatMap((venue) => venue.events), ...areaEvents(getLocation()), ...parkruns(today)]
    .filter((event) => !event.off && suitsAges(event, ages) && goodWeather(event, hours))
    .map((event) => {
      const started = event.start.slice(0, 10) < today;
      const date = started ? (evening && event.end.slice(0, 10) >= tomorrow ? tomorrow : today) : event.start.slice(0, 10);
      return { ...event, date, time: started || event.allDay ? null : event.start };
    })
    .filter(({ date, time, end }) => date <= last && (time ? time > nowIso : end > nowIso && (date > today || !evening)))
    .filter((event) => {
      const key = `${event.title}|${event.start}|${event.place}`.toLowerCase();
      return !seen.has(key) && seen.add(key);
    })
    .map((event) => ({ ...event, today: event.date === today, tomorrow: event.date === tomorrow }));
}
