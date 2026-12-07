// Playlist-Transfer: Apple Music → Spotify. Ein kleiner Node-Server ohne Abhängigkeiten und ohne Datenbank.
// Liefert die Seite (site/) aus und hat ein paar API-Pfade. Caddy schneidet /playlist-transfer ab (handle_path),
// hier sind alle Pfade also relativ zur App-Wurzel.
//
// Anmeldung: Spotify Authorization Code (Client-Secret bleibt auf dem Server). Tokens nur im Speicher, Sitzung per
// HttpOnly-Cookie, verfällt nach 2 h Ruhe oder beim Neustart. Kein Speichern von Playlists oder Titeln.
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { fetchPlaylist, AppleError } from "./apple.mjs";
import { createSpotify, SpotifyError } from "./spotify.mjs";
import { decide, queries, SURE } from "./match.mjs";
import { send, makeWatch } from "./notify.mjs";
import { createStats } from "./stats.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SITE = process.env.SITE_DIR || join(HERE, "..", "site");
const PORT = Number(process.env.PORT || 8080);
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://127.0.0.1:${PORT}`).replace(/\/$/, "");
const BASE_PATH = new URL(PUBLIC_URL).pathname.replace(/\/$/, "") + "/";     // für Cookie-Pfad
const SECURE = PUBLIC_URL.startsWith("https:");
const configured = !!(process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET);

const stats = createStats(process.env.DATA_DIR);
const appleWatch = makeWatch("apple", "Apple-Playlists lassen sich nicht mehr lesen", "Apple-Playlists gehen wieder");
const spotifyWatch = makeWatch("spotify", "Spotify-Anbindung gestört", "Spotify-Anbindung geht wieder");
const spotify = configured ? createSpotify({
  clientId: process.env.SPOTIFY_CLIENT_ID, clientSecret: process.env.SPOTIFY_CLIENT_SECRET,
  redirectUri: `${PUBLIC_URL}/callback`,
  onQuota: () => send("warnung", "Spotify-Kontingent erschöpft", "Spotify meldet QUOTA_EXCEEDED – Abgleich und Übertragen gehen gerade nicht. Kontingent gilt je Entwicklerkonto (alle Development-Mode-Apps zusammen)."),
}) : null;

/* ---------------------------------------------------------------- Sitzungen (nur im Speicher) */
const sessions = new Map();          // sid → {access, refresh, expires, user, seen}
const IDLE = 2 * 3600e3;
setInterval(() => { const now = Date.now(); for (const [k, s] of sessions) if (now - s.seen > IDLE) sessions.delete(k); }, 600e3).unref();

function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
const cookie = (name, value, maxAge) =>
  `${name}=${encodeURIComponent(value)}; Path=${BASE_PATH}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${SECURE ? "; Secure" : ""}`;

async function session(req) {
  const s = sessions.get(cookies(req).pt_sid);
  if (!s) return null;
  s.seen = Date.now();
  if (s.expires - Date.now() < 60e3) {
    try { Object.assign(s, await spotify.refresh(s.refresh)); } catch { sessions.delete(cookies(req).pt_sid); return null; }
  }
  return s;
}

/* ---------------------------------------------------------------- Schutz vor Missbrauch des Spotify-Kontingents */
// Ohne Anmeldung (App-Token) pro IP und insgesamt begrenzt; angemeldete (freigeschaltete) Konten großzügig.
const buckets = new Map();
function allow(key, n, max, windowMs) {
  const now = Date.now();
  const b = buckets.get(key) || { start: now, used: 0 };
  if (now - b.start > windowMs) { b.start = now; b.used = 0; }
  if (b.used + n > max) { buckets.set(key, b); return false; }
  b.used += n; buckets.set(key, b);
  return true;
}
setInterval(() => { const now = Date.now(); for (const [k, b] of buckets) if (now - b.start > 3 * 3600e3) buckets.delete(k); }, 3600e3).unref();
const ip = (req) => String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();

/* ---------------------------------------------------------------- Hilfen */
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json" };
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: https://*.mzstatic.com https://i.scdn.co https://*.spotifycdn.com; " +
  "connect-src 'self' https://api.web3forms.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'";
function headers(extra = {}) {
  return { "Content-Security-Policy": CSP, "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()", ...extra };
}
function json(res, status, body, extra = {}) {
  res.writeHead(status, headers({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra }));
  res.end(JSON.stringify(body));
}
function redirect(res, to, extra = {}) { res.writeHead(302, headers({ Location: to, "Cache-Control": "no-store", ...extra })); res.end(); }

async function body(req, max = 256 * 1024) {
  const ct = String(req.headers["content-type"] || "");
  if (!ct.startsWith("application/json")) throw Object.assign(new Error("json"), { status: 415 });
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > max) throw Object.assign(new Error("too-big"), { status: 413 }); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch { throw Object.assign(new Error("json"), { status: 400 }); }
}

async function serveStatic(req, res, path) {
  let rel = path === "/" ? "/index.html" : path;
  const file = normalize(join(SITE, rel));
  if (!file.startsWith(SITE) || !TYPES[extname(file)]) return json(res, 404, { error: "not-found" });
  try {
    const st = await stat(file);
    if (!st.isFile()) throw new Error();
    const etag = `"${st.size.toString(36)}-${st.mtimeMs.toString(36)}"`;
    if (req.headers["if-none-match"] === etag) { res.writeHead(304, headers({ ETag: etag })); return res.end(); }
    const data = await readFile(file);
    const cache = /\.(html|json)$/.test(file) ? "no-cache" : "public, max-age=300";
    res.writeHead(200, headers({ "Content-Type": TYPES[extname(file)], "Cache-Control": cache, ETag: etag }));
    res.end(req.method === "HEAD" ? undefined : data);
  } catch {
    json(res, 404, { error: "not-found" });
  }
}

const MARKET = /^[A-Z]{2}$/;
const market = (m) => (MARKET.test(String(m || "").toUpperCase()) ? String(m).toUpperCase() : "AT");

/** Einen Apple-Titel abgleichen: genaue Suche, bei Bedarf freie Suche dazu. */
async function matchOne(t, opts) {
  const [q1, q2] = queries(t);
  let cands = await spotify.search(q1, opts);
  let res = decide(t, cands);
  if (res.status !== "sure") {
    cands = cands.concat(await spotify.search(q2, opts));
    res = decide(t, cands);
  }
  return res;
}

async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
  return out;
}

function spotifyFail(res, e) {
  if (e instanceof SpotifyError) {
    if (!["busy", "expired"].includes(e.code)) console.error(`spotify ${e.code} ${e.status || ""}: ${e.message}`);
    if (e.code === "config" || (e.code === "auth" && !e.status)) spotifyWatch.fail(`Spotify lehnt die App ab: ${e.message}. Client-ID/Secret in config.env prüfen.`);
    const status = { quota: 503, busy: 503, expired: 401, forbidden: 403, config: 503 }[e.code] || 502;
    return json(res, status, { error: `spotify-${e.code}` });
  }
  console.error(e);
  return json(res, 500, { error: "server" });
}

/* ---------------------------------------------------------------- Routen */
async function handle(req, res) {
  const url = new URL(req.url, "http://x");
  const path = url.pathname;

  // POST nur von der eigenen Seite (JSON + Origin) – Cookies sind SameSite=Lax
  if (req.method === "POST") {
    const origin = req.headers.origin;
    if (origin && origin !== new URL(PUBLIC_URL).origin && !origin.startsWith("http://127.0.0.1") && !origin.startsWith("http://localhost"))
      return json(res, 403, { error: "origin" });
  }

  if (req.method === "GET" && path === "/api/health") {
    const s = stats.get();
    return json(res, 200, { ok: true, spotify: configured, apple: s.apple, spotifyState: s.spotify, sessions: sessions.size });
  }

  if (req.method === "GET" && path === "/api/me") {
    const s = configured ? await session(req) : null;
    return json(res, 200, { configured, user: s ? s.user : null });
  }

  if (req.method === "GET" && path === "/login") {
    if (!configured) return redirect(res, "./?login=unconfigured");
    const state = randomBytes(16).toString("hex");
    return redirect(res, spotify.authorizeUrl(state), { "Set-Cookie": cookie("pt_oauth", state, 600) });
  }

  if (req.method === "GET" && path === "/callback") {
    const clear = cookie("pt_oauth", "", 0);
    if (!configured) return redirect(res, "./?login=unconfigured", { "Set-Cookie": clear });
    const st = url.searchParams.get("state"), code = url.searchParams.get("code");
    if (url.searchParams.get("error")) return redirect(res, "./?login=cancelled", { "Set-Cookie": clear });
    if (!st || st !== cookies(req).pt_oauth || !code) return redirect(res, "./?login=failed", { "Set-Cookie": clear });
    try {
      const tok = await spotify.exchange(code);
      let me;
      try { me = await spotify.me(tok.access); } catch (e) {
        if (e.code === "forbidden") {    // Konto nicht im Developer-Dashboard freigeschaltet
          stats.add("denied");
          send("hinweis", "jemand möchte freigeschaltet werden",
            "Ein Spotify-Konto ohne Freischaltung hat sich angemeldet. Wenn eine Anfrage per „Zugang anfragen“ kommt: Konto im Spotify-Developer-Dashboard unter „User Management“ eintragen (max. 5).");
          return redirect(res, "./?login=not-allowed", { "Set-Cookie": clear });
        }
        throw e;
      }
      const sid = randomBytes(24).toString("base64url");
      sessions.set(sid, { ...tok, user: { id: me.id, name: me.display_name || me.id, country: me.country || null }, seen: Date.now() });
      stats.add("logins");
      spotifyWatch.ok("Anmeldung bei Spotify klappt wieder.");
      return redirect(res, "./?login=ok", { "Set-Cookie": [clear, cookie("pt_sid", sid, 7 * 86400)] });
    } catch (e) {
      console.error("callback", e.message);
      return redirect(res, "./?login=failed", { "Set-Cookie": clear });
    }
  }

  if (req.method === "POST" && path === "/logout") {
    sessions.delete(cookies(req).pt_sid);
    return json(res, 200, { ok: true }, { "Set-Cookie": cookie("pt_sid", "", 0) });
  }

  if (req.method === "POST" && path === "/api/apple") {
    const { url: link } = await body(req);
    if (!allow(`apple|${ip(req)}`, 1, 30, 600e3)) return json(res, 429, { error: "slow-down" });
    try {
      const pl = await fetchPlaylist(link);
      stats.add("imports"); stats.add("importTracks", pl.tracks.length);
      stats.status("apple", true);
      appleWatch.ok("Apple-Playlists lassen sich wieder über den Link lesen.");
      if (!pl.tracks.length) return json(res, 422, { error: "apple-empty" });
      return json(res, 200, pl);
    } catch (e) {
      if (e instanceof AppleError) {
        if (e.code === "structure") {
          stats.add("appleErrors"); stats.status("apple", false, e.message);
          appleWatch.fail(`Die Apple-Seite hat sich offenbar geändert (${e.message}). Import per Link geht nicht – Datei-Import aus der Musik-App geht weiter. server/apple.mjs anpassen.`);
        }
        return json(res, e.code === "structure" || e.code === "network" ? 502 : 422, { error: `apple-${e.code}` });
      }
      throw e;
    }
  }

  if (req.method === "POST" && path === "/api/match") {
    if (!configured) return json(res, 503, { error: "spotify-unconfigured" });
    const { tracks, market: m } = await body(req);
    if (!Array.isArray(tracks) || tracks.length > 25) return json(res, 400, { error: "bad-request" });
    const s = await session(req);
    const n = tracks.length;
    if (!s && !(allow(`match|${ip(req)}`, n, 600, 3600e3) && allow("match|*", n, 4000, 3600e3))) return json(res, 429, { error: "slow-down" });
    const clean = tracks.map((t) => ({
      title: String(t.title || "").slice(0, 300), artist: String(t.artist || "").slice(0, 300),
      artists: Array.isArray(t.artists) ? t.artists.slice(0, 10).map((a) => String(a).slice(0, 200)) : [],
      album: String(t.album || "").slice(0, 300), durationMs: Number(t.durationMs) || 0,
      explicit: typeof t.explicit === "boolean" ? t.explicit : undefined,
    }));
    try {
      const opts = { access: s?.access || null, market: market(m || s?.user?.country) };
      const results = await pool(clean, 4, async (t) => (t.title ? matchOne(t, opts) : { status: "missing", best: null, candidates: [] }));
      for (const r of results) stats.add(r.status);
      stats.add("matched", results.length);
      stats.status("spotify", true);
      spotifyWatch.ok("Die Spotify-Suche geht wieder.");
      return json(res, 200, { results });
    } catch (e) {
      if (e instanceof SpotifyError && e.code === "forbidden" && !s) return json(res, 401, { error: "login-required" });
      if (e instanceof SpotifyError && !["busy", "quota"].includes(e.code)) stats.status("spotify", false, e.message);
      return spotifyFail(res, e);
    }
  }

  if (req.method === "POST" && path === "/api/search") {
    if (!configured) return json(res, 503, { error: "spotify-unconfigured" });
    const { q, market: m, track } = await body(req);
    const query = String(q || "").trim().slice(0, 200);
    if (!query) return json(res, 400, { error: "bad-request" });
    const s = await session(req);
    if (!s && !allow(`match|${ip(req)}`, 1, 600, 3600e3)) return json(res, 429, { error: "slow-down" });
    try {
      const items = await spotify.search(query, { access: s?.access || null, market: market(m || s?.user?.country) });
      const res2 = track ? decide({ title: String(track.title || ""), artist: String(track.artist || ""), artists: [], album: String(track.album || ""),
        durationMs: Number(track.durationMs) || 0 }, items).candidates : items;
      return json(res, 200, { items: res2 });
    } catch (e) {
      if (e instanceof SpotifyError && e.code === "forbidden" && !s) return json(res, 401, { error: "login-required" });
      return spotifyFail(res, e);
    }
  }

  if (req.method === "POST" && path === "/api/create") {
    const s = configured ? await session(req) : null;
    if (!s) return json(res, 401, { error: "login-required" });
    const { name, uris, source } = await body(req, 1024 * 1024);
    const list = (Array.isArray(uris) ? uris : []).filter((u) => /^spotify:track:[A-Za-z0-9]{22}$/.test(u));
    if (!list.length || list.length > 10000) return json(res, 400, { error: "bad-request" });
    const title = String(name || "").trim().slice(0, 100) || "Von Apple Music";
    const description = `Von Apple Music übertragen${source ? ` („${String(source).slice(0, 80)}“)` : ""} · simon.schnetzer.at/playlist-transfer`;
    try {
      const pl = await spotify.createPlaylist(s.access, { name: title, description, uris: list });
      stats.add("transfers"); stats.add("transferred", list.length);
      return json(res, 200, { ...pl, count: list.length });
    } catch (e) {
      return spotifyFail(res, e);
    }
  }

  if (req.method === "GET" || req.method === "HEAD") return serveStatic(req, res, path);
  return json(res, 405, { error: "method" });
}

const server = createServer((req, res) => {
  handle(req, res).catch((e) => {
    if (!res.headersSent) json(res, e.status || 500, { error: e.status ? e.message : "server" });
    if (!e.status) console.error(e);
  });
});
server.listen(PORT, () => console.log(`Playlist-Transfer läuft auf :${PORT} (${PUBLIC_URL}, Spotify ${configured ? "eingerichtet" : "NICHT eingerichtet"}, Sure ≥ ${SURE})`));
process.on("SIGTERM", () => server.close(() => process.exit(0)));
