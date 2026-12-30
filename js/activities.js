import { load, save } from './store.js';
import { getPlaces } from './places.js';
import { $, fit, formatDistance, formatLocal, h, iconButton } from './ui.js';
import { getLocation, getWeather, localNow } from './weather.js';

const SHOWN = 5;

// kind    needs a nearby place of that kind; without it the idea works anywhere
// out     outdoors, so only offered when the weather allows
// months  northern-hemisphere months, shifted by six in the south; in-season ideas are favoured
// min/max temperature range in °C, clear/snow/dark conditions, from/until hours of the day
const IDEAS = [
  { kind: 'peak', out: true, text: 'Climb to the top', min: -4, until: 15 },
  { kind: 'peak', out: true, text: (sky) => `Watch the sunset at ${formatLocal(sky.sunset)}`, clear: true, beforeSunset: 4 },
  { kind: 'park', out: true, text: 'Go for a walk', min: -4 },
  { kind: 'park', out: true, text: 'Take a picnic', months: [5, 6, 7, 8, 9], min: 17 },
  { kind: 'park', out: true, text: 'See the autumn leaves', months: [10, 11] },
  { kind: 'park', out: true, text: 'Look for blossom', months: [4, 5] },
  { kind: 'park', out: true, text: 'Wrap up for a winter walk', months: [12, 1, 2], max: 7 },
  { kind: 'beach', out: true, text: 'Walk along the shore', min: 0 },
  { kind: 'beach', out: true, text: 'Spend the afternoon on the sand', months: [6, 7, 8], min: 20 },
  { kind: 'reserve', out: true, text: 'Go birdwatching', min: 0 },
  { kind: 'garden', out: true, text: 'See what’s in flower', months: [3, 4, 5, 6, 7, 8, 9], until: 16 },
  { kind: 'garden', out: true, text: 'Look for snowdrops', months: [1, 2], until: 15 },
  { kind: 'castle', out: true, text: 'Look around the castle', until: 15 },
  { kind: 'zoo', out: true, text: 'See the animals', min: 5, until: 14 },
  { kind: 'museum', text: 'Look around the museum', until: 16 },
  { kind: 'gallery', text: 'See some art', until: 16 },
  { kind: 'aquarium', text: 'See the fish', until: 16 },
  { kind: 'library', text: 'Find something new to read', until: 16 },
  { kind: 'cinema', text: 'See a film', from: 10, until: 21 },
  { kind: 'theatre', text: 'See what’s on tonight', from: 12, until: 19 },
  { kind: 'climbing', text: 'Go climbing', until: 20 },
  { kind: 'swimming', text: 'Go for a swim', until: 19 },
  { kind: 'ice', text: 'Go ice skating', months: [11, 12, 1, 2], until: 19 },

  { name: 'Go sledging', out: true, text: 'There’s snow on the way', snow: true },
  { name: 'Build a snowman', out: true, text: 'There’s snow on the way', snow: true },
  { name: 'Go stargazing', out: true, text: 'Clear skies tonight', clear: true, dark: true, from: 16 },
  { name: 'Fly a kite', out: true, text: 'There’s a good breeze', windy: true, min: 4 },
  { name: 'Go for a bike ride', out: true, text: 'Find a route you haven’t tried', min: 6 },
  { name: 'Have a barbecue', out: true, text: 'Warm enough to eat outside', months: [5, 6, 7, 8], min: 18 },
  { name: 'Pick blackberries', out: true, text: 'Ripe in the hedgerows now', months: [8, 9], temperate: true },
  { name: 'Plant bulbs', out: true, text: 'In the ground now for spring', months: [10, 11], temperate: true },
  { name: 'Sow some seeds', out: true, text: 'Growing season is starting', months: [3, 4, 5], min: 8, temperate: true },

  { name: 'Make marmalade', text: 'Seville oranges are in season', months: [1, 2], temperate: true },
  { name: 'Make pancakes', text: 'For a slow start', until: 11 },
  { name: 'Bake a loaf of bread', text: 'Good use of an afternoon in', until: 16 },
  { name: 'Cook a slow stew', text: 'Cold-weather cooking', months: [11, 12, 1, 2, 3], max: 10, until: 17 },
  { name: 'Mull some wine', text: 'Or cider, or apple juice', months: [12], from: 14, temperate: true },
  { name: 'Make soup from the squash glut', text: 'Pumpkins are in season', months: [10, 11], until: 18, temperate: true },
  { name: 'Make ice cream', text: 'It’s hot out', min: 23 },
  { name: 'Play a board game', text: 'Phones away' },
  { name: 'Start a new book', text: 'Give it fifty pages' },
  { name: 'Listen to an album', text: 'Start to finish' },
  { name: 'Try a new coffee recipe', text: 'Then add it to the board', until: 15 },
  { name: 'Plan a summer trip', text: 'Something to look forward to', months: [1, 2, 3] },
];

const isWet = (hour) => hour.chance >= 50 || hour.rain >= 0.3 || hour.code >= 51;
const isSnow = (hour) => [71, 73, 75, 77, 85, 86].includes(hour.code);

// Sums up the rest of today at the chosen place.
export function readSky(weather, nowIso) {
  const today = weather.days.find((day) => day.date === nowIso.slice(0, 10));
  const rest = weather.hours.filter((hour) => hour.time.slice(0, 13) >= nowIso.slice(0, 13) && hour.time.startsWith(today?.date));
  if (!today || !rest.length) return null;
  const daylight = rest.filter((hour) => hour.time >= `${today.date}T08:00` && hour.time.slice(0, 13) >= today.sunrise.slice(0, 13) && hour.time < today.sunset);
  // The last hour before sunset is too short to start anything outside.
  const dark = !daylight.length || minutesOf(today.sunset) - minutesOf(nowIso) < 60;
  const evening = rest.filter((hour) => hour.time >= today.sunset);
  const window = dark ? rest : daylight;

  let dry = [];
  let run = [];
  for (const hour of window) {
    run = isWet(hour) ? [] : [...run, hour];
    if (run.length > dry.length) dry = run;
  }
  const usable = dry.length ? dry : window;
  const feels = Math.max(...usable.map((hour) => hour.feels));
  const wind = Math.min(...usable.map((hour) => hour.wind));
  const thunder = window.some((hour) => hour.code >= 95);
  return {
    hour: Number(nowIso.slice(11, 13)),
    nowIso,
    dark,
    window,
    dry,
    sunset: today.sunset,
    temp: Math.max(...usable.map((hour) => hour.temp)),
    windy: wind >= 18 && wind <= 38,
    gale: wind > 50,
    bitter: feels < -8,
    thunder,
    snow: window.some(isSnow),
    clear: average(usable.map((hour) => hour.cloud)) < 45,
    clearNight: evening.length > 0 && average(evening.map((hour) => hour.cloud)) < 35 && !evening.some(isWet),
    outdoors: dry.length >= Math.min(2, window.length) && wind <= 50 && feels >= -8 && !thunder,
  };
}

const minutesOf = (iso) => Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));
const average = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

function summary(sky) {
  if (sky.dark) {
    if (sky.clearNight) return 'Clear tonight.';
    return sky.nowIso < sky.sunset ? `Dark by ${formatLocal(sky.sunset)}, so indoor ideas.` : 'It’s dark out, so indoor ideas.';
  }
  if (sky.thunder) return 'Thunderstorms about, so stay inside.';
  if (sky.gale) return 'Very windy, so better indoors.';
  if (sky.bitter) return 'Bitterly cold, so better indoors.';
  if (!sky.outdoors) return sky.snow ? 'Snow for most of the day.' : 'Wet for the rest of the day, so better indoors.';
  if (sky.dry.length === sky.window.length) return 'Dry until dark, so get outside.';
  const [first, last] = [sky.dry[0], sky.dry.at(-1)];
  const end = `${last.time.slice(0, 11)}${String(Number(last.time.slice(11, 13)) + 1).padStart(2, '0')}:00`;
  if (first === sky.window[0]) return `Dry until ${formatLocal(end)}, so go out soon.`;
  if (last === sky.window.at(-1)) return `Dry from ${formatLocal(first.time)}.`;
  return `Best outside between ${formatLocal(first.time)} and ${formatLocal(end)}.`;
}

function suits(idea, sky, month, tropical) {
  if (idea.months && !idea.months.includes(month)) return false;
  if (idea.temperate && tropical) return false;
  if (idea.from !== undefined && sky.hour < idea.from) return false;
  if (idea.until !== undefined && sky.hour >= idea.until) return false;
  if (idea.min !== undefined && sky.temp < idea.min) return false;
  if (idea.max !== undefined && sky.temp > idea.max) return false;
  if (idea.dark) return sky.clearNight;
  if (idea.snow) return sky.snow && !sky.dark && !sky.gale && !sky.bitter;
  if (idea.out && (sky.dark || !sky.outdoors)) return false;
  if (idea.clear && !sky.clear) return false;
  if (idea.windy && !sky.windy) return false;
  if (idea.beforeSunset && Number(sky.sunset.slice(11, 13)) - sky.hour > idea.beforeSunset) return false;
  return true;
}

// A stable number in (0, 1) for a string, so the picks hold still all day and change tomorrow.
function chance(text) {
  let hash = 2166136261;
  for (const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
  hash = Math.imul(hash ^ (hash >>> 13), 3266489909);
  return (((hash ^ (hash >>> 16)) >>> 0) + 1) / 4294967298;
}

const weighted = (seed, items, weight) => items
  .map((item) => ({ item, rank: chance(`${seed}|${item.name}|${item.text}`) ** (1 / weight(item)) }))
  .sort((a, b) => b.rank - a.rank)
  .map(({ item }) => item);

export function suggest({ sky, places, lat, seed }) {
  const calendarMonth = Number(sky.nowIso.slice(5, 7));
  const month = lat < 0 ? ((calendarMonth + 5) % 12) + 1 : calendarMonth;
  const tropical = Math.abs(lat) < 23.5;

  const options = IDEAS.filter((idea) => suits(idea, sky, month, tropical)).flatMap((idea) => {
    const text = typeof idea.text === 'function' ? idea.text(sky) : idea.text;
    if (!idea.kind) return [{ ...idea, text }];
    const nearby = places.filter((place) => place.kind === idea.kind);
    const [place] = weighted(`${seed}|${idea.kind}`, nearby, (item) => 1 / (1 + item.km / 3));
    return place ? [{ ...idea, text, name: place.name, km: place.km }] : [];
  });

  const ranked = weighted(seed, options, (idea) => (idea.kind ? 2 : 1) * (idea.months || idea.snow || idea.dark ? 2 : 1));
  const kinds = new Set();
  const distinct = ranked.filter((idea) => {
    const kind = idea.kind ?? idea.name;
    return !kinds.has(kind) && kinds.add(kind);
  });
  const outdoor = distinct.filter((idea) => idea.out);
  const indoor = distinct.filter((idea) => !idea.out);
  const wanted = Math.min(outdoor.length, Math.max(3, SHOWN - indoor.length));
  return [...outdoor.slice(0, wanted), ...indoor.slice(0, SHOWN - wanted)];
}

function row(idea, city) {
  const details = [idea.text, idea.km !== undefined && formatDistance(idea.km)].filter(Boolean).join(', ');
  const name = idea.kind
    ? h('a', { href: `https://www.google.com/maps/search/?${new URLSearchParams({ api: 1, query: `${idea.name}, ${city}` })}`, target: '_blank', rel: 'noopener' }, idea.name)
    : idea.name;
  return h('li', { 'data-row': 'idea' }, h('span.what', {}, name, h('small', {}, details)), h('span.quiet', {}, idea.out ? 'Outdoors' : 'Indoors'));
}

export function renderActivities() {
  const root = $('activities');
  const location = getLocation();
  const weather = getWeather();
  const nowIso = weather && localNow(weather.timezone);
  const sky = weather && readSky(weather, nowIso);
  $('activities-actions').replaceChildren(...(sky ? [iconButton('shuffle', 'Show different ideas', shuffle)] : []));
  if (!location || !sky) {
    root.replaceChildren(h('p.empty', {}, location ? 'Waiting for today’s forecast…' : 'Ideas for today, picked for the season, the weather and what’s nearby.'));
    return;
  }
  const today = nowIso.slice(0, 10);
  const shuffled = load('shuffle');
  const seed = `${today}|${shuffled?.date === today ? shuffled.count : 0}`;
  const ideas = suggest({ sky, places: getPlaces(), lat: location.lat, seed });
  root.replaceChildren(h('p.quiet', {}, summary(sky)), h('ul', {}, ideas.map((idea) => row(idea, location.name))));
  fit(root);
}

function shuffle() {
  const date = localNow(getWeather().timezone).slice(0, 10);
  const previous = load('shuffle');
  save('shuffle', { date, count: (previous?.date === date ? previous.count : 0) + 1 });
  renderActivities();
}
