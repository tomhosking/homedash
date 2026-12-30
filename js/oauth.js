import { load, remove, save } from './store.js';

export const redirectUri = () => location.origin + location.pathname.replace(/index\.html$/, '');

export class ServiceError extends Error {
  constructor(status, reason, message) {
    super(message || `Request failed (${status} ${reason ?? ''})`);
    this.status = status;
    this.reason = reason;
  }
}

const base64Url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');

const services = {};

// A signed-in service. Its state lives under its own key: { refreshToken, token, expiresAt, problem },
// plus anything the caller adds. Refresh tokens let the page renew hourly access in the background.
// Reloading to renew would also let an iPad's screen sleep, as Safari then wants another tap.
export function createService({ name, label, authorizeUrl, tokenUrl, scope, authorizeParams = {} }) {
  const state = () => load(name, {});
  const update = (changes) => save(name, { ...state(), ...changes });
  const getClient = () => load(`${name}-client`, { id: '', secret: '' });
  let renewing = null;

  async function requestToken(params) {
    const { id, secret } = getClient();
    const body = new URLSearchParams({ client_id: id, ...(secret && { client_secret: secret }), ...params });
    const response = await fetch(tokenUrl, { method: 'POST', body });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new ServiceError(response.status, result.error);
    update({
      token: result.access_token,
      expiresAt: Date.now() + result.expires_in * 1000,
      // Spotify replaces the refresh token on each use; Google keeps the first one.
      refreshToken: result.refresh_token ?? state().refreshToken,
    });
  }

  // Requests made in parallel share one renewal.
  async function getToken() {
    if (state().expiresAt - Date.now() < 60e3) {
      renewing ??= requestToken({ grant_type: 'refresh_token', refresh_token: state().refreshToken }).finally(() => { renewing = null; });
      await renewing;
    }
    return state().token;
  }

  const service = {
    state,
    update,
    getClient,
    setClient: (id, secret = '') => save(`${name}-client`, { id: id.trim(), secret: secret.trim() }),
    isConnected: () => Boolean(state().refreshToken),
    disconnect: () => remove(name),

    async signIn() {
      const verifier = base64Url(crypto.getRandomValues(new Uint8Array(48)));
      const challenge = base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
      const pending = { name, verifier, state: crypto.randomUUID() };
      save('signin', pending);
      location.assign(`${authorizeUrl}?${new URLSearchParams({
        client_id: getClient().id,
        redirect_uri: redirectUri(),
        response_type: 'code',
        scope,
        state: pending.state,
        code_challenge_method: 'S256',
        code_challenge: challenge,
        ...authorizeParams,
      })}`);
    },

    async finish(code, verifier) {
      if (!code) {
        update({ problem: `${label} sign-in was not completed.` });
        return;
      }
      try {
        await requestToken({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirectUri() });
        update({ problem: null });
      } catch (error) {
        if (!service.explain(error)) update({ problem: `${label} sign-in didn’t work. Try again.` });
      }
    },

    // Records a problem only the person can fix, and says whether it was one.
    explain({ reason }) {
      const problem = {
        invalid_client: `${label} didn’t recognise the client details. Check them in settings.`,
        invalid_grant: `Your ${label} sign-in has expired.`,
      }[reason];
      if (problem) update({ problem });
      return Boolean(problem);
    },

    async request(url, options = {}, retry = true) {
      const token = await getToken();
      const response = await fetch(url, { ...options, headers: { Authorization: `Bearer ${token}` } });
      if (response.status === 401 && retry) {
        if (state().token === token) update({ expiresAt: 0 });
        return service.request(url, options, false);
      }
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        const error = new ServiceError(response.status, body?.error?.reason ?? body?.error?.errors?.[0]?.reason, body?.error?.message);
        error.retryAfter = Number(response.headers.get('Retry-After')) * 1000;
        throw error;
      }
      return body;
    },
  };
  services[name] = service;
  return service;
}

export async function finishSignIn() {
  const params = new URLSearchParams(location.search);
  if (!params.has('state')) return;
  history.replaceState(null, '', location.pathname);
  const pending = load('signin');
  remove('signin');
  if (pending?.state === params.get('state')) await services[pending.name]?.finish(params.get('code'), pending.verifier);
}
