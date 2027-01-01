# homedash

A minimal home dashboard, made for an iPad: the time, local weather, upcoming events, things to do today, a coffee recipe board and what's playing on Spotify.

Open it at <https://tomhosking.github.io/homedash/>.

It is a static page with no build step or accounts, plus an optional Python API server ([`api/server.py`](api/server.py)) for refreshing local event feeds. Settings, recipes, cached events and sign-ins are kept in the browser's local storage, so each device is set up separately.

## Set up on an iPad

1. Open the page in Safari, then choose **Share** > **Add to Home Screen**. Open homedash from that icon before setting anything up, because the Home Screen app keeps its own data. Safari can also delete a site's data after a week without a tap, which doesn't happen to Home Screen apps.
2. Choose **Set location**. Everything else is under the settings button in the top right corner. The moon or sun button switches between light and dark; to follow the iPad again, set **Theme** to **Match device** in settings.
3. Connect Google Calendar and Spotify (below).

### Weather

The chart covers 06:00 to 22:00 today: temperature as a line, rain as a bar for each hour, and the wind speed under each temperature. The line below gives tomorrow's high and low, then the total rain and strongest wind between 06:00 and 22:00. Wind is in mph or km/h to match the distance setting.

### Full screen

The corners button fills the whole screen, hiding Safari's bars. Swipe down, or tap the button again, to leave. Safari adds its own X in the top left corner, so the date moves along to make room. The Home Screen app already has no Safari bars, so there it only hides the iPad's status bar.

### Keeping the screen on

The screen button in the top right corner keeps the screen on, and is red while it does. It is on to begin with, but Safari needs one tap each time the page loads before it allows this, so homedash shows a reminder until then.

homedash uses the browser's wake lock. Where that is missing, refused or broken (Home Screen apps before iPadOS 18.4), it plays a tiny silent video instead.

If the iPad still sleeps, or is always on the wall, use its own setting: **Settings** > **Display & Brightness** > **Auto-Lock** > **Never**.

## Connect Google Calendar

Google only shares calendars with registered apps, so you need a free client ID and secret. You do this once, and can use the same pair on every device.

1. Create a project in the [Google Cloud console](https://console.cloud.google.com/projectcreate).
2. Turn on the [Google Calendar API](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com) for it.
3. Fill in the [consent screen](https://console.cloud.google.com/auth/overview), with **External** as the audience. Under **Audience**, choose **Publish app**, or Google will sign you out every 7 days. You don't need to submit it for verification.
4. Under [Clients](https://console.cloud.google.com/auth/clients), create a client of type **Web application** and add `https://tomhosking.github.io/homedash/` as an **Authorised redirect URI**.
5. Copy the client ID and secret into homedash's settings and choose **Sign in with Google**. Google warns that the app is unverified, because it is your own. Choose **Advanced**, then continue.

It starts with the calendars that are ticked in Google Calendar. To change them, tap the calendar button beside **Coming up**. The choice only affects this device.

homedash asks for read-only access and stays signed in until you disconnect it. The sign-in and client secret are stored unencrypted in the browser, so only connect a device you trust. Never commit the secret. If a device is lost, remove homedash from your [Google account's connections](https://myaccount.google.com/connections).

## Connect Spotify

You need a Spotify Premium account.

1. In the [Spotify developer dashboard](https://developer.spotify.com/dashboard), create an app. Choose **Web API**, and add `https://tomhosking.github.io/homedash/` as a redirect URI.
2. Copy its client ID into homedash's settings and choose **Sign in with Spotify**. The client secret isn't needed.

The widget shows and controls whatever your account is playing on any device. It doesn't play music itself. Spotify asks you to sign in again every 6 months.

## Use your own font

The built-in font is Futura on Apple devices, and [Jost](https://github.com/indestructible-type/Jost) (bundled, [open license](fonts/OFL.txt)) elsewhere. To use another, such as Tofino, save its Regular, Medium and Semibold files to the Files app and choose them under **Font** in settings. Safari ignores fonts installed on the device, but Chrome and Firefox use Tofino if they find it. They are kept in the browser and never uploaded, so please don't commit licensed font files here.

## How activities are chosen

Ideas come from the list in [`js/activities.js`](js/activities.js). Each one has an age range, and has to suit everyone between the youngest and oldest set under **Things to do** in settings (4 to 6 to begin with). It can also depend on the month (flipped in the southern hemisphere), the rest of today's forecast, daylight and the time of day. Most are matched to a real place nearby from OpenStreetMap: attractions such as museums, zoos, swimming pools, soft play and crazy golf, then parks, beaches and playgrounds. Once it is too late to go today, they are for tomorrow, using tomorrow's forecast. Opening times and age limits aren't checked, so look before you set off. Two show at a time and change every 2 minutes: a local event (below) if there is one, then something to do at a place nearby. Ideas that aren't tied to a place, such as building a den, only fill in when there are fewer than four of those. The button beside **Things to do** skips ahead.

### Local events

The top suggestion takes turns between four upcoming events in the coming week, favouring one-off and short-run events over long-running exhibitions. An event only has to suit someone in the age range, and shows its ages when it doesn't suit everyone.

- **Junior parkruns** within 10 km show automatically in the UK and Ireland, for ages 4 to 14, unless rain or a gale is forecast. They are free, but register first, and check the linked page in case a week is cancelled.
- **Area event feeds** load automatically when your location is within range (for example, [`data/edinburgh-events.json`](data/edinburgh-events.json) for Edinburgh kids and family listings). You can refresh the bundled file with `python3 scripts/fetch-edinburgh-events.py`, or serve live auto-refreshed events using [`api/server.py`](api/server.py).
- **Venues and feeds** can be added in settings, under **Local events**. This works for websites that use [The Events Calendar](https://theeventscalendar.com/) WordPress plugin (check `https://<website>/wp-json/tribe/events/v1/events`) as well as direct JSON event API URLs such as a hosted `api/server.py` endpoint (`/api/edinburgh-events`). Ages are read from each event's description; for children under 12, events that mention neither ages nor children are left out.

## What leaves the browser

Settings, recipes, calendar events and sign-ins stay in the browser's local storage and are never sent to a homedash server. The browser talks to these services directly:

- Your location, rounded to about 1 km, goes to [Open-Meteo](https://open-meteo.com/) for the forecast and to [Overpass](https://overpass-api.de/) for nearby places from [OpenStreetMap](https://www.openstreetmap.org/copyright). **Use my location** also sends it to [BigDataCloud](https://www.bigdatacloud.com/) to look up the town's name.
- The full list of parkruns is downloaded from [parkrun](https://www.parkrun.com/) and searched in the browser, so your location isn't sent. Venues and event API URLs you add are asked for their upcoming events.
- Calendar and playback requests go directly to Google and Spotify.

## Run it locally

```sh
python3 api/server.py
```

This uses only the Python standard library and serves both the dashboard at <http://localhost:8000> and the auto-refreshing events API (`/api/edinburgh-events`, `/data/edinburgh-events.json`, `POST /api/edinburgh-events/refresh`, `/health`). Set `PORT` or `CACHE_TTL_SECONDS` (default 6 hours) to configure it, or deploy `api/server.py` to any Python host and add its `/api/edinburgh-events` URL under **Settings** > **Local events**.

For static-only serving without live event refreshes, `python3 -m http.server 8000` also works. To sign in to Google locally, add `http://localhost:8000/` as a redirect URI too. Spotify doesn't accept `localhost`, so for that use `http://127.0.0.1:8000/` for both.
