import { load, remove, save } from './store.js';
import { $, button, formatLocal, formatTemp, h, icon } from './ui.js';

const CODES = {
  0: ['Clear', 'sun', 'moon'],
  1: ['Mostly clear', 'sun', 'moon'],
  2: ['Partly cloudy', 'partSun', 'partMoon'],
  3: ['Overcast', 'cloud'],
  45: ['Fog', 'fog'],
  48: ['Freezing fog', 'fog'],
  51: ['Light drizzle', 'rain'],
  53: ['Drizzle', 'rain'],
  55: ['Heavy drizzle', 'rain'],
  56: ['Freezing drizzle', 'rain'],
  57: ['Freezing drizzle', 'rain'],
  61: ['Light rain', 'rain'],
  63: ['Rain', 'rain'],
  65: ['Heavy rain', 'rain'],
  66: ['Freezing rain', 'rain'],
  67: ['Freezing rain', 'rain'],
  71: ['Light snow', 'snow'],
  73: ['Snow', 'snow'],
  75: ['Heavy snow', 'snow'],
  77: ['Snow grains', 'snow'],
  80: ['Light showers', 'rain'],
  81: ['Showers', 'rain'],
  82: ['Heavy showers', 'rain'],
  85: ['Snow showers', 'snow'],
  86: ['Heavy snow showers', 'snow'],
  95: ['Thunderstorm', 'storm'],
  96: ['Thunder and hail', 'storm'],
  99: ['Thunder and hail', 'storm'],
};

function describe(code, day = true) {
  const [text, dayIcon, nightIcon] = CODES[code] ?? CODES[3];
  return { text, icon: day ? dayIcon : nightIcon ?? dayIcon };
}

export const isWet = (hour) => hour.chance >= 50 || hour.rain >= 0.3 || hour.code >= 51;
export const isSnow = (hour) => [71, 73, 75, 77, 85, 86].includes(hour.code);

export const getLocation = () => load('location');

export function setLocation(location) {
  save('location', location);
  remove('weather', 'places');
}

export async function searchLocations(name) {
  const params = new URLSearchParams({ name, count: 5, language: navigator.language.slice(0, 2) });
  const response = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${params}`);
  if (!response.ok) throw new Error(`Location search failed (${response.status})`);
  const { results = [] } = await response.json();
  return results.map((place) => ({
    name: place.name,
    detail: [place.admin1, place.country].filter((part) => part && part !== place.name).join(', '),
    lat: place.latitude,
    lon: place.longitude,
  }));
}

export async function detectLocation() {
  const { coords } = await new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 15000, maximumAge: 600000 });
  });
  // About 1 km: precise enough for a forecast, without sending a home address anywhere.
  const lat = Number(coords.latitude.toFixed(2));
  const lon = Number(coords.longitude.toFixed(2));
  let name = 'Here';
  try {
    const params = new URLSearchParams({ latitude: lat, longitude: lon, localityLanguage: navigator.language.slice(0, 2) });
    const place = await (await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?${params}`)).json();
    name = place.city || place.locality || name;
  } catch { /* the name is only a label */ }
  return { name, lat, lon };
}

export const getWeather = () => load('weather');

export async function refreshWeather() {
  const location = getLocation();
  if (!location) return;
  const params = new URLSearchParams({
    latitude: location.lat,
    longitude: location.lon,
    current: 'temperature_2m,weather_code,is_day',
    hourly: 'temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,wind_speed_10m,cloud_cover,is_day',
    daily: 'temperature_2m_max,temperature_2m_min,sunrise,sunset',
    timezone: 'auto',
    forecast_days: 2,
  });
  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
  if (!response.ok) throw new Error(`Forecast failed (${response.status})`);
  const data = await response.json();
  // The location may have been changed while this was loading.
  const current = getLocation();
  if (current?.lat !== location.lat || current?.lon !== location.lon) return;
  const hours = data.hourly.time.map((time, i) => ({
    time,
    temp: data.hourly.temperature_2m[i],
    feels: data.hourly.apparent_temperature[i],
    chance: data.hourly.precipitation_probability[i] ?? 0,
    rain: data.hourly.precipitation[i] ?? 0,
    code: data.hourly.weather_code[i],
    wind: data.hourly.wind_speed_10m[i],
    cloud: data.hourly.cloud_cover[i],
    day: Boolean(data.hourly.is_day[i]),
  }));
  const days = data.daily.time.map((date, i) => ({
    date,
    max: data.daily.temperature_2m_max[i],
    min: data.daily.temperature_2m_min[i],
    sunrise: data.daily.sunrise[i],
    sunset: data.daily.sunset[i],
  }));
  save('weather', {
    fetchedAt: Date.now(),
    timezone: data.timezone,
    now: {
      temp: data.current.temperature_2m,
      code: data.current.weather_code,
      day: Boolean(data.current.is_day),
    },
    hours,
    days,
  });
}

// The time at the chosen place, in the same format as the forecast, so the two compare as strings.
export function localNow(timezone) {
  return new Date().toLocaleString('sv-SE', { timeZone: timezone }).replace(' ', 'T').slice(0, 16);
}

// Waking hours, the part of the day worth showing.
const isDaytime = (hour) => hour.time.slice(11) >= '06:00' && hour.time.slice(11) <= '22:00';
// Even on a mild day the curve spans this many degrees, so small changes don't look dramatic.
const MIN_SPAN = 6;
const mayBeWet = (hour) => hour.chance >= 30 || isWet(hour);

function svg(className, viewBox, markup) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  el.setAttribute('class', className);
  el.setAttribute('viewBox', viewBox);
  el.setAttribute('preserveAspectRatio', 'none');
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = markup;
  return el;
}

// A smooth line through evenly spaced points.
function curve(points) {
  const at = (i) => points[Math.min(Math.max(i, 0), points.length - 1)];
  return points.slice(1).reduce((path, [x, y], i) => {
    const [[x0, y0], [x1, y1], [x3, y3]] = [at(i - 1), at(i), at(i + 2)];
    const control = [x1 + (x - x0) / 6, y1 + (y - y0) / 6, x - (x3 - x1) / 6, y - (y3 - y1) / 6];
    return `${path}C${control.map((value) => value.toFixed(1)).join(' ')} ${x} ${y.toFixed(1)}`;
  }, `M${points[0][0]} ${points[0][1].toFixed(1)}`);
}

// Each spell of rain or snow still to come: where it starts and ends, and what to call it.
function wetSpells(hours, from) {
  const spells = [];
  hours.forEach((hour, i) => {
    if (i < from || !mayBeWet(hour)) return;
    // A dry hour or two in between isn't worth a second label.
    if (spells.length && i - spells.at(-1).end <= 3) spells.at(-1).end = i;
    else spells.push({ start: i, end: i });
  });
  return spells.map(({ start, end }) => {
    const wet = hours.slice(start, end + 1).filter(mayBeWet);
    const name = wet.filter(isSnow).length > wet.length / 2 ? 'snow' : 'rain';
    return { middle: (start + end) / 2, label: wet.some(isWet) ? name[0].toUpperCase() + name.slice(1) : `Chance of ${name}` };
  });
}

// Temperature as a line with earlier hours faded, and the chance of rain still to come as labelled blocks. Drawn on a
// 240 by 100 grid, stretched to fit. The line stays in the top two thirds, clear of the labels.
function dayChart(hours, nowIso) {
  const temps = hours.map((hour) => hour.temp);
  const middle = (Math.max(...temps) + Math.min(...temps)) / 2;
  const span = Math.max(Math.max(...temps) - Math.min(...temps), MIN_SPAN);
  const step = 240 / (hours.length - 1);
  const height = (temp) => 33 - ((temp - middle) / span) * 56;
  const line = curve(hours.map((hour, i) => [i * step, height(hour.temp)]));
  const block = (i, tall) => {
    const left = Math.max((i - 0.5) * step, past);
    const right = Math.min((i + 0.5) * step, 240);
    return `<rect x="${left}" y="${100 - tall}" width="${right - left}" height="${tall}"/>`;
  };
  const isPast = (hour) => hour.time.slice(0, 13) < nowIso.slice(0, 13);
  const now = hours.findIndex((hour) => hour.time.slice(0, 13) === nowIso.slice(0, 13));
  const past = now < 0 ? (isPast(hours.at(-1)) ? 240 : 0) : now * step;

  const next = now < 0 ? (past ? hours.length : 0) : now;
  const labels = wetSpells(hours, next).map(({ middle, label }) => {
    const el = h('p.wet', {}, label);
    // Centred on its block, but kept clear of both ends by about half its own width.
    const half = `${label.length * 0.3 + 0.2}rem`;
    el.style.left = `clamp(${half}, ${(middle / (hours.length - 1)) * 100}%, 100% - ${half})`;
    return el;
  });

  const ticks = hours.filter((hour, i) => i % 4 === 2).map((hour) => {
    const { text, icon: name } = describe(hour.code, hour.day);
    return h(`li${isPast(hour) ? '.past' : ''}`, { title: text }, h('div', {}, icon(name), h('b', {}, formatTemp(hour.temp))), h('span', {}, formatLocal(hour.time)));
  });
  return h('div.hourly', {},
    svg('plot', '0 0 240 100', [
      '<g class="wet">', ...hours.map((hour, i) => (i >= next && mayBeWet(hour) ? block(i, Math.max(hour.chance, 30) * 0.9) : '')), '</g>',
      `<path class="line" d="${line}"/><rect class="fade" x="-3" y="-10" width="${past ? past + 3 : 0}" height="110"/>`,
      now < 0 ? '' : `<path class="now" d="M${past} ${height(hours[now].temp).toFixed(1)}h0"/>`,
    ].join('')),
    labels,
    h('ul', { ariaLabel: 'Today' }, ticks));
}

// The codes run roughly from fair to foul, so the highest one sums up the day.
function tomorrowSummary(hours, { max, min }) {
  const { text, icon: name } = describe(Math.max(...hours.map((hour) => hour.code)));
  return h('p.tomorrow', {}, h('span', {}, 'Tomorrow'), icon(name), h('b', {}, formatTemp(max)), h('span.quiet', {}, formatTemp(min)), h('span.text', {}, text));
}

// When the rain starts today, or when it stops for long enough to be worth going out.
function outlook(now, hours) {
  const wet = now.code >= 51;
  const change = hours.find((hour, i) => i > 0 && (wet ? !hours.slice(i, i + 3).some(isWet) : isWet(hour)));
  if (change?.time.slice(0, 10) !== hours[0].time.slice(0, 10)) return wet ? 'staying wet' : 'staying dry';
  return `${wet ? 'dry' : isSnow(change) ? 'snow' : 'rain'} from ${formatLocal(change.time)}`;
}

export function renderWeather(openSettings) {
  const root = $('weather');
  $('forecast').hidden = true;
  const location = getLocation();
  if (!location) {
    root.replaceChildren(h('p.empty', {}, 'Choose a location to see the forecast and nearby things to do.'), button('Set location', () => openSettings()));
    return;
  }
  const weather = getWeather();
  if (!weather) {
    root.replaceChildren(h('p.empty', {}, navigator.onLine ? `Loading the forecast for ${location.name}…` : 'Offline. The forecast will load when you reconnect.'));
    return;
  }

  const nowIso = localNow(weather.timezone);
  const [today, tomorrow] = weather.days.filter((day) => day.date >= nowIso.slice(0, 10));
  const daytime = (day) => weather.hours.filter((hour) => hour.time.startsWith(day?.date) && isDaytime(hour));
  const hours = weather.hours.filter((hour) => hour.time.slice(0, 13) >= nowIso.slice(0, 13));
  const current = describe(weather.now.code, weather.now.day);
  const stale = Date.now() - weather.fetchedAt > 2 * 3600e3;

  const updated = new Date(weather.fetchedAt).toLocaleString(navigator.language, { weekday: 'short', hour: '2-digit', minute: '2-digit' });

  const temp = formatTemp(weather.now.temp);
  root.replaceChildren(
    h(`div.current${temp.length > 3 ? '.long' : ''}`, {}, icon(current.icon), h('strong', {}, temp),
      today && h('p.quiet', {}, h('span', {}, `High ${formatTemp(today.max)}`), h('span', {}, `Low ${formatTemp(today.min)}`))),
    h('p.conditions', {}, current.text, h('span.quiet', {}, stale ? `, last updated ${updated}` : hours.length ? `, ${outlook(weather.now, hours)}` : '')),
  );
  $('forecast').hidden = !today;
  if (today) $('forecast').replaceChildren(dayChart(daytime(today), nowIso), tomorrow ? tomorrowSummary(daytime(tomorrow), tomorrow) : '');
}
