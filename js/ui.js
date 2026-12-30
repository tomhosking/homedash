import { prefs } from './store.js';

export const $ = (id) => document.getElementById(id);

// h('p.note', { onclick }, 'text', node): children are always added as text or nodes, never as HTML.
export function h(selector, attrs = {}, ...children) {
  const [tag, ...classes] = selector.split('.');
  const el = document.createElement(tag);
  if (classes.length) el.className = classes.join(' ');
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key in el && key !== 'list') el[key] = value;
    else el.setAttribute(key, value);
  }
  el.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return el;
}

export function button(label, onclick, attrs = {}) {
  return h('button', { type: 'button', onclick, ...attrs }, label);
}

const HIGH_CLOUD = '<path class="cloud" d="M7 14.5h10a3.8 3.8 0 0 0 .6-7.55 5.8 5.8 0 0 0-11.2-.3A4 4 0 0 0 7 14.5z"/>';
const LOW_CLOUD = '<path class="cloud" d="M8.5 20h8.7a3.6 3.6 0 0 0 .5-7.2 5.2 5.2 0 0 0-10-.2A3.8 3.8 0 0 0 8.5 20z"/>';
const ICONS = {
  sun: '<circle class="sun" cx="12" cy="12" r="4.2"/><path class="sun" d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
  moon: '<path class="cloud" d="M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7z"/>',
  partSun: `<path class="sun" d="M9 3v1.6M3.4 5.4l1.1 1.1M1.6 11h1.6M14.6 5.4l-1.1 1.1M5.6 12.2A3.6 3.6 0 1 1 12 9"/>${LOW_CLOUD}`,
  partMoon: `<path class="moon" d="M4.3 12.6A5 5 0 0 1 8 4a4.7 4.7 0 0 0 4.3 4.3"/>${LOW_CLOUD}`,
  cloud: '<path class="cloud" d="M7 18.5h10a4 4 0 0 0 .6-7.95 5.8 5.8 0 0 0-11.2-.3A4.2 4.2 0 0 0 7 18.5z"/>',
  rain: `${HIGH_CLOUD}<path class="drops" d="M8.5 17.5l-1 3M12.5 17.5l-1 3M16.5 17.5l-1 3"/>`,
  snow: `${HIGH_CLOUD}<path class="drops" d="M8 18v.01M12 18v.01M16 18v.01M10 21v.01M14 21v.01" stroke-width="2.2"/>`,
  storm: `${HIGH_CLOUD}<path class="sun" d="M12.8 12l-2.6 4.5h3.6L11.2 21"/>`,
  wind: '<path d="M3 9h10.5a3 3 0 1 0-3-3M3 13.5h15a3 3 0 1 1-3 3M3 18h7"/>',
  drop: '<path class="cloud" d="M12 3c3.7 4.3 6.2 7.7 6.2 10.9a6.2 6.2 0 0 1-12.4 0C5.8 10.7 8.3 7.3 12 3z"/>',
  fog: '<path d="M4 8h13M7 12h13M4 16h13M9 20h8"/>',
  settings: '<path d="M10.4 5.2L10.5 2.5L13.5 2.5L13.6 5.2L15.7 6.0L17.6 4.2L19.8 6.4L18.0 8.3L18.8 10.4L21.5 10.5L21.5 13.5L18.8 13.6L18.0 15.7L19.8 17.6L17.6 19.8L15.7 18.0L13.6 18.8L13.5 21.5L10.5 21.5L10.4 18.8L8.3 18.0L6.4 19.8L4.2 17.6L6.0 15.7L5.2 13.6L2.5 13.5L2.5 10.5L5.2 10.4L6.0 8.3L4.2 6.4L6.4 4.2L8.3 6.0z"/><circle cx="12" cy="12" r="3"/>',
  calendar: '<path d="M4 6h16v14H4zM4 10.5h16M8.5 3v5M15.5 3v5"/>',
  awake: '<path d="M3 4.5h18v12H3zM8.5 20h7"/><circle cx="12" cy="10.5" r="2.5" fill="currentColor"/>',
  awakeOff: '<path d="M3 4.5h18v12H3zM8.5 20h7M2.5 21.5l19-19"/>',
  expand: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  shrink: '<path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/>',
  shuffle: '<path d="M20 11a8 8 0 0 0-14.3-4L3.5 9.5M3.5 4v5.5H9M4 13a8 8 0 0 0 14.3 4l2.2-2.5M20.5 20v-5.5H15"/>',
  previous: '<path d="M6 5v14M19 5.5v13L9 12z"/>',
  next: '<path d="M18 5v14M5 5.5v13L15 12z"/>',
  play: '<path d="M7 4.5v15L19.5 12z"/>',
  pause: '<path d="M8.5 5v14M15.5 5v14" stroke-width="2.5"/>',
  plus: '<path d="M12 4.5v15M4.5 12h15"/>',
  arrow: '<path d="M3 12h17M14.5 6.5L20 12l-5.5 5.5"/>',
  close: '<path d="M5.5 5.5l13 13M18.5 5.5l-13 13"/>',
};

export function svg(markup, attrs) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [key, value] of Object.entries({ 'aria-hidden': 'true', ...attrs })) el.setAttribute(key, value);
  el.innerHTML = markup;
  return el;
}

export const icon = (name) => svg(ICONS[name], { viewBox: '0 0 24 24' });

export function iconButton(name, label, onclick) {
  return button(icon(name), onclick, { className: 'icon', title: label, ariaLabel: label });
}

// For buttons that change. One that is already right is left alone, so a tap on it is never lost.
export function setIcon(el, name, label) {
  if (el.title === label) return;
  el.replaceChildren(icon(name));
  Object.assign(el, { title: label, ariaLabel: label });
}

export const link = (href, ...children) => h('a', { href, target: '_blank', rel: 'noopener' }, ...children);

export function calendarDot(colour) {
  const dot = h('i.dot');
  if (colour) dot.style.background = colour;
  return dot;
}

export const signInProblem = (text, signIn) => h('div.problem', {}, h('p', {}, text), button('Sign in again', signIn));

export function openDialog(title, ...content) {
  const dialog = $('dialog');
  dialog.replaceChildren(
    h('header', {}, h('h2', { id: 'dialog-title' }, title), iconButton('close', 'Close', () => dialog.close())),
    ...content,
  );
  if (!dialog.open) dialog.showModal();
  dialog.focus();
  dialog.scrollTop = 0;
}

export const closeDialog = () => $('dialog').close();

// Units stay on the same line as their number.
const withUnit = (value, unit) => `${value}\u00a0${unit}`;

function formatTime(hours, minutes) {
  if (prefs().clock === '24') return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  const suffix = hours < 12 ? 'am' : 'pm';
  return withUnit(`${hours % 12 || 12}${minutes ? `:${String(minutes).padStart(2, '0')}` : ''}`, suffix);
}

export const formatDate = (date) => formatTime(date.getHours(), date.getMinutes());

// Open-Meteo times are already local to the place: "2026-12-30T15:46"
export const formatLocal = (iso) => formatTime(Number(iso.slice(11, 13)), Number(iso.slice(14, 16)));

export function formatTemp(celsius) {
  const value = Math.round(prefs().temperature === 'f' ? celsius * 1.8 + 32 : celsius);
  return `${String(value).replace('-', '−')}°`;
}

export function formatDistance(km) {
  const miles = prefs().distance === 'mi';
  const value = miles ? km / 1.609 : km;
  const shown = value < 10 ? Math.max(value, 0.1).toFixed(1) : Math.round(value);
  return withUnit(shown, miles ? 'mi' : 'km');
}

export function formatWind(kmh) {
  return prefs().distance === 'mi' ? withUnit(Math.round(kmh / 1.609), 'mph') : withUnit(Math.round(kmh), 'km/h');
}

export const formatRain = (mm) => withUnit(mm < 1 ? Number(mm.toFixed(1)) : Math.round(mm), 'mm');

const wide = matchMedia('(min-width: 700px) and (min-height: 600px)');

// Matches the full-screen layout in style.css. Nothing scrolls there, so drop whole rows from the end until the list fits.
export function fit(container) {
  const rows = [...container.querySelectorAll('[data-row]')];
  rows.forEach((row) => { row.hidden = false; });
  if (!wide.matches) return;
  while (rows.length > 1 && container.scrollHeight > container.clientHeight + 1) rows.pop().hidden = true;
}
