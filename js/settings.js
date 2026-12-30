import { disconnectGoogle, fetchCalendars, getCalendars, google, toggleCalendar } from './calendar.js';
import { chooseFont, getFontNames, resetFont } from './font.js';
import { addVenue, getVenues, removeVenue } from './local.js';
import { redirectUri } from './oauth.js';
import { spotify } from './spotify.js';
import { prefs, setPref } from './store.js';
import { $, button, h, openDialog } from './ui.js';
import { detectLocation, getLocation, searchLocations, setLocation } from './weather.js';

const README = 'https://github.com/tomhosking/homedash';

function locationSection(refresh) {
  const current = h('p', {}, getLocation()?.name ?? 'Not set');
  const status = h('p.quiet', { role: 'status' });
  const results = h('ul.results');
  const input = h('input', { type: 'search', placeholder: 'Town or city', ariaLabel: 'Town or city', autocomplete: 'off' });

  const choose = (place) => {
    setLocation({ name: place.name, lat: place.lat, lon: place.lon });
    current.textContent = place.name;
    status.textContent = '';
    results.replaceChildren();
    input.value = '';
    refresh();
  };

  const search = async (event) => {
    event.preventDefault();
    if (!input.value.trim()) return;
    status.textContent = 'Searching…';
    try {
      const places = await searchLocations(input.value.trim());
      status.textContent = places.length ? '' : 'No matches. Try a nearby town.';
      results.replaceChildren(...places.map((place) => h('li', {}, h('button', { type: 'button', onclick: () => choose(place) }, place.name, h('small', {}, place.detail)))));
    } catch {
      status.textContent = 'The search didn’t work. Check your connection and try again.';
    }
  };

  const detect = async () => {
    status.textContent = 'Finding you…';
    try {
      choose(await detectLocation());
    } catch {
      status.textContent = 'This browser didn’t share its location. Search for a town instead.';
    }
  };

  return h('section', {}, h('h3', {}, 'Location'), current,
    h('form.inline', { onsubmit: search }, input, h('button', { type: 'submit' }, 'Search'), button('Use my location', detect)),
    status, results);
}

function choice(label, key, options, refresh) {
  const value = prefs()[key];
  return h('label', {}, label, h('select', { onchange: (event) => { setPref(key, event.target.value); refresh(); } },
    options.map(([id, text]) => h('option', { value: id, selected: id === value }, text))));
}

function displaySection(refresh) {
  return h('section', {}, h('h3', {}, 'Display'), h('div.row.pairs', {},
    choice('Theme', 'theme', [['auto', 'Match device'], ['light', 'Light'], ['dark', 'Dark']], refresh),
    choice('Clock', 'clock', [['24', '24-hour'], ['12', '12-hour']], refresh),
    choice('Temperature', 'temperature', [['c', 'Celsius'], ['f', 'Fahrenheit']], refresh),
    choice('Distance and wind', 'distance', [['km', 'km and km/h'], ['mi', 'Miles and mph']], refresh)));
}

function agesSection(refresh) {
  const select = (label, index) => h('label', {}, label, h('select', {
    onchange: (event) => {
      const ages = [...prefs().ages];
      ages[index] = Number(event.target.value);
      // Moving one end past the other brings it along.
      if (ages[0] > ages[1]) ages[1 - index] = ages[index];
      setPref('ages', ages);
      refresh();
      youngest.lastChild.value = ages[0];
      oldest.lastChild.value = ages[1];
    },
  }, Array.from({ length: 19 }, (_, age) => h('option', { value: age, selected: age === prefs().ages[index] }, age === 18 ? 'Adult' : age === 0 ? 'Under 1' : String(age)))));
  const youngest = select('Youngest', 0);
  const oldest = select('Oldest', 1);
  return h('section', {}, h('h3', {}, 'Things to do'), h('p.quiet', {}, 'Suggestions suit everyone in this age range. Local events may suit only some, and then show their ages.'), h('div.row.pairs', {}, youngest, oldest));
}

function venuesSection(refresh) {
  const list = h('ul.venues');
  const status = h('p.quiet', { role: 'status' });
  const input = h('input', { type: 'text', inputMode: 'url', placeholder: 'Venue website', ariaLabel: 'Venue website', autocomplete: 'off', autocapitalize: 'none', spellcheck: false });
  const fill = () => list.replaceChildren(...getVenues().map(({ host }) => h('li', {}, h('span', {}, host.replace(/^www\./, '')),
    button('Remove', () => { removeVenue(host); fill(); refresh(); }, { ariaLabel: `Remove ${host}` }))));
  const add = async (event) => {
    event.preventDefault();
    if (!input.value.trim()) return;
    status.textContent = 'Looking for events…';
    try {
      await addVenue(input.value.trim());
      status.textContent = '';
      input.value = '';
      fill();
      refresh();
    } catch {
      status.textContent = 'No events calendar found that homedash can read. Many websites don’t have one.';
    }
  };
  fill();
  return h('section', {}, h('h3', {}, 'Local events'),
    h('p.quiet', {}, 'Junior parkruns nearby are included. You can also add venues whose websites publish a calendar: ', h('a', { href: `${README}#local-events`, target: '_blank', rel: 'noopener' }, 'which ones work'), '.'),
    list, h('form.inline', { onsubmit: add }, input, h('button', { type: 'submit' }, 'Add')), status);
}

function fontSection(refresh) {
  const names = getFontNames();
  const status = h('p.quiet', { role: 'status' }, names.length ? names.join(', ') : 'Built-in font. To use your own, choose its Regular, Medium and Semibold files together.');
  const input = h('input', {
    type: 'file', multiple: true, hidden: true,
    onchange: async () => {
      try {
        await chooseFont([...input.files]);
        refresh();
        openSettings(refresh);
      } catch (error) {
        status.textContent = error.name === 'QuotaExceededError' ? 'Those files are too big to store. Choose fewer.' : 'Those files couldn’t be read as fonts.';
      }
    },
  });
  return h('section', {}, h('h3', {}, 'Font'), status, input,
    h('div.actions', {}, button('Choose font files', () => input.click()),
      names.length > 0 && button('Use built-in font', () => { resetFont(); refresh(); openSettings(refresh); })));
}

function connectForm(service, { label, needs, guide, pattern, patternHint }) {
  const { id, secret } = service.getClient();
  const idInput = h('input', { value: id, autocomplete: 'off', spellcheck: false, required: true, pattern, title: patternHint });
  const secretInput = needs.includes('secret') && h('input', { type: 'password', value: secret, autocomplete: 'off', required: true });
  const connect = (event) => {
    event.preventDefault();
    service.setClient(idInput.value, secretInput ? secretInput.value : '');
    service.signIn();
  };
  return [
    h('p', {}, `${label} needs a ${needs} for this page. You only set it up once: `, h('a', { href: `${README}#${guide}`, target: '_blank', rel: 'noopener' }, 'follow these steps'), '. When asked for a redirect URI, use:'),
    h('p', {}, h('code', {}, redirectUri())),
    h('form', { onsubmit: connect }, h('label', {}, 'Client ID', idInput), secretInput && h('label', {}, 'Client secret', secretInput),
      h('footer', {}, h('button.primary', { type: 'submit' }, `Sign in with ${label}`))),
  ];
}

function calendarRow(calendar, refresh) {
  const dot = h('i');
  if (calendar.colour) dot.style.background = calendar.colour;
  return h('li', {}, h('label', {},
    h('input', { type: 'checkbox', checked: calendar.on, onchange: (event) => { toggleCalendar(calendar.id, event.target.checked); refresh(); } }),
    dot, h('span', {}, calendar.name)));
}

function calendarList(refresh) {
  const list = h('ul.checks');
  const status = h('p.quiet', { role: 'status' });
  const names = () => JSON.stringify(getCalendars().map(({ id, name, colour }) => [id, name, colour]));
  const fill = () => list.replaceChildren(...getCalendars().map((calendar) => calendarRow(calendar, refresh)));
  const before = names();
  fill();
  if (!getCalendars().length) status.textContent = 'Loading your calendars…';
  fetchCalendars().then(() => {
    status.textContent = '';
    if (names() !== before) fill();
  }).catch(() => {
    status.textContent = 'Your calendars couldn’t be updated. Check your connection, or sign in again.';
  });
  return h('div', {}, list, status);
}

export function openCalendars(refresh) {
  openDialog('Calendars', h('section', {}, h('p.quiet', {}, 'Choose which calendars to show under Coming up.'), calendarList(refresh)));
}

function calendarSection(refresh) {
  const heading = h('h3', {}, 'Google Calendar');
  if (!google.isConnected()) {
    return h('section', { id: 'settings-google' }, heading, connectForm(google, {
      label: 'Google', needs: 'client ID and secret', guide: 'connect-google-calendar', pattern: '\\s*[\\w\\-]+\\.apps\\.googleusercontent\\.com\\s*', patternHint: 'It ends in .apps.googleusercontent.com',
    }));
  }
  return h('section', { id: 'settings-google' }, heading,
    calendarList(refresh),
    button('Disconnect', () => { disconnectGoogle(); refresh(); openSettings(refresh, 'settings-google'); }));
}

function spotifySection(refresh) {
  const heading = h('h3', {}, 'Spotify');
  if (!spotify.isConnected()) {
    return h('section', { id: 'settings-spotify' }, heading, connectForm(spotify, {
      label: 'Spotify', needs: 'client ID', guide: 'connect-spotify', pattern: '\\s*[0-9a-f]{32}\\s*', patternHint: 'It is 32 letters and numbers',
    }));
  }
  return h('section', { id: 'settings-spotify' }, heading, h('p.quiet', {}, 'Connected.'),
    button('Disconnect', () => { spotify.disconnect(); refresh(); openSettings(refresh, 'settings-spotify'); }));
}

export function openSettings(refresh, section) {
  openDialog('Settings', locationSection(refresh), agesSection(refresh), venuesSection(refresh), displaySection(refresh), fontSection(refresh), calendarSection(refresh), spotifySection(refresh),
    h('p.quiet.credits', {}, 'Everything is stored in this browser. Forecast by ',
      h('a', { href: 'https://open-meteo.com/', target: '_blank', rel: 'noopener' }, 'Open-Meteo'), '. Places © ',
      h('a', { href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener' }, 'OpenStreetMap contributors'), '. Junior parkruns from ',
      h('a', { href: 'https://www.parkrun.com/', target: '_blank', rel: 'noopener' }, 'parkrun'), '.'));
  if (section) $(section).scrollIntoView();
}
