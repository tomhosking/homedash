import { ADULT, prefs } from './store.js';
import { getLocalEvents } from './local.js';
import { distanceKm, getPlaces } from './places.js';
import { $, formatDistance, formatLocal, h, iconButton, link } from './ui.js';
import { getLocation, getWeather, isSnow, isWet, localNow } from './weather.js';

const MINUTES_EACH = 2;
const LOCAL_IDEAS = 6;
const ATTRACTIONS = 4;
const ENOUGH_IDEAS = 4;
const EVENTS = 3;
const LISTINGS = 2;

// kind    needs a nearby place of that kind; without it the idea works anywhere
// ages    youngest and oldest it suits, everyone by default
// out     outdoors, so only offered when the weather allows
// months  northern-hemisphere months, shifted by six in the south; in-season ideas are favoured
// min/max temperature range in °C, clear/snow/dark/drizzle conditions, from/until hours of the day
const IDEAS = [
  { kind: 'playground', ages: [1, 11], out: true, text: 'Go to the playground', min: 1 },
  { kind: 'park', ages: [2, 8], out: true, text: 'Put wellies on and jump in puddles', drizzle: true, min: 4 },
  { kind: 'park', ages: [3, 10], out: true, text: 'Take scooters or bikes', min: 3 },
  { kind: 'park', ages: [3, 10], out: true, text: 'Go on a bug hunt', months: [4, 5, 6, 7, 8, 9], min: 10 },
  { kind: 'park', ages: [2, 11], out: true, text: 'Collect conkers and leaves', months: [9, 10, 11] },
  { kind: 'park', ages: [3, 10], out: true, text: 'Go on a winter scavenger hunt', months: [12, 1, 2], min: -2 },
  { kind: 'park', ages: [11, ADULT], out: true, text: 'Go for a walk', min: -4 },
  { kind: 'park', out: true, text: 'Take a picnic', months: [5, 6, 7, 8, 9], min: 17 },
  { kind: 'park', ages: [11, ADULT], out: true, text: 'See the autumn leaves', months: [10, 11] },
  { kind: 'park', ages: [8, ADULT], out: true, text: 'Look for blossom', months: [4, 5] },
  { kind: 'park', ages: [11, ADULT], out: true, text: 'Wrap up for a winter walk', months: [12, 1, 2], max: 7 },
  { kind: 'peak', ages: [7, ADULT], out: true, text: 'Climb to the top', min: -4, until: 15 },
  { kind: 'peak', ages: [7, ADULT], out: true, text: (sky) => `Watch the sunset at ${formatLocal(sky.sunset)}`, clear: true, beforeSunset: 4 },
  { kind: 'beach', ages: [2, 11], out: true, text: 'Hunt for shells', min: 3 },
  { kind: 'beach', ages: [2, 11], out: true, text: 'Build sandcastles', months: [5, 6, 7, 8, 9], min: 16 },
  { kind: 'beach', ages: [11, ADULT], out: true, text: 'Walk along the shore', min: 0 },
  { kind: 'beach', ages: [11, ADULT], out: true, text: 'Spend the afternoon on the sand', months: [6, 7, 8], min: 20 },
  { kind: 'reserve', ages: [4, 11], out: true, text: 'Go on a nature walk with a spotting list', min: 3 },
  { kind: 'reserve', ages: [8, ADULT], out: true, text: 'Go birdwatching', min: 0 },
  { kind: 'garden', out: true, text: 'See what’s in flower', months: [3, 4, 5, 6, 7, 8, 9], until: 16 },
  { kind: 'garden', ages: [3, ADULT], out: true, text: 'Look for snowdrops', months: [1, 2], until: 15 },
  { kind: 'castle', ages: [3, 11], out: true, text: 'Play knights at the castle', until: 15 },
  { kind: 'castle', ages: [9, ADULT], out: true, text: 'Look around the castle', until: 15 },
  { kind: 'zoo', out: true, text: 'Visit the zoo', min: 5, until: 14 },
  { kind: 'aquarium', text: 'Visit the aquarium', until: 16 },
  { kind: 'attraction', ages: [3, ADULT], text: 'Visit a local attraction', until: 15 },
  { kind: 'softplay', ages: [1, 8], text: 'Go to soft play', until: 16 },
  { kind: 'trampoline', ages: [5, ADULT], text: 'Go trampolining', until: 18 },
  { kind: 'trampoline', ages: [2, 7], text: 'Try trampolining', until: 16 },
  { kind: 'bowling', ages: [4, 11], text: 'Go bowling, with the bumpers up', until: 17 },
  { kind: 'bowling', ages: [8, ADULT], text: 'Go bowling', from: 10, until: 21 },
  { kind: 'golf', ages: [4, ADULT], text: 'Play crazy golf', until: 17 },
  { kind: 'museum', ages: [3, 11], text: 'Explore a museum', until: 15 },
  { kind: 'museum', ages: [8, ADULT], text: 'Look around the museum', until: 16 },
  { kind: 'gallery', ages: [4, 11], text: 'Look at some art, then draw your own', until: 15 },
  { kind: 'gallery', ages: [10, ADULT], text: 'See some art', until: 16 },
  { kind: 'library', ages: [1, 7], text: 'Choose some new picture books', until: 16 },
  { kind: 'library', ages: [7, ADULT], text: 'Find something new to read', until: 16 },
  { kind: 'cinema', ages: [4, 11], text: 'See a family film', from: 9, until: 16 },
  { kind: 'cinema', ages: [10, ADULT], text: 'See a film', from: 10, until: 21 },
  { kind: 'theatre', ages: [3, 11], text: 'Check for a children’s show', from: 9, until: 14 },
  { kind: 'theatre', ages: [12, ADULT], text: 'See what’s on tonight', from: 12, until: 19 },
  { kind: 'climbing', ages: [4, 9], text: 'Try climbing, but check the minimum age', until: 16 },
  { kind: 'climbing', ages: [8, ADULT], text: 'Go climbing', until: 20 },
  { kind: 'swimming', ages: [0, 11], text: 'Go swimming', until: 17 },
  { kind: 'swimming', ages: [8, ADULT], text: 'Go for a swim', until: 19 },
  { kind: 'ice', ages: [4, ADULT], text: 'Go ice skating', months: [11, 12, 1, 2], until: 17 },

  { name: 'Go sledging', ages: [3, ADULT], out: true, text: 'There’s snow on the way', snow: true },
  { name: 'Build a snowman', ages: [2, ADULT], out: true, text: 'There’s snow on the way', snow: true },
  { name: 'Go stargazing', ages: [4, ADULT], out: true, text: 'Clear skies tonight', clear: true, dark: true, from: 16 },
  { name: 'Fly a kite', ages: [4, ADULT], out: true, text: 'There’s a good breeze', windy: true, min: 4 },
  { name: 'Play in the sprinkler', ages: [1, 10], out: true, text: 'Or fill the paddling pool', min: 21 },
  { name: 'Draw with chalk outside', ages: [2, 10], out: true, text: 'Hopscotch, roads or a treasure map', min: 9 },
  { name: 'Go for a bike ride', ages: [8, ADULT], out: true, text: 'Find a route you haven’t tried', min: 6 },
  { name: 'Have a barbecue', out: true, text: 'Warm enough to eat outside', months: [5, 6, 7, 8], min: 18 },
  { name: 'Pick blackberries', ages: [3, ADULT], out: true, text: 'Ripe in the hedgerows now', months: [8, 9], temperate: true },
  { name: 'Plant bulbs', ages: [3, ADULT], out: true, text: 'In the ground now for spring', months: [10, 11], temperate: true },
  { name: 'Sow some seeds', ages: [3, ADULT], out: true, text: 'Growing season is starting', months: [3, 4, 5], min: 8, temperate: true },

  { name: 'Build a den', ages: [3, 10], text: 'Sofa cushions, blankets and a torch' },
  { name: 'Set up a treasure hunt', ages: [3, 10], text: 'Hide clues around the house', until: 18 },
  { name: 'Make something from cardboard boxes', ages: [3, 10], text: 'A rocket, a shop or a robot', until: 18 },
  { name: 'Put on a puppet show', ages: [3, 9], text: 'Old socks make good puppets', until: 18 },
  { name: 'Have a kitchen disco', ages: [1, 10], text: 'Take turns to choose the songs', until: 18 },
  { name: 'Make playdough', ages: [2, 7], text: 'Flour, salt, water and a little oil', until: 17 },
  { name: 'Get the paints out', ages: [2, 10], text: 'Cover the table first', until: 17 },
  { name: 'Make paper planes', ages: [4, 12], text: 'See whose goes furthest' },
  { name: 'Cut out paper snowflakes', ages: [4, 12], text: 'Stick them on the windows', months: [12, 1] },
  { name: 'Make a bird feeder', ages: [3, 12], text: 'Birds need the food in winter', months: [11, 12, 1, 2], until: 17 },
  { name: 'Decorate some eggs', ages: [3, 12], text: 'Ready for Easter', months: [3, 4], until: 17, hemisphere: 'both' },
  { name: 'Carve a pumpkin', ages: [4, ADULT], text: 'Save the seeds for roasting', months: [10], until: 18, hemisphere: 'both' },
  { name: 'Bake biscuits', ages: [3, ADULT], text: 'Everyone gets to cut shapes', until: 17 },
  { name: 'Make ice lollies', ages: [2, 12], text: 'Freeze some juice for later', min: 21, until: 16 },
  { name: 'Make hot chocolate', ages: [3, ADULT], text: 'Good for warming up', months: [11, 12, 1, 2], max: 8, until: 18 },
  { name: 'Do a jigsaw', ages: [3, ADULT], text: 'Start with the edges' },
  { name: 'Read a bedtime story', ages: [0, 9], text: 'Let them choose', from: 17 },

  { name: 'Make marmalade', ages: [12, ADULT], text: 'Seville oranges are in season', months: [1, 2], temperate: true },
  { name: 'Make pancakes', ages: [2, ADULT], text: 'For a slow start', until: 11 },
  { name: 'Bake a loaf of bread', ages: [4, ADULT], text: 'Kneading takes all hands', until: 16 },
  { name: 'Cook a slow stew', ages: [14, ADULT], text: 'Cold-weather cooking', months: [11, 12, 1, 2, 3], max: 10, until: 17 },
  { name: 'Mull some wine', ages: [ADULT, ADULT], text: 'Or cider', months: [12], from: 14, hemisphere: 'both' },
  { name: 'Make soup from the squash glut', ages: [10, ADULT], text: 'Pumpkins are in season', months: [10, 11], until: 18, temperate: true },
  { name: 'Make ice cream', ages: [8, ADULT], text: 'It’s hot out', min: 23 },
  { name: 'Play a board game', ages: [4, ADULT], text: 'Let the youngest go first' },
  { name: 'Start a new book', ages: [9, ADULT], text: 'Give it fifty pages' },
  { name: 'Listen to an album', ages: [13, ADULT], text: 'Start to finish' },
  { name: 'Try a new coffee recipe', ages: [ADULT, ADULT], text: 'Then add it to the board', until: 15 },
  { name: 'Plan a summer trip', ages: [14, ADULT], text: 'Something to look forward to', months: [1, 2, 3] },
];

// Manual event listing sources for specific areas, shown when the chosen location is within range.
const AREA_LISTINGS = [
  {
    lat: 55.9533, lon: -3.1883, km: 20, ages: [0, 14],
    items: [
      { name: 'Check family & kids events', source: 'What’s On Edinburgh', text: 'daily listings', url: 'https://www.whatsoninedinburgh.co.uk/events/family-and-kids/' },
      { name: 'Browse primary-age events', source: 'Primary Times', text: 'local family listings', url: 'https://www.primarytimes.co.uk/edinburgh/listings/' },
      { name: 'See kids’ what’s on', source: 'The Buzz Kids', text: 'workshops, theatre and days out', url: 'https://www.thebuzzkids.co.uk/edinburgh/whats-on' },
      { name: 'Check family events', source: 'Edinburgh247', text: 'exhibitions and shows', url: 'https://edinburgh247.com/event-category/family-events-edinburgh/' },
      { name: 'Find free & low-cost events', source: 'City of Edinburgh Council', text: 'school holiday activities', url: 'https://www.edinburgh.gov.uk/familyactivities' },
      { name: 'Browse kids’ event finder', source: 'Kids Event Finder', text: 'local family activities', url: 'https://kidseventfinder.com/edinburgh/' },
      { name: 'Read local family guides', source: 'Families Online', text: 'seasonal what’s on', url: 'https://familiesonline.co.uk/edinburgh/' },
    ],
  },
];

const kindOf = (idea) => idea.kind ?? idea.name;

// Free to turn up at, so attractions come before them.
const OPEN_SPACES = ['park', 'peak', 'beach', 'reserve', 'garden', 'playground'];
const FAVOURITES = ['zoo', 'aquarium', 'attraction', 'museum', 'swimming', 'softplay'];

// Map data doesn't say who a place is for, so go by the name.
function suitsPlace(name, [youngest]) {
  if (youngest < 12 && /surgeon|anatom|whisk|distill|brew|\bgin\b|\bwar\b|prison|police|dungeon|regiment|dragoon|national library|reading room|library of\b|universit|napier/i.test(name)) return false;
  return youngest < 3 || !/baby|toddler/i.test(name);
}

// Sums up the rest of a day at the chosen place, from the time given.
function readSky(weather, nowIso) {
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
    sunset: today.sunset,
    temp: Math.max(...usable.map((hour) => hour.temp)),
    windy: wind >= 18 && wind <= 38,
    gale: wind > 50,
    bitter: feels < -8,
    thunder,
    drizzle: window.every((hour) => hour.rain < 1.5 && !isSnow(hour)),
    snow: window.some(isSnow),
    clear: average(usable.map((hour) => hour.cloud)) < 45,
    clearNight: evening.length > 0 && average(evening.map((hour) => hour.cloud)) < 35 && !evening.some(isWet),
    outdoors: dry.length >= Math.min(2, window.length) && wind <= 50 && feels >= -8 && !thunder,
  };
}

const minutesOf = (iso) => Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));
const average = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

// Ideas for the same kind of place split the ages between them. The youngest decides the wording, and
// older ones can come along if any idea for that place suits them.
const OLDEST = new Map();
for (const idea of IDEAS) OLDEST.set(kindOf(idea), Math.max(OLDEST.get(kindOf(idea)) ?? 0, idea.ages?.[1] ?? ADULT));

function suits(idea, sky, { month, calendarMonth, tropical, ages: [youngest, oldest] }) {
  const [from, to] = idea.ages ?? [0, ADULT];
  if (youngest < from || youngest > to || oldest > OLDEST.get(kindOf(idea))) return false;
  // Holidays fall on the same date everywhere; everything else follows the season.
  if (idea.months && !idea.months.includes(idea.hemisphere === 'both' ? calendarMonth : month)) return false;
  if (idea.temperate && tropical) return false;
  if (idea.from !== undefined && sky.hour < idea.from) return false;
  if (idea.until !== undefined && sky.hour >= idea.until) return false;
  if (idea.min !== undefined && sky.temp < idea.min) return false;
  if (idea.max !== undefined && sky.temp > idea.max) return false;
  if (idea.dark) return sky.clearNight && (youngest >= 8 || sky.hour < 19);
  if (idea.snow) return sky.snow && !sky.dark && !sky.gale && !sky.bitter;
  if (idea.drizzle) return sky.drizzle && !sky.dark && !sky.outdoors && !sky.gale && !sky.bitter && !sky.thunder;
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

const weighted = (seed, items, weight, key = ({ name, text }) => `${name}|${text}`) => items
  .map((item) => ({ item, rank: chance(`${seed}|${key(item)}`) ** (1 / weight(item)) }))
  .sort((a, b) => b.rank - a.rank)
  .map(({ item }) => item);

// Ideas for the rest of a day, one for each kind of place. The kinds keep their order all day, so that rounds can work
// through them, while the places change from round to round.
function rank({ sky, places, location: { lat }, round, ages }) {
  const date = sky.nowIso.slice(0, 10);
  const seed = `${date}|${round}`;
  const calendarMonth = Number(sky.nowIso.slice(5, 7));
  const month = lat < 0 ? ((calendarMonth + 5) % 12) + 1 : calendarMonth;
  const tropical = Math.abs(lat) < 23.5;

  const options = IDEAS.filter((idea) => suits(idea, sky, { month, calendarMonth, tropical, ages })).flatMap((idea) => {
    const text = typeof idea.text === 'function' ? idea.text(sky) : idea.text;
    if (!idea.kind) return [{ ...idea, text }];
    const nearby = places.filter((place) => place.kind === idea.kind && suitsPlace(place.name, ages));
    const [place] = weighted(`${seed}|${idea.kind}`, nearby, (item) => 1 / (1 + item.km / 3));
    return place ? [{ ...idea, text, name: place.name, km: place.km }] : [];
  });

  const inSeason = (idea) => (idea.months || idea.snow || idea.dark ? 2 : 1);
  const kinds = new Map();
  for (const idea of weighted(seed, options, inSeason)) if (!kinds.has(kindOf(idea))) kinds.set(kindOf(idea), idea);
  return weighted(date, [...kinds.values()], (idea) => (FAVOURITES.includes(idea.kind) ? 3 : inSeason(idea)), kindOf);
}

// Each round carries on through the list from where the last one stopped.
const take = (list, count, round) => Array.from({ length: Math.min(count, list.length) }, (_, i) => list[(round * count + i) % list.length]);

function pickLocal(ideas, round, count = LOCAL_IDEAS) {
  const local = ideas.filter((idea) => idea.kind);
  const spaces = local.filter((idea) => OPEN_SPACES.includes(idea.kind));
  const attractions = local.filter((idea) => !OPEN_SPACES.includes(idea.kind));
  const wanted = Math.min(count, Math.max(ATTRACTIONS, count - spaces.length));
  const first = take(attractions, wanted, round);
  const rest = take(spaces, count - first.length, round);
  // Spread the open spaces out among the attractions.
  return [first.slice(0, 2), rest.slice(0, 1), first.slice(2), rest.slice(1)].flat();
}

function areaListings(location, [youngest, oldest], date) {
  const listings = AREA_LISTINGS
    .filter(({ lat, lon, km, ages: [from, to] }) => distanceKm(location.lat, location.lon, lat, lon) <= km && youngest <= to && oldest >= from)
    .flatMap(({ items }) => items);
  return listings.length ? weighted(date, listings, () => 1) : [];
}

// Area event listings and places first. Once it's too late to go to many places today, tomorrow's join in.
// Generic ideas that aren't tied to a place are only there to make up the numbers.
function suggest({ tomorrow, ...context }) {
  const ideas = rank(context);
  const allListings = areaListings(context.location, context.ages, context.sky.nowIso.slice(0, 10));
  const listings = take(allListings, Math.min(LISTINGS, allListings.length), context.round);
  const wanted = LOCAL_IDEAS - listings.length;
  const today = pickLocal(ideas, context.round, wanted);
  const kinds = new Set(today.map((idea) => idea.kind));
  const later = today.length < ENOUGH_IDEAS && tomorrow
    ? pickLocal(rank({ ...context, sky: tomorrow }).filter((idea) => !kinds.has(idea.kind)), context.round, wanted).slice(0, wanted - today.length)
    : [];
  const places = [...today, ...later.map((idea) => ({ ...idea, tomorrow: true }))];
  const local = [listings.slice(0, 1), places.slice(0, 2), listings.slice(1), places.slice(2)].flat();
  const extraListings = local.length < ENOUGH_IDEAS
    ? allListings.filter((item) => !listings.includes(item)).slice(0, LOCAL_IDEAS - local.length)
    : [];
  const combined = [...local, ...extraListings];
  return [...combined, ...take(ideas.filter((idea) => !idea.kind), Math.max(ENOUGH_IDEAS - combined.length, 0), context.round)];
}

// Several events can share a title, such as a session run in two places, so take one of each.
function pickEvents(events, seed) {
  const titles = new Set();
  return weighted(seed, events.map((event) => ({ ...event, name: event.title, text: event.place })), (event) => 1 / (1 + (event.km ?? 0) / 3))
    .filter(({ title }) => !titles.has(title) && titles.add(title))
    .sort((a, b) => `${a.date}${a.time ?? ''}`.localeCompare(`${b.date}${b.time ?? ''}`))
    .slice(0, EVENTS);
}

function eventView(event, [youngest, oldest]) {
  const day = event.today ? 'Today' : event.tomorrow ? 'Tomorrow' : new Date(`${event.date}T12:00`).toLocaleDateString(navigator.language, { weekday: 'short' });
  const place = event.place || (event.url && new URL(event.url).host.replace(/^www\./, ''));
  const [from, to] = event.ages ?? [0, ADULT];
  const ages = (from > youngest || to < oldest) && `ages\u00a0${to === ADULT ? `${from}+` : `${from}–${to}`}`;
  const rest = [event.km !== undefined && formatDistance(event.km), ages].filter(Boolean);
  return view(event.title,
    h('b.when', {}, event.time ? `${day} ${formatLocal(event.time)}` : day), place && ', ',
    place && (event.url ? link(event.url, place) : place),
    ...rest.map((text) => `, ${text}`));
}

// What to do comes first, then where or how.
function ideaView(idea, city) {
  const map = () => `https://www.google.com/maps/search/?${new URLSearchParams({ api: 1, query: `${idea.name}, ${city}` })}`;
  if (idea.url) return view(idea.name, link(idea.url, idea.source), idea.text && `, ${idea.text}`);
  return idea.kind
    ? view(idea.text, idea.tomorrow && h('b.when', {}, 'Tomorrow'), idea.tomorrow && ', ', link(map(), idea.name), `, ${formatDistance(idea.km)}`)
    : view(idea.name, idea.text);
}

const view = (title, ...detail) => h('div.idea', {}, h('p.title', {}, title), h('p.quiet', {}, ...detail));

const minute = () => Math.floor(Date.now() / 60e3);
const keyOf = (item) => `${item.name ?? item.title}|${item.place ?? item.text}`;

// Two suggestions show at a time: a local event if there is one, with an idea below it, or else two ideas. Each round
// goes through a fresh set of ideas, while events come round again.
let round = 0;
let index = 0;
let current = null;
let changedAt = 0;

function getPages({ sky, weather, location, ages }) {
  const seed = `${sky.nowIso.slice(0, 10)}|${round}`;
  const events = pickEvents(getLocalEvents({ nowIso: sky.nowIso, hours: weather.hours, ages }), seed);
  const nextDay = weather.days.find((day) => day.date > sky.nowIso.slice(0, 10))?.date;
  const tomorrow = nextDay && readSky(weather, `${nextDay}T10:00`);
  const ideas = suggest({ sky, tomorrow, places: getPlaces(), location, round, ages });
  if (events.length && ideas.length) return ideas.map((idea, i) => [events[i % events.length], idea]);
  const items = events.length ? events : ideas;
  const pages = [];
  for (let i = 0; i < items.length; i += 2) pages.push(items.slice(i, i + 2));
  // An odd one out at the end is dropped, unless it is all there is.
  return pages.filter((page, i) => i === 0 || page.length === 2);
}

export function renderActivities({ skip = false } = {}) {
  const root = $('activities');
  const location = getLocation();
  const weather = getWeather();
  const sky = weather && readSky(weather, localNow(weather.timezone));
  $('activities-actions').replaceChildren(...(sky ? [iconButton('shuffle', 'Show more ideas', () => renderActivities({ skip: true }))] : []));
  if (!location || !sky) {
    root.replaceChildren(h('p.empty', {}, location ? 'Waiting for today’s forecast…' : 'Ideas for today, picked for the season, the weather and what’s nearby.'));
    return;
  }
  const { ages } = prefs();
  const context = { sky, weather, location, ages };
  // The last item on a page isn't on any other, so it identifies the page.
  const isCurrent = (page) => page.length > 0 && keyOf(page.at(-1)) === current;
  let pages = getPages(context);
  // The list changes with the weather and the time, so find the current page again rather than trust its position.
  const at = pages.findIndex(isCurrent);
  if (at >= 0) index = at;
  if (at >= 0 && (skip || minute() - changedAt >= MINUTES_EACH)) index += 1;
  if (index >= pages.length) {
    round += 1;
    pages = getPages(context);
    index = pages.length > 1 && isCurrent(pages[0]) ? 1 : 0;
  }
  const page = pages[index] ?? [];
  if (skip || !isCurrent(page)) changedAt = minute();
  current = page.length ? keyOf(page.at(-1)) : null;
  root.replaceChildren(...page.map((item) => (item.date ? eventView(item, ages) : ideaView(item, location.name))));
}
