// node --test tests/   – Apple-Parser, Abgleich, Datei-Import (ohne Netz)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseLink, parsePage, AppleError } from "../server/apple.mjs";
import { splitTitle, score, decide, queries, SURE } from "../server/match.mjs";
import { parseFile, parsePlist } from "../site/importfile.js";

const fixture = readFileSync(new URL("./fixtures/apple-playlist.html", import.meta.url), "utf8");

test("Apple-Link zerlegen", () => {
  assert.deepEqual(parseLink("https://music.apple.com/at/playlist/todays-hits/pl.f4d106fed2bd41149aaacabb233eb5eb"),
    { storefront: "at", id: "pl.f4d106fed2bd41149aaacabb233eb5eb" });
  assert.deepEqual(parseLink(" https://music.apple.com/us/playlist/pl.u-KVXBDYLtZ06yNE?l=de "), { storefront: "us", id: "pl.u-KVXBDYLtZ06yNE" });
  for (const bad of ["", "nix", "http://music.apple.com/at/playlist/x/pl.abc", "https://evil.com/at/playlist/x/pl.abc",
    "https://music.apple.com.evil.com/at/playlist/x/pl.abc", "https://music.apple.com/at/album/x/123"])
    assert.throws(() => parseLink(bad), AppleError, bad);
});

test("Apple-Seite lesen (Struktur 12/2026)", () => {
  const p = parsePage(fixture);
  assert.equal(p.name, "Today's Hits");
  assert.equal(p.curator, "Apple Music Hits");
  assert.equal(p.tracks.length, 3);
  assert.equal(p.total, 250, "Gesamtzahl aus der Fußzeile");
  assert.deepEqual(p.tracks[0], { title: "Babydoll", artist: "Jamie Miller", artists: ["Jamie Miller"], album: "Babydoll",
    durationMs: 178822, explicit: false, appleId: "6794168373" });
  assert.match(p.artwork, /300x300bb\.jpg$/);
  assert.throws(() => parsePage("<html>umgebaut</html>"), (e) => e.code === "structure");
});

test("Titel zerlegen", () => {
  assert.deepEqual(splitTitle("Shallow (feat. Bradley Cooper) [Live]"), { base: "shallow", tags: ["live"], feat: ["bradley cooper"] });
  assert.deepEqual(splitTitle("Here Comes the Sun - 2019 Remaster").tags, []);
  assert.equal(splitTitle("Here Comes the Sun - 2019 Remaster").base, "here comes the sun");
  assert.deepEqual(splitTitle("Titanium (David Guetta Remix)").tags, ["remix"]);
  assert.equal(splitTitle("Déjà Vu").base, "deja vu");
});

const src = { title: "Here Comes the Sun", artist: "The Beatles", artists: ["The Beatles"], album: "Abbey Road", durationMs: 185000 };
const c = (o) => ({ id: Math.random().toString(36).slice(2), uri: "spotify:track:x", name: "", artists: [], album: "", durationMs: 0, ...o });

test("Abgleich: richtige Aufnahme sicher, falsche nicht", () => {
  const good = c({ name: "Here Comes The Sun - Remastered 2009", artists: ["The Beatles"], album: "Abbey Road (Remastered)", durationMs: 185733 });
  const live = c({ name: "Here Comes the Sun - Live", artists: ["The Beatles"], album: "Live", durationMs: 200000 });
  const cover = c({ name: "Here Comes the Sun", artists: ["Nina Simone"], album: "Here Comes the Sun", durationMs: 220000 });
  assert.ok(score(src, good) >= SURE, `gut: ${score(src, good)}`);
  assert.ok(score(src, live) < SURE, `live: ${score(src, live)}`);
  assert.ok(score(src, cover) < SURE, `cover: ${score(src, cover)}`);
  const d = decide(src, [cover, live, good]);
  assert.equal(d.status, "sure");
  assert.equal(d.best.id, good.id);
  assert.equal(decide(src, []).status, "missing");
  // falscher Künstler wird nie vorausgewählt, bleibt aber als Vorschlag im Auswahl-Dialog
  const onlyCover = decide(src, [cover]);
  assert.equal(onlyCover.status, "missing");
  assert.equal(onlyCover.candidates.length, 1);
  assert.equal(decide(src, [c({ name: "Here Comes the Sun", artists: ["The Beatles"], album: "1", durationMs: 240000 })]).status, "review");
});

test("Abgleich: anderes Album + andere Länge = prüfen", () => {
  // echter Fall 12/2026: gleicher Chor, anderes Album, 4 s kürzer → vermutlich Neueinspielung
  const s = { title: "Carol of the Bells", artist: "The London Fox Children's Choir", artists: ["The London Fox Children's Choir"], album: "Christmas Holiday Songs for Kids", durationMs: 101000 };
  const other = c({ name: "Carol of the Bells", artists: ["The London Fox Children's Choir", "Ingrid DuMosch"], album: "Christmas For Kids", durationMs: 97000 });
  assert.equal(decide(s, [other]).status, "review");
  // gleiche Aufnahme auf einer Sammlung (1 s Rundung) bleibt sicher
  const comp = c({ name: "Carol of the Bells", artists: ["The London Fox Children's Choir"], album: "Best of Christmas", durationMs: 101900 });
  assert.equal(decide(s, [comp]).status, "sure");
});

test("Abgleich: feat. im Titel vs. in den Künstlern", () => {
  const s = { title: "Movin' To The Sun", artist: "HUGEL, Imael Angel & Ultra Naté", artists: ["HUGEL", "Imael Angel", "Ultra Naté"], album: "Movin' To The Sun", durationMs: 160000 };
  const cand = c({ name: "Movin' To The Sun (feat. Ultra Naté)", artists: ["HUGEL", "Imael Angel"], album: "Movin' To The Sun", durationMs: 161000 });
  assert.ok(score(s, cand) >= SURE, String(score(s, cand)));
});

test("Suchanfragen", () => {
  assert.deepEqual(queries({ title: 'Say "Hi" (feat. X)', artist: "A & B", artists: [] }), ["track:say hi artist:a", "say hi a"]);
});

test("Datei: XML aus der Musik-App", () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist><plist version="1.0"><dict>
<key>Tracks</key><dict>
 <key>11</key><dict><key>Track ID</key><integer>11</integer><key>Name</key><string>Rock &amp; Roll</string><key>Artist</key><string>Led Zeppelin</string><key>Album</key><string>IV</string><key>Total Time</key><integer>220000</integer><key>Explicit</key><false/></dict>
 <key>12</key><dict><key>Track ID</key><integer>12</integer><key>Name</key><string>Blume</string><key>Artist</key><string>Ludwig</string><key>Total Time</key><integer>1000</integer></dict>
</dict>
<key>Playlists</key><array><dict><key>Name</key><string>Meine Liste</string><key>Playlist Items</key><array>
 <dict><key>Track ID</key><integer>12</integer></dict><dict><key>Track ID</key><integer>11</integer></dict></array></dict></array>
</dict></plist>`;
  const r = parseFile(new TextEncoder().encode(xml), "Meine Liste.xml");
  assert.equal(r.name, "Meine Liste");
  assert.deepEqual(r.tracks.map((t) => t.title), ["Blume", "Rock & Roll"], "Reihenfolge der Playlist");
  assert.equal(r.tracks[1].durationMs, 220000);
  assert.deepEqual(parsePlist("<plist><array><true/><integer>3</integer><dict/></array></plist>"), [true, 3, {}]);
});

test("Datei: Text (UTF-16, deutsch)", () => {
  const txt = "Name\tInterpret\tKomponist\tAlbum\tDauer\r\nBlume\tLudwig\t\tGarten - Single\t185\r\nZwei\tB\t\tC\t61\r\n";
  const u16 = new Uint8Array(2 + txt.length * 2); u16[0] = 0xff; u16[1] = 0xfe;
  for (let i = 0; i < txt.length; i++) { u16[2 + i * 2] = txt.charCodeAt(i) & 255; u16[3 + i * 2] = txt.charCodeAt(i) >> 8; }
  const r = parseFile(u16, "Garten.txt");
  assert.equal(r.name, "Garten");
  assert.deepEqual(r.tracks[0], { title: "Blume", artist: "Ludwig", artists: [], album: "Garten", durationMs: 185000 });
  assert.equal(r.tracks.length, 2);
});

test("Datei: M3U und Unsinn", () => {
  const r = parseFile(new TextEncoder().encode("#EXTM3U\n#EXTINF:200,Daft Punk - One More Time\n/x.m4a\n"), "a.m3u");
  assert.deepEqual(r.tracks[0], { title: "One More Time", artist: "Daft Punk", artists: [], album: "", durationMs: 200000 });
  assert.throws(() => parseFile(new TextEncoder().encode("hallo welt"), "x.txt"));
});
