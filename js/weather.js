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
  96: ['Thunderstorm with hail', 'storm'],
  99: ['Thunderstorm with hail', 'storm'],
};

function describe(code, day = true) {
  const [text, dayIcon, nightIcon] = CODES[code] ?? CODES[3];
  return { text, icon: day ? dayIcon : nightIcon ?? dayIcon };
}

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
    current: 'temperature_2m,apparent_temperature,weather_code,is_day',
    hourly: 'temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,wind_speed_10m,cloud_cover,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset',
    timezone: 'auto',
    forecast_days: 6,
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
    code: data.daily.weather_code[i],
    max: data.daily.temperature_2m_max[i],
    min: data.daily.temperature_2m_min[i],
    chance: data.daily.precipitation_probability_max[i] ?? 0,
    sunrise: data.daily.sunrise[i],
    sunset: data.daily.sunset[i],
  }));
  save('weather', {
    fetchedAt: Date.now(),
    timezone: data.timezone,
    now: {
      temp: data.current.temperature_2m,
      feels: data.current.apparent_temperature,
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

const CHART_HOURS = 24;
// Even on a mild day the curve spans this many degrees, so small changes don't look dramatic.
const MIN_SPAN = 6;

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

// Temperature as a line, chance of rain as bars, night shaded. Drawn on a 240 by 100 grid, stretched to fit.
function hourlyChart(hours) {
  const temps = hours.map((hour) => hour.temp);
  const middle = (Math.max(...temps) + Math.min(...temps)) / 2;
  const span = Math.max(Math.max(...temps) - Math.min(...temps), MIN_SPAN);
  const step = 240 / CHART_HOURS;
  const height = (temp) => 62 - ((temp - middle) / span) * 48;
  const line = curve(hours.map((hour, i) => [i * step, height(hour.temp)]));
  const column = (className, i, width, tall) => {
    const left = Math.max(i * step - width / 2, 0);
    const right = Math.min(i * step + width / 2, 240);
    return `<rect class="${className}" x="${left}" y="${100 - tall}" width="${right - left}" height="${tall}"/>`;
  };
  // Clear of the line on both sides, even where it is steep.
  const labelHeight = (i) => Math.min(...[i - 1, i, i + 1].filter((n) => hours[n]).map((n) => (height(hours[n].temp) + height(hours[i].temp)) / 2));

  const ticks = hours.map((hour, i) => ({ ...hour, i })).filter(({ i }) => i % 4 === 2).map((hour) => {
    const { text, icon: name } = describe(hour.code, hour.day);
    const temp = h('b', {}, formatTemp(hour.temp));
    temp.style.top = `${labelHeight(hour.i)}%`;
    return h('li', { title: text }, h('span', {}, formatLocal(hour.time)), icon(name), h('div', {}, temp),
      h('span.chance', {}, hour.chance >= 20 ? `${hour.chance}%` : ''));
  });
  return h('div.hourly', {},
    svg('plot', '0 0 240 100', [
      ...hours.map((hour, i) => (hour.day ? '' : column('night', i, step + 0.2, 100))),
      ...hours.map((hour, i) => column('wet', i, step * 0.6, hour.chance * 0.7)),
      `<path class="line" d="${line}"/><path class="now" d="M0 ${height(hours[0].temp).toFixed(1)}h0"/>`,
    ].join('')),
    h('ul', { ariaLabel: 'Next 24 hours' }, ticks));
}

function dailyRanges(days) {
  const top = Math.max(...days.map((day) => day.max));
  const span = Math.max(top - Math.min(...days.map((day) => day.min)), MIN_SPAN);
  return h('ul.daily', { ariaLabel: 'Next days' }, days.map((day) => {
    const { text, icon: name } = describe(day.code);
    const weekday = new Date(`${day.date}T12:00`).toLocaleDateString(navigator.language, { weekday: 'short' });
    const bar = h('i');
    bar.style.top = `${((top - day.max) / span) * 100}%`;
    bar.style.height = `${((day.max - day.min) / span) * 100}%`;
    return h('li', { title: text }, h('span', {}, weekday), icon(name), h('div', {}, bar), h('b', {}, formatTemp(day.max)), h('span', {}, formatTemp(day.min)));
  }));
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
  const todayDate = nowIso.slice(0, 10);
  const today = weather.days.find((day) => day.date === todayDate);
  const hours = weather.hours.filter((hour) => hour.time.slice(0, 13) >= nowIso.slice(0, 13)).slice(0, CHART_HOURS + 1);
  const days = weather.days.filter((day) => day.date > todayDate).slice(0, 5);
  const current = describe(weather.now.code, weather.now.day);
  const stale = Date.now() - weather.fetchedAt > 2 * 3600e3;

  const updated = new Date(weather.fetchedAt).toLocaleString(navigator.language, { weekday: 'short', hour: '2-digit', minute: '2-digit' });

  root.replaceChildren(
    h('div.current', {}, icon(current.icon), h('strong', {}, formatTemp(weather.now.temp)),
      today && h('p.quiet', {}, h('span', {}, `High ${formatTemp(today.max)}`), h('span', {}, `Low ${formatTemp(today.min)}`))),
    h('p.conditions', {}, current.text, ' ', h('span.quiet', {}, stale ? `last updated ${updated}` : `feels like ${formatTemp(weather.now.feels)}`)),
  );
  $('forecast').replaceChildren(
    ...(hours.length > 1 ? [hourlyChart(hours)] : []),
    ...(days.length ? [dailyRanges(days)] : []),
  );
  $('forecast').hidden = !$('forecast').childElementCount;
}
