// Apple-Music-Playlist aus einem öffentlichen Link lesen – ohne Apple-Entwicklerkonto.
// music.apple.com liefert die Seite mit eingebetteten Daten (<script id="serialized-server-data">). Darin stehen
// Name, Kurator und die ERSTEN 100 TITEL (geprüft 07.12.2026); den Rest lädt die Seite erst im Browser über Apples
// eigene Schnittstelle nach – die nutzen wir bewusst nicht. Die Gesamtzahl steht in der Fußzeile („250 Titel, …“),
// daran erkennen wir, dass etwas fehlt, und schicken zur Datei aus der Musik-App.

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const MAX_BYTES = 8 * 1024 * 1024;

export class AppleError extends Error {
  constructor(code, message) { super(message || code); this.code = code; }
}

/** Link prüfen und in {storefront, id} zerlegen. Nur Playlists auf music.apple.com (keine anderen Hosts → kein SSRF). */
export function parseLink(input) {
  let u;
  try { u = new URL(String(input || "").trim()); } catch { throw new AppleError("bad-link"); }
  if (u.protocol !== "https:" || !/^(embed\.)?music\.apple\.com$/i.test(u.hostname)) throw new AppleError("bad-link");
  const parts = u.pathname.split("/").filter(Boolean);
  const sf = /^[a-z]{2}$/i.test(parts[0] || "") ? parts[0].toLowerCase() : "us";
  const id = parts.find((p) => /^pl\.(u-)?[A-Za-z0-9]+$/.test(p));
  if (!parts.includes("playlist") || !id) throw new AppleError(parts.includes("album") ? "album-link" : "bad-link");
  return { storefront: sf, id };
}

/** Die eingebetteten Daten einer Playlist-Seite auswerten. Wirft AppleError("structure"), wenn Apple umgebaut hat. */
export function parsePage(html) {
  const m = /<script[^>]*id="serialized-server-data"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (!m) throw new AppleError("structure", "serialized-server-data fehlt");
  let data;
  try { data = JSON.parse(m[1]); } catch { throw new AppleError("structure", "JSON nicht lesbar"); }
  const page = data?.data?.[0]?.data ?? data?.[0]?.data;
  const sections = page?.sections;
  if (!Array.isArray(sections)) throw new AppleError("structure", "sections fehlt");
  const header = sections.find((s) => String(s.id).startsWith("playlist-detail-header"))?.items?.[0];
  const list = sections.find((s) => s.itemKind === "trackLockup" || String(s.id).startsWith("track-list -"));
  const footer = sections.find((s) => String(s.id).startsWith("track-list-footer"))?.items?.[0];
  if (!list || !Array.isArray(list.items)) throw new AppleError("structure", "Titelliste fehlt");

  const tracks = list.items.map((i) => {
    const artists = (i.subtitleLinks || []).map((l) => l.title).filter(Boolean);
    const album = (i.tertiaryLinks || [])[0]?.title || "";
    return {
      title: String(i.title || "").trim(),
      artist: i.artistName || artists.join(", "),
      artists,
      album: album.replace(/\s+-\s+(Single|EP)$/i, ""),
      durationMs: Number(i.duration) || 0,
      explicit: !!i.showExplicitBadge,
      appleId: i.contentDescriptor?.identifiers?.storeAdamID || null,
    };
  }).filter((t) => t.title);
  if (list.items.length && !tracks.length) throw new AppleError("structure", "Titel ohne Namen");

  // „250 Titel, 14 Stunden …“ / „250 songs, …“ – die erste Zahl ist die Gesamtzahl (Tausenderpunkte beachten)
  const desc = String(footer?.description || "");
  const nm = /(\d[\d.,   ]*)/.exec(desc);
  const total = nm ? parseInt(nm[1].replace(/\D/g, ""), 10) : tracks.length;
  const art = header?.artwork?.dictionary?.url;
  return {
    name: String(header?.title || "Apple-Music-Playlist").trim(),
    curator: (header?.subtitleLinks || []).map((l) => l.title).filter(Boolean).join(", "),
    artwork: art ? art.replace("{w}x{h}bb.{f}", "300x300bb.jpg") : null,
    total: Math.max(total || 0, tracks.length),
    tracks,
  };
}

/** Playlist über den Link holen. */
export async function fetchPlaylist(link, { fetchImpl = fetch, timeoutMs = 15000 } = {}) {
  const { storefront, id } = parseLink(link);
  const url = `https://music.apple.com/${storefront}/playlist/${id}`;
  let r;
  try {
    r = await fetchImpl(url, { headers: { "User-Agent": UA, "Accept-Language": "de-AT,de;q=0.9,en;q=0.8", Accept: "text/html" },
      redirect: "follow", signal: AbortSignal.timeout(timeoutMs) });
  } catch { throw new AppleError("network"); }
  if (r.status === 404 || r.status === 410) throw new AppleError("not-found");
  if (!r.ok) throw new AppleError("network", `HTTP ${r.status}`);
  const html = await r.text();
  if (html.length > MAX_BYTES) throw new AppleError("structure", "Seite zu groß");
  const pl = parsePage(html);
  return { ...pl, storefront, id, link: url };
}
