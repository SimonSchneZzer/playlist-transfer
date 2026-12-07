// Findet deutsche Texte ohne englische Übersetzung (app.js: tr(...)/ERR/KIND/STLABEL, index.html: data-t, data-tip, data-t-html).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

globalThis.navigator ??= { language: "en" };
const { EN, EN_HTML } = await import("../site/i18n.js");
const js = readFileSync(new URL("../site/app.js", import.meta.url), "utf8");
const html = readFileSync(new URL("../site/index.html", import.meta.url), "utf8");

test("alle Texte übersetzt", () => {
  const keys = new Set();
  for (const m of js.matchAll(/tr\(([^;]*?)\)(?:[,;:)\s}.+]|$)/gm)) for (const s of m[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)) keys.add(s[1]);
  const block = (name) => js.slice(js.indexOf(`const ${name} = {`), js.indexOf("};", js.indexOf(`const ${name} = {`)));
  for (const b of ["ERR", "STLABEL"]) for (const m of block(b).matchAll(/:\s*"((?:[^"\\]|\\.)*)"/g)) keys.add(m[1]);
  for (const m of block("TUT").matchAll(/(?:\bt|\bp|\bm|label):\s*"((?:[^"\\]|\\.)*)"/g)) keys.add(m[1]);
  for (const m of html.matchAll(/data-ph="([^"]+)"/g)) keys.add(m[1]);
  for (const m of block("KIND").matchAll(/(?:title|ph):\s*"((?:[^"\\]|\\.)*)"/g)) keys.add(m[1]);
  for (const m of html.matchAll(/data-(?:t|tip)="([^"]+)"/g)) keys.add(m[1]);
  const missing = [...keys].filter((k) => /[a-zäöüß]/i.test(k) && !/^[a-z][a-z-]*$/.test(k) && !/^(i-|pt-|api\/|version\.json|application|Accept)/.test(k) && !(k in EN));
  if (missing.length) console.log(JSON.stringify(missing, null, 1));
  assert.deepEqual(missing, []);
  const htmlKeys = [...html.matchAll(/data-t-html="([^"]+)"/g)].map((m) => m[1]).filter((k) => !(k in EN_HTML));
  assert.deepEqual(htmlKeys, []);
});
