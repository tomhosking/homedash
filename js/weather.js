import { load, remove, save } from './store.js';
import { $, button, formatLocal, formatRain, formatTemp, formatWind, h, icon } from './ui.js';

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
    // Rain is reported for the hour before each time, so take the next one to describe the hour that starts here.
    chance: data.hourly.precipitation_probability[i + 1] ?? 0,
    rain: data.hourly.precipitation[i + 1] ?? 0,
    code: data.hourly.weather_code[i + 1] ?? data.hourly.weather_code[i],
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
// Some rain is expected, even if it's too little or too unlikely to plan around.
const hasRain = (hour) => hour.rain >= 0.1 || isWet(hour);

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

// Each spell of rain or snow still to come: its first and last hour, and what to call it.
function wetSpells(hours, from) {
  const spells = [];
  hours.forEach((hour, i) => {
    if (i < from || !hasRain(hour)) return;
    // A dry hour or two in between isn't worth a second label.
    if (spells.length && i - spells.at(-1).end <= 3) spells.at(-1).end = i;
    else spells.push({ start: i, end: i });
  });
  return spells.map(({ start, end }) => {
    const wet = hours.slice(start, end + 1).filter(hasRain);
    const name = wet.filter(isSnow).length > wet.length / 2 ? 'snow' : 'rain';
    const most = Math.max(...wet.map((hour) => hour.rain));
    const label = !wet.some(isWet) ? `Chance of ${name}` : most >= 4 ? `Heavy ${name}` : most < 1 ? `Light ${name}` : name === 'snow' ? 'Snow' : 'Rain';
    return { start, end: end + 1, wettest: hours.findIndex((hour, i) => i >= start && hour.rain === most) + 0.5, label };
  });
}

// Puts each label beside its bars, on whichever side has room, or over the tallest if neither does.
function placeLabels(spells, hours, rems) {
  let taken = 0;
  return spells.map(({ start, end, wettest, label }, i) => {
    const width = ((label.length * 0.6 + 0.8) / rems) * hours;
    const next = spells[i + 1]?.start ?? hours;
    const [side, at] = start - taken >= width ? ['before', start] : next - end >= width ? ['after', end] : ['over', Math.min(Math.max(wettest, width / 2), hours - width / 2)];
    taken = side === 'after' ? end + width : end;
    const el = h(`p.wet.${side}`, {}, label);
    el.style.left = `${(at / hours) * 100}%`;
    return el;
  });
}

// Temperature as a line with earlier hours faded, and rain still to come as a bar for each hour. Drawn on a 240 by 100
// grid, stretched to fit. The line stays in the top two thirds, clear of the labels.
function dayChart(hours, nowIso, rems) {
  const temps = hours.map((hour) => hour.temp);
  const middle = (Math.max(...temps) + Math.min(...temps)) / 2;
  const span = Math.max(Math.max(...temps) - Math.min(...temps), MIN_SPAN);
  const step = 240 / (hours.length - 1);
  const height = (temp) => 33 - ((temp - middle) / span) * 56;
  const line = curve(hours.map((hour, i) => [i * step, height(hour.temp)]));
  // A square root keeps drizzle visible beside a downpour. 5 mm in an hour is heavy enough to fill the chart.
  const tall = (mm) => Math.min(Math.sqrt(Math.max(mm, 0.1) / 5), 1) * 90;
  const bar = (hour, i) => `<rect x="${(i + 0.14) * step}" y="${100 - tall(hour.rain)}" width="${step * 0.72}" height="${tall(hour.rain)}"/>`;

  const isPast = (hour) => hour.time.slice(0, 13) < nowIso.slice(0, 13);
  const now = hours.findIndex((hour) => hour.time.slice(0, 13) === nowIso.slice(0, 13));
  const minutes = now === hours.length - 1 ? 0 : Number(nowIso.slice(14, 16)) / 60;
  const past = now < 0 ? (isPast(hours.at(-1)) ? 240 : 0) : (now + minutes) * step;
  const next = now < 0 ? (past ? hours.length : 0) : now;
  // Each bar covers the hour that follows its time, so the last time has none.
  const slots = hours.slice(0, -1);

  const ticks = hours.filter((hour, i) => i % 4 === 2).map((hour) => {
    const { text, icon: name } = describe(hour.code, hour.day);
    return h(`li${isPast(hour) ? '.past' : ''}`, { title: text }, h('div', {}, icon(name), h('b', {}, formatTemp(hour.temp))), h('p', {}, h('span', {}, formatLocal(hour.time)), h('span.wind', {}, formatWind(hour.wind))));
  });
  return h('div.hourly', {},
    svg('plot', '0 0 240 100', [
      '<g class="wet">', ...slots.map((hour, i) => (i >= next && hasRain(hour) ? bar(hour, i) : '')), '</g>',
      `<path class="line" d="${line}"/><rect class="fade" x="-3" y="-10" width="${past ? past + 3 : 0}" height="110"/>`,
      now < 0 ? '' : `<path class="now" d="M${past} ${between(temps.map(height), now, minutes).toFixed(1)}h0"/>`,
    ].join('')),
    placeLabels(wetSpells(slots, next), slots.length, rems),
    h('ul', { ariaLabel: 'Today' }, ticks));
}

// How high the curve above is, part of the way from one point to the next.
function between(ys, i, part) {
  const at = (k) => ys[Math.min(Math.max(k, 0), ys.length - 1)];
  const [y0, y1, y2, y3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  const rest = 1 - part;
  return rest ** 3 * y1 + 3 * rest ** 2 * part * (y1 + (y2 - y0) / 6) + 3 * rest * part ** 2 * (y2 - (y3 - y1) / 6) + part ** 3 * y2;
}

// The codes run roughly from fair to foul, so the highest one sums up the day. The rain and wind are for waking hours too.
function tomorrowSummary(hours, { max, min }) {
  const { text, icon: name } = describe(Math.max(...hours.map((hour) => hour.code)));
  const rain = hours.reduce((sum, hour) => sum + hour.rain, 0);
  const wind = Math.max(...hours.map((hour) => hour.wind));
  return h('p.tomorrow', { title: text }, h('span', {}, 'Tomorrow'), icon(name), h('b', {}, formatTemp(max)), h('span.quiet', {}, formatTemp(min)), h('span.text', {}, text),
    h('span.measure', { title: 'Rain or snow' }, icon('drop'), formatRain(rain)),
    h('span.measure', { title: 'Strongest wind' }, icon('wind'), formatWind(wind)));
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
  if (today) $('forecast').replaceChildren(dayChart(daytime(today), nowIso, $('forecast').clientWidth / parseFloat(getComputedStyle(document.documentElement).fontSize)), tomorrow ? tomorrowSummary(daytime(tomorrow), tomorrow) : '');
}
