const PREFIX = 'homedash:';

// Parsed values are kept until they change, and shared, so callers must not modify them.
const parsed = new Map();

export function load(key, fallback = null) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw === null) return fallback;
    if (parsed.get(key)?.raw !== raw) parsed.set(key, { raw, value: JSON.parse(raw) });
    return parsed.get(key).value;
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

// Stands for any adult in an age range.
export const ADULT = 18;

const DEFAULTS = {
  theme: 'auto',
  awake: true,
  // Youngest and oldest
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
