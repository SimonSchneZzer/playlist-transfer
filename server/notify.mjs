// Benachrichtigung nach dem gemeinsamen Schema – JS-Kopie von homeserver-dashboard/server/notify.py (bei Änderungen dort mitziehen).
// Hauptweg: Web-Push an die Vega-App (Container vega-web im Netz ai-net, Token read-only gemountet); ntfy nur als Ersatz.
// Titel „Playlist-Transfer · <Stichwort> – <was passiert ist>“, Tags erst Projekt (🎵), dann Stichwort, Klick → Dashboard.
// Das Topic liegt nur auf dem Server (~/goatcounter/ntfy-topic, read-only in den Container gemountet) – nie im Browser-Code.
import { readFileSync } from "node:fs";

const PROJECT = { name: "Playlist-Transfer", tag: "musical_note", click: "https://simon.schnetzer.at/playlist-transfer/" };
const KINDS = {
  fehler: ["Fehler", "x", 4], warnung: ["Warnung", "warning", 4], hinweis: ["Hinweis", "information_source", 3],
  ok: ["Wieder ok", "white_check_mark", 2], live: ["Live", "rocket", 2], bericht: ["Bericht", "memo", 2],
};
const EMOJI = { x: "❌", warning: "⚠️", information_source: "ℹ️", white_check_mark: "✅", rocket: "🚀", memo: "📝" };
const VEGA = process.env.VEGA_PUSH_URL || "http://vega-web:8080/api/push/send";
const last = new Map();   // Stichwort+Detail → Zeitpunkt (gegen Rauschen)

export function send(kind, detail, message, { topicFile = process.env.NTFY_TOPIC_FILE, every = 6 * 3600e3, dry = false } = {}) {
  const key = `${kind}|${detail}`;
  if (every && Date.now() - (last.get(key) || 0) < every) return false;
  last.set(key, Date.now());
  const [word, tag, priority] = KINDS[kind];
  const body = { title: `${PROJECT.name} · ${word}` + (detail ? ` – ${detail}` : ""), message: message || " ",
    tags: [PROJECT.tag, tag], priority, click: PROJECT.click };
  if (dry || !topicFile) { console.log("[ntfy]", body.title, "|", message); return true; }
  push(body, tag, kind).then((ok) => { if (!ok) ntfy(body, topicFile); });
  return true;
}

/** Web-Push an Vega; true, wenn mindestens ein Gerät die Nachricht bekommen hat. */
async function push(body, tag, kind) {
  try {
    const tokenFile = process.env.VEGA_PUSH_TOKEN_FILE;
    if (!tokenFile) return false;
    const r = await fetch(VEGA, { method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(10000),
      body: JSON.stringify({ token: readFileSync(tokenFile, "utf8").trim(), title: `🎵${EMOJI[tag] || ""} ${body.title}`,
        body: body.message.trim(), url: "/#/server", tag: `playlist-${kind}`, urgent: body.priority >= 4 }) });
    return ((await r.json()).sent || 0) > 0;
  } catch { return false; }
}

function ntfy(body, topicFile) {
  try {
    body.topic = readFileSync(topicFile, "utf8").trim();
    fetch("https://ntfy.sh/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000) }).catch(() => {});
  } catch { /* nie den Dienst stören */ }
}

/** Fehler, die von selbst wieder weggehen können: einmal „Fehler“, beim ersten Erfolg „Wieder ok“. */
export function makeWatch(name, detailBad, detailOk) {
  let bad = false;
  return {
    fail(msg) { if (!bad) { bad = true; send("fehler", detailBad, msg, { every: 0 }); } },
    ok(msg) { if (bad) { bad = false; send("ok", detailOk, msg, { every: 0 }); } },
    get bad() { return bad; }, name,
  };
}
