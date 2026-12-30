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

export function renderWeather(openSettings) {
  const root = $('weather');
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
  const today = weather.days.find((day) => day.date === nowIso.slice(0, 10));
  const ahead = weather.hours.filter((hour) => hour.time > nowIso);
  const current = describe(weather.now.code, weather.now.day);
  const stale = Date.now() - weather.fetchedAt > 2 * 3600e3;

  const hourly = ahead.filter((_, i) => i % 3 === 0).slice(0, 5).map((hour) => {
    const { text, icon: name } = describe(hour.code, hour.day);
    return h('li', { title: text }, h('span', {}, formatLocal(hour.time)), icon(name), h('b', {}, formatTemp(hour.temp)),
      h('span.chance', {}, hour.chance >= 20 ? `${hour.chance}%` : ''));
  });
  const daily = weather.days.filter((day) => day.date > nowIso.slice(0, 10)).slice(0, 5).map((day) => {
    const { text, icon: name } = describe(day.code);
    const weekday = new Date(`${day.date}T12:00`).toLocaleDateString(navigator.language, { weekday: 'short' });
    return h('li', { title: text }, h('span', {}, weekday), icon(name), h('b', {}, formatTemp(day.max)), h('span', {}, formatTemp(day.min)));
  });

  root.replaceChildren(
    h('div.current', {}, icon(current.icon), h('strong', {}, formatTemp(weather.now.temp)),
      h('div', {},
        h('p', {}, current.text),
        h('p.quiet', {}, `Feels like ${formatTemp(weather.now.feels)}${today ? `, high ${formatTemp(today.max)}, low ${formatTemp(today.min)}` : ''}`),
        h('p.quiet', {}, stale ? `${location.name}, last updated ${new Date(weather.fetchedAt).toLocaleString(navigator.language, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : location.name))),
    h('ul.strip', { ariaLabel: 'Next hours' }, hourly),
    h('ul.strip', { ariaLabel: 'Next days' }, daily),
  );
}
