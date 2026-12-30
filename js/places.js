import { load, save } from './store.js';
import { getLocation, locationKey } from './weather.js';

const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const MAX_AGE = 30 * 86400e3;
const RETRY_AFTER = 30 * 60e3;
const RADII = [12000, 40000];
const ENOUGH = 12;
const PER_KIND = 40;

// A Wikidata entry is a good sign that a park or museum is worth a trip, so most kinds need one. Zoos, aquariums and theme
// parks are worth going further for.
const query = (lat, lon, radius) => `[out:json][timeout:25];
(
nwr[leisure~"^(park|nature_reserve|garden)$"][name][wikidata](around:${radius},${lat},${lon});
nwr[natural=peak][name][wikidata](around:${radius},${lat},${lon});
nwr[natural=beach][name](around:${radius},${lat},${lon});
nwr[tourism~"^(museum|gallery)$"][name][wikidata](around:${radius},${lat},${lon});
nwr[tourism~"^(zoo|aquarium|theme_park)$"][name](around:${radius * 2},${lat},${lon});
nwr[tourism=attraction][name][website](around:${radius},${lat},${lon});
nwr[historic=castle][tourism~"^(attraction|museum)$"][name](around:${radius},${lat},${lon});
nwr[amenity=cinema][name](around:${radius},${lat},${lon});
nwr[amenity=theatre][name][wikidata](around:${radius},${lat},${lon});
nwr[amenity=library][name](around:${radius},${lat},${lon});
nwr[leisure~"^(playground|indoor_play|trampoline_park|bowling_alley|miniature_golf|water_park)$"][name](around:${radius},${lat},${lon});
nwr[leisure~"^(sports_centre|fitness_centre|ice_rink)$"][name][sport~"climbing|swimming|ice_skating"](around:${radius},${lat},${lon});
);
out center tags 1500;`;

// The map calls all sorts of things attractions, from statues to walking tours, so leave out what isn't a place to spend time.
const isAttraction = ({ name, historic, building, attraction, zoo }) => !attraction && !zoo
  && !['monument', 'memorial', 'cannon', 'city_gate', 'ruins'].includes(historic)
  && !['church', 'cathedral', 'university'].includes(building)
  && !/\b(markets?|tours?|walks?|gin|whisky|whiskey|spirits?|distillery|brewery|tavern|pub|parliament|church|kirk|cathedral|abbey|gun|showground)\b/i.test(name);

function kindOf(tags) {
  const sports = tags.sport?.split(';') ?? [];
  if (tags.historic === 'castle') return 'castle';
  if (tags.leisure === 'nature_reserve') return 'reserve';
  if (tags.leisure === 'playground') return /nursery|school|football|mcdonald/i.test(tags.name) ? null : 'playground';
  if (tags.leisure === 'indoor_play') return 'softplay';
  if (tags.leisure === 'trampoline_park') return 'trampoline';
  if (tags.leisure === 'bowling_alley') return 'bowling';
  if (tags.leisure === 'miniature_golf') return 'golf';
  if (tags.leisure === 'water_park') return /ski|surf|wake/i.test(tags.sport) ? null : 'swimming';
  if (['park', 'garden'].includes(tags.leisure)) return tags.leisure;
  if (['peak', 'beach'].includes(tags.natural)) return tags.natural;
  if (tags.tourism === 'zoo' && /falcon|birds? of prey/i.test(tags.name)) return 'attraction';
  if (['museum', 'gallery', 'zoo', 'aquarium'].includes(tags.tourism)) return tags.tourism;
  if (tags.tourism === 'theme_park') return 'attraction';
  if (tags.tourism === 'attraction') return isAttraction(tags) ? 'attraction' : null;
  if (tags.amenity === 'theatre') return /lecture|assembly hall|symposium/i.test(tags.name) ? null : 'theatre';
  if (tags.amenity === 'cinema') return 'cinema';
  if (tags.amenity === 'library') return /universit|college|school|law|advocate|herbarium/i.test(`${tags.name} ${tags.operator}`) ? null : 'library';
  if (sports.includes('ice_skating')) return 'ice';
  if (sports.includes('climbing')) return 'climbing';
  if (sports.includes('swimming')) return /\bclub\b/i.test(tags.name) ? null : 'swimming';
  return null;
}

export function distanceKm(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2
    + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

async function fetchPlaces({ lat, lon }, radius) {
  let failure;
  for (const server of SERVERS) {
    try {
      const response = await fetch(server, { method: 'POST', body: new URLSearchParams({ data: query(lat, lon, radius) }) });
      if (!response.ok) throw new Error(`Places lookup failed (${response.status})`);
      const { elements } = await response.json();
      return tidy(elements, lat, lon);
    } catch (error) {
      failure = error;
    }
  }
  throw failure;
}

function tidy(elements, lat, lon) {
  const places = elements
    .filter(({ tags }) => !['private', 'no', 'members'].includes(tags.access) && !['island', 'islet'].includes(tags.place))
    .map((element) => ({
      kind: kindOf(element.tags),
      name: element.tags.name,
      km: distanceKm(lat, lon, element.lat ?? element.center.lat, element.lon ?? element.center.lon),
    }))
    .filter((place) => place.kind)
    .sort((a, b) => a.km - b.km);
  const seen = new Set();
  const perKind = {};
  return places.filter(({ kind, name }) => {
    if (seen.has(name)) return false;
    seen.add(name);
    perKind[kind] = (perKind[kind] ?? 0) + 1;
    return perKind[kind] <= PER_KIND;
  });
}

export const getPlaces = () => load('places')?.items ?? [];

// Runs a lookup unless it is already running or failed a short while ago. Lookups say whether they saved anything new.
const attempts = new Map();

export async function attempt(key, lookup) {
  if (Date.now() - (attempts.get(key) ?? 0) < RETRY_AFTER) return false;
  attempts.set(key, Date.now());
  const changed = await lookup();
  attempts.delete(key);
  return changed;
}

// The version changes when new kinds of place are added, so saved lists are fetched again.
const cacheKey = () => `${locationKey()},v3`;

export async function refreshPlaces() {
  const location = getLocation();
  if (!location) return false;
  const key = cacheKey();
  const cached = load('places');
  if (cached?.key === key && Date.now() - cached.fetchedAt < MAX_AGE) return false;
  return attempt(`places|${key}`, async () => {
    let items = [];
    for (const radius of RADII) {
      items = await fetchPlaces(location, radius);
      if (items.length >= ENOUGH) break;
    }
    if (cacheKey() !== key) return false;
    save('places', { key, fetchedAt: Date.now(), items });
    return true;
  });
}
