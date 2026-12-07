// Playlist-Datei aus der Musik-App lesen (Ablage → Mediathek → Playlist exportieren …) – nur im Browser, nichts wird hochgeladen.
// Formate: XML (Property-Liste), Text (tab-getrennt, meist UTF-16, Spalten je nach Sprache) und M3U/M3U8.
// Für lange Playlists: der Link liefert nur die ersten 100 Titel.

/** Bytes → Text (BOM erkennen: UTF-16 LE/BE, sonst UTF-8). */
export function decode(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b.subarray(2));
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b.subarray(2));
  // UTF-16 ohne BOM: viele Nullbytes an jeder zweiten Stelle
  let zeros = 0; for (let i = 1; i < Math.min(b.length, 400); i += 2) if (b[i] === 0) zeros++;
  if (zeros > 50) return new TextDecoder("utf-16le").decode(b);
  return new TextDecoder("utf-8").decode(b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf ? b.subarray(3) : b);
}

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unescape = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) =>
  e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e] ?? m);

/** Minimaler Property-List-Leser (reicht für den Musik-Export). */
export function parsePlist(xml) {
  const re = /<(\/?)(dict|array|key|string|integer|real|date|data|true|false)(\s*\/)?>|([^<]+)/g;
  const stack = []; let root, key = null, text = "", leaf = null, m;
  const put = (v) => {
    const top = stack[stack.length - 1];
    if (!top) { root = v; return; }
    if (Array.isArray(top.v)) top.v.push(v); else { top.v[top.k] = v; top.k = null; }
  };
  while ((m = re.exec(xml))) {
    const [, close, tag, self, txt] = m;
    if (txt !== undefined) { if (leaf) text += txt; continue; }
    if (tag === "true" || tag === "false") { if (!close) put(tag === "true"); continue; }
    if (tag === "dict" || tag === "array") {
      if (!close && !self) stack.push({ v: tag === "dict" ? {} : [], k: null });
      else if (self) put(tag === "dict" ? {} : []);
      else { const done = stack.pop(); put(done.v); }
      continue;
    }
    if (!close && !self) { leaf = tag; text = ""; continue; }
    if (self) { if (tag === "key") key = ""; else put(""); continue; }
    const val = unescape(text); leaf = null;
    if (tag === "key") { stack[stack.length - 1].k = val; key = val; }
    else put(tag === "integer" ? parseInt(val, 10) : tag === "real" ? parseFloat(val) : val);
  }
  void key;
  return root;
}

function fromPlist(xml) {
  const p = parsePlist(xml);
  if (!p || typeof p !== "object" || !p.Tracks) throw new Error("format");
  const pl = (p.Playlists || []).find((x) => Array.isArray(x["Playlist Items"])) || {};
  const ids = pl["Playlist Items"] ? pl["Playlist Items"].map((i) => String(i["Track ID"])) : Object.keys(p.Tracks);
  const tracks = ids.map((id) => p.Tracks[id]).filter(Boolean).map((t) => ({
    title: String(t.Name || "").trim(), artist: String(t.Artist || t["Album Artist"] || "").trim(), artists: [],
    album: String(t.Album || "").replace(/\s+-\s+(Single|EP)$/i, "").trim(), durationMs: Number(t["Total Time"]) || 0,
    explicit: t.Explicit === true ? true : undefined,
  })).filter((t) => t.title);
  return { name: pl.Name || "", tracks };
}

// Spaltennamen im Text-Export – je nach Sprache der Musik-App
const COLS = {
  title: ["name", "titel", "nom", "nombre", "nome", "naam"],
  artist: ["artist", "interpret", "künstler", "kunstler", "artiste", "artista", "artiest"],
  album: ["album", "álbum"],
  time: ["time", "dauer", "zeit", "durée", "duree", "duración", "duracion", "durata", "duur"],
};
function fromText(txt) {
  const lines = txt.split(/\r\n|\r|\n/).filter((l) => l.trim());
  if (lines.length < 2 || !lines[0].includes("\t")) throw new Error("format");
  const head = lines[0].split("\t").map((h) => h.trim().toLowerCase());
  const col = (k) => head.findIndex((h) => COLS[k].includes(h));
  const ti = col("title"), ar = col("artist"), al = col("album"), tm = col("time");
  if (ti < 0 || ar < 0) throw new Error("format");
  const tracks = lines.slice(1).map((l) => {
    const c = l.split("\t");
    const sec = tm >= 0 ? c[tm] || "" : "";
    const dur = /:/.test(sec) ? sec.split(":").reduce((a, x) => a * 60 + Number(x), 0) : Number(sec);
    return { title: (c[ti] || "").trim(), artist: (c[ar] || "").trim(), artists: [],
      album: al >= 0 ? (c[al] || "").replace(/\s+-\s+(Single|EP)$/i, "").trim() : "", durationMs: Math.round((dur || 0) * 1000) };
  }).filter((t) => t.title);
  return { name: "", tracks };
}

function fromM3u(txt) {
  const tracks = [];
  for (const l of txt.split(/\r\n|\r|\n/)) {
    const m = /^#EXTINF:\s*(-?\d+)\s*,\s*(.*)$/.exec(l.trim());
    if (!m) continue;
    const [artist, ...rest] = m[2].split(" - ");
    const title = rest.length ? rest.join(" - ") : artist;
    tracks.push({ title: title.trim(), artist: rest.length ? artist.trim() : "", artists: [], album: "", durationMs: Math.max(0, +m[1]) * 1000 });
  }
  if (!tracks.length) throw new Error("format");
  return { name: "", tracks };
}

/** Datei-Inhalt (Bytes) + Dateiname → {name, tracks}. Wirft Error("format"), wenn nichts Brauchbares drin ist. */
export function parseFile(bytes, filename = "") {
  const txt = decode(bytes);
  const base = filename.replace(/\.[^.]+$/, "");
  let r;
  if (/^\s*(<\?xml|<!DOCTYPE plist|<plist)/.test(txt)) r = fromPlist(txt);
  else if (/^\s*#EXTM3U/.test(txt) || /\.m3u8?$/i.test(filename)) r = fromM3u(txt);
  else r = fromText(txt);
  if (!r.tracks.length) throw new Error("format");
  return { name: r.name || base || "Playlist", curator: "", artwork: null, total: r.tracks.length, tracks: r.tracks, source: "file" };
}
