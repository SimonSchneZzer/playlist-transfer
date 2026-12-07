// Spotify Web API – Stand Development Mode 2026 (Migration Guide Feb. 2026, Quota-Update Juli 2026):
//  • höchstens 5 freigeschaltete Konten, App-Besitzer braucht Premium
//  • Suche: limit max. 10 · Playlist anlegen: POST /me/playlists · Titel hinzufügen: POST /playlists/{id}/items
//    (die alten /users/{id}/playlists und /playlists/{id}/tracks gibt es nicht mehr)
//  • Kontingent je Entwicklerkonto; 429 mit "reason":"QUOTA_EXCEEDED" = Kontingent, sonst Retry-After

const API = "https://api.spotify.com/v1";
const ACCOUNTS = "https://accounts.spotify.com";
export const SCOPES = "playlist-modify-private playlist-modify-public";

export class SpotifyError extends Error {
  constructor(code, message, status) { super(message || code); this.code = code; this.status = status; }
}

export function createSpotify({ clientId, clientSecret, redirectUri, fetchImpl = fetch, onQuota = () => {} }) {
  const basic = "Basic " + Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  let app = null;                     // App-Token (Client Credentials) für die Suche ohne Anmeldung
  const cache = new Map();            // Suchergebnisse, 24 h – gleiche Titel kommen oft mehrfach
  const CACHE_MAX = 5000, CACHE_TTL = 24 * 3600e3;

  async function token(body) {
    const r = await fetchImpl(`${ACCOUNTS}/api/token`, {
      method: "POST", headers: { Authorization: basic, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(body), signal: AbortSignal.timeout(15000),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new SpotifyError(j.error === "invalid_client" ? "config" : "auth", j.error_description || j.error || `HTTP ${r.status}`, r.status);
    return { access: j.access_token, refresh: j.refresh_token, expires: Date.now() + (j.expires_in || 3600) * 1000 };
  }

  let appPending = null;               // gleichzeitige Anfragen teilen sich einen Token-Abruf
  async function appToken(fresh = false) {
    if (!fresh && app && app.expires - Date.now() > 60e3) return app.access;
    appPending ||= token({ grant_type: "client_credentials" }).finally(() => { appPending = null; });
    app = await appPending;
    return app.access;
  }

  /** Eine API-Anfrage; bei 429 (nicht Kontingent) nach Retry-After (max. 10 s), bei 5xx nach 1 s einmal wiederholen. */
  async function call(access, method, path, body, tries = 2) {
    const r = await fetchImpl(API + path, {
      method, headers: { Authorization: `Bearer ${access}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000),
    });
    if (r.status === 204) return {};
    const j = await r.json().catch(() => ({}));
    if (r.status === 429) {
      const reason = j?.error?.reason || j?.reason;
      if (reason === "QUOTA_EXCEEDED") { onQuota(); throw new SpotifyError("quota", "Kontingent erschöpft", 429); }
      const wait = Math.min(10, Number(r.headers.get("retry-after")) || 2);
      if (tries > 1) { await new Promise((res) => setTimeout(res, wait * 1000)); return call(access, method, path, body, tries - 1); }
      throw new SpotifyError("busy", "Zu viele Anfragen", 429);
    }
    if (r.status >= 500 && tries > 1) { await new Promise((res) => setTimeout(res, 1000)); return call(access, method, path, body, tries - 1); }
    if (r.status === 401) throw new SpotifyError("expired", "Anmeldung abgelaufen", 401);
    if (r.status === 403) throw new SpotifyError("forbidden", j?.error?.message || "Nicht erlaubt", 403);
    if (!r.ok) throw new SpotifyError("api", j?.error?.message || `HTTP ${r.status}`, r.status);
    return j;
  }

  const slim = (t) => ({
    id: t.id, uri: t.uri, name: t.name, artists: (t.artists || []).map((a) => a.name),
    album: t.album?.name || "", durationMs: t.duration_ms || 0, explicit: !!t.explicit,
    image: (t.album?.images || []).slice().sort((a, b) => (a.width || 0) - (b.width || 0)).find((i) => (i.width || 0) >= 60)?.url
      || t.album?.images?.[0]?.url || null,
    url: t.external_urls?.spotify || `https://open.spotify.com/track/${t.id}`,
  });

  /** Suche (max. 10 Treffer). access = Nutzer-Token oder null → App-Token. */
  async function search(q, { access = null, market = "AT", limit = 10 } = {}) {
    const key = `${market}|${limit}|${q}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_TTL) return hit.items;
    const p = new URLSearchParams({ q, type: "track", limit: String(Math.min(10, limit)), market });
    let j;
    if (access) j = await call(access, "GET", `/search?${p}`);
    else {
      // App-Token: abgelehnt (z. B. kurz nach dem Anlegen der App) → einmal frisch holen
      try { j = await call(await appToken(), "GET", `/search?${p}`); }
      catch (e) { if (e.code !== "expired") throw e; j = await call(await appToken(true), "GET", `/search?${p}`); }
    }
    const items = (j.tracks?.items || []).filter(Boolean).map(slim);
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(key, { at: Date.now(), items });
    return items;
  }

  function authorizeUrl(state) {
    const p = new URLSearchParams({ client_id: clientId, response_type: "code", redirect_uri: redirectUri, scope: SCOPES, state });
    return `${ACCOUNTS}/authorize?${p}`;
  }

  const exchange = (code) => token({ grant_type: "authorization_code", code, redirect_uri: redirectUri });
  const refresh = async (rt) => { const t = await token({ grant_type: "refresh_token", refresh_token: rt }); return { ...t, refresh: t.refresh || rt }; };
  const me = (access) => call(access, "GET", "/me");

  /** Private Playlist anlegen und Titel in Reihenfolge hinzufügen (100 je Anfrage). */
  async function createPlaylist(access, { name, description, uris }) {
    const pl = await call(access, "POST", "/me/playlists", { name, description, public: false });
    for (let i = 0; i < uris.length; i += 100) await call(access, "POST", `/playlists/${pl.id}/items`, { uris: uris.slice(i, i + 100) });
    return { id: pl.id, url: pl.external_urls?.spotify || `https://open.spotify.com/playlist/${pl.id}`, name: pl.name };
  }

  return { search, appToken, authorizeUrl, exchange, refresh, me, createPlaylist };
}
