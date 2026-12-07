// Kennzahlen fürs Homeserver-Dashboard: nur Zähler je Tag, keine Titel, keine Konten, keine IPs.
// Datei: $DATA_DIR/stats.json (liest collector/collect.py). 120 Tage, Schreiben gebündelt.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const FIELDS = ["imports", "importTracks", "matched", "sure", "review", "missing", "transfers", "transferred", "logins", "denied", "appleErrors"];

export function createStats(dir) {
  const file = dir ? join(dir, "stats.json") : null;
  let s = { days: {}, apple: null, spotify: null };
  if (file) { try { s = { ...s, ...JSON.parse(readFileSync(file, "utf8")) }; } catch {} }
  let timer = null;
  const day = () => new Date().toISOString().slice(0, 10);
  function save() {
    if (!file || timer) return;
    timer = setTimeout(() => {
      timer = null;
      const keys = Object.keys(s.days).sort();
      for (const k of keys.slice(0, Math.max(0, keys.length - 120))) delete s.days[k];
      try { mkdirSync(dir, { recursive: true }); writeFileSync(file + ".tmp", JSON.stringify(s)); renameSync(file + ".tmp", file); } catch {}
    }, 2000);
  }
  return {
    add(field, n = 1) {
      if (!FIELDS.includes(field)) return;
      const d = (s.days[day()] ||= {});
      d[field] = (d[field] || 0) + n;
      save();
    },
    /** Zustand einer Quelle merken: {ok, at, note} – zeigt das Dashboard („Apple lesbar seit …“). */
    status(which, ok, note = "") { s[which] = { ok, at: Math.floor(Date.now() / 1000), note }; save(); },
    get: () => s,
  };
}
