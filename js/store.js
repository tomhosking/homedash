const PREFIX = 'homedash:';

export function load(key, fallback = null) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function save(key, value) {
  localStorage.setItem(PREFIX + key, JSON.stringify(value));
}

export function remove(...keys) {
  keys.forEach((key) => localStorage.removeItem(PREFIX + key));
}

const region = new Intl.Locale(navigator.language).maximize().region;

const DEFAULTS = {
  theme: 'auto',
  awake: true,
  // Youngest and oldest, where 18 stands for any adult.
  ages: [4, 6],
  clock: new Intl.DateTimeFormat(navigator.language, { hour: 'numeric' }).resolvedOptions().hour12 ? '12' : '24',
  temperature: region === 'US' ? 'f' : 'c',
  distance: ['US', 'GB'].includes(region) ? 'mi' : 'km',
};

export function prefs() {
  return { ...DEFAULTS, ...load('prefs', {}) };
}

export function setPref(key, value) {
  save('prefs', { ...load('prefs', {}), [key]: value });
}
