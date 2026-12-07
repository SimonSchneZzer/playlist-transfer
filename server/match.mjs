// Apple-Titel ↔ Spotify-Treffer bewerten. Die Apple-Seite liefert keine ISRC, also: Titel, Künstler, Dauer, Album.
// Grundsatz wie bei Surebet: lieber „prüfen“ als falsch sicher. Live/Remix/Akustik usw. sind andere Aufnahmen.

export const SURE = 0.82;   // ab hier „sicher“
export const MAYBE = 0.5;   // darunter „nicht gefunden“

// Zusätze, die nur Ausgabe/Fassung beschreiben, aber dieselbe Aufnahme meinen
const NOISE = /\b(remaster(ed)?( \d{4})?|\d{4} remaster(ed)?|mono|stereo|single version|album version|original mix|deluxe( edition)?|explicit|clean|radio version)\b/g;
// Zusätze, die eine ANDERE Aufnahme meinen – müssen auf beiden Seiten gleich sein
const VERSION = ["live", "remix", "mix", "acoustic", "akustik", "instrumental", "karaoke", "sped up", "slowed", "demo",
  "unplugged", "orchestral", "radio edit", "extended", "edit", "cover", "version", "reprise", "a cappella", "acapella"];

export function fold(s) {
  return String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[’`´]/g, "'").replace(/&/g, " and ").replace(/\s+/g, " ").trim();
}

/** Titel in Kern + Fassungs-Merkmale zerlegen: „Song (feat. X) [Live] - 2011 Remaster“ → {base:"song", tags:["live"], feat:["x"]}. */
export function splitTitle(title) {
  let t = fold(title);
  const feat = [];
  t = t.replace(/[([]\s*(feat\.?|ft\.?|featuring|with|mit)\s+([^)\]]+)[)\]]/g, (_, __, who) => { feat.push(...splitArtists(who)); return " "; });
  t = t.replace(/\s(feat\.?|ft\.?|featuring)\s+(.+)$/g, (_, __, who) => { feat.push(...splitArtists(who)); return " "; });
  const extras = [];
  t = t.replace(/[([]([^)\]]*)[)\]]/g, (_, inner) => { extras.push(inner); return " "; });
  t = t.replace(/\s+-\s+(.+)$/g, (_, rest) => { extras.push(rest); return " "; });
  const tags = new Set();
  for (const e of extras) {
    const x = e.replace(NOISE, " ");
    for (const v of VERSION) if (new RegExp(`\\b${v}\\b`).test(x)) tags.add(v === "akustik" ? "acoustic" : v === "acapella" ? "a cappella" : v);
  }
  // „mix“/„edit“/„version“ stecken auch in „remix“/„radio edit“ – nur das Genauere behalten
  if (tags.has("remix")) tags.delete("mix");
  if (tags.has("radio edit")) tags.delete("edit");
  if (tags.size > 1) tags.delete("version");
  const base = t.replace(NOISE, " ").replace(/[^\p{L}\p{N}' ]+/gu, " ").replace(/\s+/g, " ").trim();
  return { base, tags: [...tags].sort(), feat };
}

export function splitArtists(s) {
  return fold(s).split(/\s*(?:,|;|\/|\band\b|\bx\b|\bfeat\.?|\bft\.?|\bfeaturing|\bwith|\bvs\.?)\s*/).map((a) => a.trim()).filter(Boolean);
}

function bigrams(s) {
  const t = ` ${s} `, out = new Map();
  for (let i = 0; i < t.length - 1; i++) { const g = t.slice(i, i + 2); out.set(g, (out.get(g) || 0) + 1); }
  return out;
}
/** Ähnlichkeit 0–1 (Dice über Buchstabenpaare). */
export function similar(a, b) {
  if (!a && !b) return 1;
  if (!a || !b) return 0;
  if (a === b) return 1;
  const A = bigrams(a), B = bigrams(b);
  let both = 0, n = 0;
  for (const [g, c] of A) { both += Math.min(c, B.get(g) || 0); n += c; }
  for (const c of B.values()) n += c;
  return (2 * both) / n;
}

function durationScore(a, b) {
  if (!a || !b) return 0.5;               // unbekannt → neutral
  const d = Math.abs(a - b) / 1000;
  return d <= 2 ? 1 : d <= 5 ? 0.9 : d <= 15 ? 0.6 : d <= 30 ? 0.3 : 0;
}

/** Einen Spotify-Kandidaten gegen den Apple-Titel bewerten → 0–1. */
export function score(src, cand) {
  const s = splitTitle(src.title), c = splitTitle(cand.name);
  const title = similar(s.base, c.base);
  const srcArtists = [...new Set([...(src.artists?.length ? src.artists.flatMap(splitArtists) : splitArtists(src.artist)), ...s.feat])];
  const candArtists = new Set([...(cand.artists || []).flatMap(splitArtists), ...c.feat]);
  const main = srcArtists[0];
  const mainHit = main ? Math.max(0, ...[...candArtists].map((a) => similar(main, a))) : 0;
  const share = srcArtists.length ? srcArtists.filter((a) => [...candArtists].some((b) => similar(a, b) > 0.85)).length / srcArtists.length : 0;
  const artist = 0.7 * mainHit + 0.3 * share;
  const dur = durationScore(src.durationMs, cand.durationMs);
  const album = src.album ? similar(splitTitle(src.album).base, splitTitle(cand.album).base) : 0.5;
  let sc = 0.45 * title + 0.3 * artist + 0.15 * dur + 0.1 * album;
  if (s.tags.join() !== c.tags.join()) sc -= 0.25;   // andere Fassung (Live, Remix …)
  if (mainHit < 0.6) sc = Math.min(sc, 0.6);          // falscher Künstler wird nie „sicher“
  // anderes Album UND spürbar andere Länge → wahrscheinlich andere Aufnahme (Neueinspielung) → prüfen lassen
  if (src.album && album < 0.9 && src.durationMs && cand.durationMs
      && Math.abs(src.durationMs - cand.durationMs) > 3000) sc = Math.min(sc, SURE - 0.01);
  if (typeof src.explicit === "boolean" && typeof cand.explicit === "boolean" && src.explicit === cand.explicit) sc += 0.02;
  return Math.max(0, Math.min(1, Math.round(sc * 1000) / 1000));
}

/** Kandidaten bewerten, sortieren, Dubletten (gleiche ID) entfernen → {status, best, candidates}. */
export function decide(src, candidates) {
  const seen = new Set();
  const list = candidates.filter((c) => c && !seen.has(c.id) && seen.add(c.id))
    .map((c) => ({ ...c, score: score(src, c) })).sort((a, b) => b.score - a.score).slice(0, 6);
  const best = list[0];
  let status = !best || best.score < MAYBE ? "missing" : best.score >= SURE ? "sure" : "review";
  // Zwei fast gleich gute, aber verschiedene Aufnahmen (andere Dauer) → lieber prüfen lassen
  const second = list[1];
  if (status === "sure" && second && best.score - second.score < 0.03 && second.score >= SURE
      && Math.abs((best.durationMs || 0) - (second.durationMs || 0)) > 5000) status = "review";
  return { status, best: status === "missing" ? null : best, candidates: list };
}

/** Suchanfragen für Spotify: erst genau (Feldfilter), dann frei. */
export function queries(src) {
  const { base } = splitTitle(src.title);
  const main = (src.artists?.[0] || splitArtists(src.artist)[0] || "").replace(/"/g, "");
  const clean = (x) => x.replace(/["]/g, " ").replace(/\s+/g, " ").trim();
  return [`track:${clean(base)} artist:${clean(main)}`, clean(`${base} ${main}`)];
}
