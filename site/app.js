// Playlist-Transfer – Oberfläche. Ablauf: 1 Einlesen (Link oder Datei) → 2 Prüfen (Abgleich in Paketen) → 3 Übertragen.
// Zustand liegt nur im sessionStorage (übersteht die Spotify-Anmeldung, weg beim Schließen des Tabs).
import { parseFile } from "./importfile.js";
import { tr, applyI18n, LOC } from "./i18n.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const STORE = "pt-state";
const BATCH = 20;

let me = { configured: false, user: null };
let S = null;                // {pl, res: [{status, best, candidates, choice, on}], filter, done}
let matching = false;

/* ------------------------------------------------------------------ Zustand sichern */
let saveT = null;
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => { try { S ? sessionStorage.setItem(STORE, JSON.stringify(S)) : sessionStorage.removeItem(STORE); } catch {} }, 150);
}
function restore() { try { return JSON.parse(sessionStorage.getItem(STORE) || "null"); } catch { return null; } }

/* ------------------------------------------------------------------ kleine Bausteine */
function fmtDur(ms) { if (!ms) return ""; const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; }
function showWrap(el, on) { el.classList.toggle("show", !!on); }

function srcMsg(text, kind = "bad") {
  const p = $("srcMsgText");
  if (text) { p.textContent = text; p.classList.toggle("warn", kind === "warn"); }
  showWrap($("srcMsg"), !!text);
}

function banner(text, kind = "info", actions = []) {
  const box = $("loginBannerBox"), act = $("loginBannerActions");
  if (text) {
    $("loginBannerText").innerHTML = text;
    box.className = `banner ${kind}`;
    act.innerHTML = "";
    for (const a of actions) {
      const b = document.createElement(a.href ? "a" : "button");
      b.className = a.primary ? "big spot" : "chip"; b.textContent = a.label;
      if (a.href) b.href = a.href; else { b.type = "button"; b.onclick = a.onClick; }
      act.appendChild(b);
    }
  }
  showWrap($("loginBanner"), !!text);
}

/** Segment-Schalter: Pille gleitet zum aktiven Knopf. */
function placePill(seg) {
  const on = seg.querySelector("button.on"), pill = seg.querySelector(".seg-pill");
  if (!on || !pill) return;
  pill.style.width = `${on.offsetWidth}px`;
  pill.style.transform = `translateX(${on.offsetLeft}px)`;
  if (!seg.classList.contains("ready")) requestAnimationFrame(() => seg.classList.add("ready"));
}
function setSeg(seg, btn) {
  seg.querySelectorAll("button").forEach((b) => { b.classList.toggle("on", b === btn); if (b.hasAttribute("aria-selected")) b.setAttribute("aria-selected", b === btn); });
  placePill(seg);
}
function initSeg(seg) {
  const pill = seg.querySelector(".seg-pill");
  if (pill) { pill.style.transition = "none"; placePill(seg); requestAnimationFrame(() => requestAnimationFrame(() => (pill.style.transition = ""))); }
}

/** Schritte oben: Balken gleitet. */
function step(n) {
  document.querySelectorAll("#steps li").forEach((li) => li.classList.toggle("on", Number(li.dataset.step) <= n));
  $("stepsFill").style.width = `${(n / 3) * 100}%`;
}

/** Ein ausgeblendeter Block erscheint (Animation über .reveal). */
function reveal(el) { if (el.hidden) { el.hidden = false; } }

/* ------------------------------------------------------------------ Dialoge: weich auf, weich zu */
// Fokus auf den Dialog selbst (nicht auf „Schließen“ – sonst steht dort sofort ein Fokusrahmen); Tab geht normal weiter.
function openDlg(d) {
  d.classList.remove("closing");
  if (!d.open) { d.showModal(); if (!d.querySelector("[autofocus]")) { d.tabIndex = -1; d.focus({ preventScroll: true }); } }
}
function closeDlg(d) {
  if (!d.open || d.classList.contains("closing")) return;
  if (reduce()) { d.close(); return; }
  d.classList.add("closing");
  const done = () => { d.classList.remove("closing"); d.close(); };
  d.addEventListener("animationend", function h(e) { if (e.target === d) { d.removeEventListener("animationend", h); done(); } });
  setTimeout(() => d.classList.contains("closing") && done(), 400);
}
document.querySelectorAll("dialog").forEach((d) => {
  d.addEventListener("cancel", (e) => { e.preventDefault(); closeDlg(d); });
  d.addEventListener("click", (e) => { if (e.target === d || e.target.closest("[data-close]")) closeDlg(d); });
});

/* ------------------------------------------------------------------ Tooltips (data-tip) */
const tip = $("tip");
document.addEventListener("pointerover", (e) => {
  const el = e.target.closest("[data-tip]");
  if (!el) return;
  tip.textContent = tr(el.dataset.tip);
  tip.hidden = false;
  const r = el.getBoundingClientRect(), w = tip.offsetWidth;
  tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
  tip.style.top = `${r.bottom + 8}px`;
  requestAnimationFrame(() => tip.classList.add("show"));
  el.addEventListener("pointerout", () => tip.classList.remove("show"), { once: true });
});

/* ------------------------------------------------------------------ API */
async function api(path, body) {
  let r;
  try {
    r = await fetch(path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
  } catch { throw Object.assign(new Error("offline"), { code: navigator.onLine ? "network" : "offline" }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || r.status), { code: j.error || `http-${r.status}`, status: r.status });
  return j;
}

const ERR = {
  "apple-bad-link": "Das sieht nicht nach einem Link zu einer Apple-Music-Playlist aus. Er beginnt mit https://music.apple.com/…/playlist/…",
  "apple-album-link": "Das ist ein Album-Link. Hier gehen nur Playlists.",
  "apple-not-found": "Diese Playlist gibt es nicht (mehr) – oder sie ist nicht öffentlich geteilt.",
  "apple-empty": "In der Playlist stehen keine Titel – oder sie ist nicht öffentlich geteilt.",
  "apple-structure": "Apple hat die Seite umgebaut, der Link lässt sich gerade nicht lesen. Die Datei aus der Musik-App geht weiterhin. Simon ist schon informiert.",
  "apple-network": "Apple Music hat nicht geantwortet. Bitte gleich noch einmal versuchen.",
  "slow-down": "Gerade sehr viele Anfragen – bitte in ein paar Minuten weitermachen.",
  "spotify-quota": "Spotify lässt gerade keine weiteren Anfragen zu (Tageskontingent). Bitte später weitermachen.",
  "spotify-busy": "Spotify ist gerade ausgelastet. Bitte gleich noch einmal versuchen.",
  "spotify-unconfigured": "Die Verbindung zu Spotify ist noch nicht eingerichtet.",
  "spotify-config": "Die Verbindung zu Spotify ist gerade gestört. Simon ist informiert.",
  "spotify-forbidden": "Spotify hat das abgelehnt. Ist dein Konto freigeschaltet?",
  offline: "Du bist offline – bitte versuch es wieder, wenn du online bist.",
};
const errText = (e) => tr(ERR[e.code] || "Das hat nicht geklappt – bitte noch einmal versuchen.");

/* ------------------------------------------------------------------ Konto */
async function loadMe() {
  try { me = await api("api/me"); } catch { me = { configured: false, user: null }; }
  $("loginBtn").hidden = !!me.user || !me.configured;
  $("me").hidden = !me.user;
  if (me.user) $("meName").textContent = me.user.name;
  updateSend();
}
$("logoutBtn").onclick = async () => { try { await api("logout", {}); } catch {} await loadMe(); };
$("loginBtn").addEventListener("click", () => save());

function loginFeedback() {
  const p = new URLSearchParams(location.search);
  const v = p.get("login");
  if (!v) return;
  history.replaceState(null, "", location.pathname);
  if (v === "ok") { banner(tr("Verbunden."), "ok"); setTimeout(() => banner(""), 3000); }
  else if (v === "not-allowed") banner(tr("Dein Konto ist noch nicht freigeschaltet. <b>Links kopieren</b> geht trotzdem."), "warn",
    [{ label: tr("Zugang anfragen"), primary: true, onClick: () => openFeedback("access") }, { label: tr("Wie kopieren?"), onClick: () => openTut("copy") }]);
  else if (v === "cancelled") banner(tr("Anmeldung abgebrochen."), "info");
  else if (v === "unconfigured") banner(tr(ERR["spotify-unconfigured"]), "warn");
  else banner(tr("Die Anmeldung bei Spotify hat nicht geklappt. Bitte noch einmal versuchen."), "warn", [{ label: tr("Noch einmal"), href: "login" }]);
}

/* ------------------------------------------------------------------ Schritt 1: Quelle */
$("linkForm").onsubmit = async (e) => {
  e.preventDefault();
  const url = $("linkInput").value.trim();
  if (!url) return $("linkInput").focus();
  const btn = $("linkBtn");
  btn.classList.add("busy"); srcMsg("");
  try {
    const pl = await api("api/apple", { url });
    start({ ...pl, source: "link" });
  } catch (err) { srcMsg(errText(err)); }
  finally { btn.classList.remove("busy"); }
};

async function readFile(file) {
  srcMsg("");
  if (!file) return;
  if (file.size > 30 * 1024 * 1024) return srcMsg(tr("Die Datei ist zu groß."));
  try {
    const pl = parseFile(new Uint8Array(await file.arrayBuffer()), file.name);
    start(pl);
  } catch { srcMsg(tr("Diese Datei kann ich nicht lesen. Bitte in der Musik-App als XML oder Text exportieren.")); }
}
$("fileInput").onchange = (e) => readFile(e.target.files[0]);
// Datei irgendwo auf die Seite ziehen → Einlese-Fläche leuchtet grün
let dragDepth = 0;
const stage = $("sourceCard");
addEventListener("dragenter", (e) => { if (e.dataTransfer?.types?.includes("Files")) { dragDepth++; stage.classList.add("over"); } });
addEventListener("dragleave", () => { if (--dragDepth <= 0) { dragDepth = 0; stage.classList.remove("over"); } });
addEventListener("dragover", (e) => e.preventDefault());
addEventListener("drop", (e) => {
  e.preventDefault(); dragDepth = 0; stage.classList.remove("over");
  if (e.dataTransfer?.files?.[0]) { if (S) $("restart").click(); readFile(e.dataTransfer.files[0]); }
});
$("truncFile").onclick = () => $("fileInput").click();

/* ------------------------------------------------------------------ Schritt 2: Prüfen */
function start(pl) {
  S = { pl, res: pl.tracks.map(() => null), filter: "all", done: null, title: pl.name };
  $("plTitle").value = pl.name;
  save();
  render(true);
  $("reviewCard").scrollIntoView({ behavior: reduce() ? "auto" : "smooth", block: "start" });
  runMatch();
}

function renderHead() {
  const { pl } = S;
  const cov = $("plCover");
  cov.style.backgroundImage = pl.artwork ? `url("${pl.artwork}")` : "";
  cov.innerHTML = pl.artwork ? "" : '<svg viewBox="0 0 24 24"><use href="#i-logo"/></svg>';
  $("plName").textContent = pl.name;
  const src = pl.source === "file" ? tr("aus Datei") : pl.curator ? tr("von {c}", { c: pl.curator }) : "Apple Music";
  $("plSub").textContent = `${tr("{n} Titel", { n: pl.tracks.length.toLocaleString(LOC) })} · ${src}`;
  const cut = pl.total > pl.tracks.length;
  if (cut) $("truncText").textContent = tr("Nur {n} von {t} Titeln – mehr gibt Apple per Link nicht her. Für alle: Datei.",
    { n: pl.tracks.length, t: pl.total.toLocaleString(LOC) });
  showWrap($("truncMsg"), cut);
}

const isOn = (r) => !!(r && r.on && (r.choice || r.best));
const pickOf = (r) => (r ? r.choice || r.best : null);
const statusOf = (r) => (!r ? "wait" : r.choice ? "chosen" : r.status);
const groupOf = (r) => { const s = statusOf(r); return s === "chosen" || s === "sure" ? "sure" : s === "review" ? "review" : s === "wait" ? "wait" : "missing"; };

const ICON = { sure: "i-check", chosen: "i-check", review: "i-question", missing: "i-x", skipped: "i-x", wait: "" };
const STLABEL = { sure: "Sicher gefunden", chosen: "Von dir gewählt", review: "Bitte prüfen – Treffer unsicher", missing: "Nicht gefunden", wait: "Wird gesucht …" };

function rowHtml(i) {
  const t = S.pl.tracks[i], r = S.res[i], p = pickOf(r), st = statusOf(r);
  const right = !r ? `<span class="none">${esc(tr("Wird gesucht …"))}</span>`
    : p ? `<button type="button" class="pick" data-pick="${i}" aria-label="${esc(tr("Anderen Treffer wählen"))}"><span class="thumb" style="${p.image ? `background-image:url('${esc(p.image)}')` : ""}"></span>
        <span class="tt"><div class="t1">${esc(p.name)}</div><div class="t2">${esc(p.artists.join(", "))} · ${esc(p.album)} · ${fmtDur(p.durationMs)}</div></span></button>`
    : `<button type="button" class="pick" data-pick="${i}"><span class="none"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-search"/></svg>${esc(tr("Selbst suchen"))}</span></button>`;
  return `<input type="checkbox" data-on="${i}" ${isOn(r) ? "checked" : ""} ${p ? "" : "disabled"} aria-label="${esc(tr("Übertragen"))}">
    <span class="idx">${i + 1}</span>
    <div class="side apple"><div class="tt"><div class="t1">${esc(t.title)}</div><div class="t2">${esc(t.artist)}${t.album ? " · " + esc(t.album) : ""}${t.durationMs ? " · " + fmtDur(t.durationMs) : ""}</div></div></div>
    <svg class="to" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6"/></svg>
    <div class="side spot">${right}</div>
    <span class="st ${st}" data-tip="${STLABEL[st] || ""}">${ICON[st] ? `<svg viewBox="0 0 24 24"><use href="#${ICON[st]}"/></svg>` : ""}</span>`;
}

function visible(i) { const f = S.filter; return f === "all" || groupOf(S.res[i]) === f; }

/** Ganze Liste neu (beim Start, Filterwechsel). anim: Zeilen gleiten einmal herein (nur die ersten 30, gestaffelt). */
function renderRows(anim) {
  const box = $("rows");
  let html = "", k = 0;
  S.pl.tracks.forEach((_, i) => {
    if (!visible(i)) return;
    const a = anim && k < 30 ? ` anim" style="animation-delay:${k * 18}ms` : "";
    html += `<div class="row${isOn(S.res[i]) || !S.res[i] ? "" : " off"}${a}" role="listitem" data-row="${i}">${rowHtml(i)}</div>`;
    k++;
  });
  box.innerHTML = html;
  $("emptyFilter").hidden = k > 0;
}
function renderRow(i) {
  const el = $("rows").querySelector(`[data-row="${i}"]`);
  if (!visible(i)) { if (el) el.remove(); return; }
  if (!el) return renderRows(false);
  el.innerHTML = rowHtml(i);
  el.classList.toggle("off", !!S.res[i] && !isOn(S.res[i]));
}

function counts() {
  const c = { all: S.pl.tracks.length, sure: 0, review: 0, missing: 0, wait: 0, on: 0 };
  S.res.forEach((r) => { c[groupOf(r)]++; if (isOn(r)) c.on++; });
  return c;
}
function renderCounts() {
  const c = counts();
  $("nAll").textContent = c.all.toLocaleString(LOC);
  $("nSure").textContent = c.sure.toLocaleString(LOC);
  $("nReview").textContent = c.review.toLocaleString(LOC);
  $("nMissing").textContent = c.missing.toLocaleString(LOC);
  $("selCount").textContent = c.wait ? "" : tr("{n} von {t} ausgewählt", { n: c.on.toLocaleString(LOC), t: c.all.toLocaleString(LOC) });
  placePill($("filters"));
  updateSend();
}

function render(anim) {
  reveal($("reviewCard"));
  $("plTitle").value = S.title ?? S.pl.name;
  renderHead();
  renderRows(anim);
  renderCounts();
  const finished = S.res.every(Boolean);
  $("progress").classList.toggle("gone", finished);
  if (finished) { reveal($("sendCard")); step(3); } else step(2);
  setSeg($("filters"), $("filters").querySelector(`[data-f="${S.filter}"]`));
  if (S.done) showDone(S.done);
}

function progress(done, total) {
  $("progFill").style.transform = `scaleX(${total ? done / total : 0})`;
  $("progText").textContent = `${done.toLocaleString(LOC)} / ${total.toLocaleString(LOC)}`;
}

async function runMatch() {
  if (matching || !S) return;
  matching = true;
  const my = S;
  const market = (S.pl.storefront || "").toUpperCase() || undefined;
  srcMsg("");
  try {
    while (S === my) {
      const todo = [];
      for (let i = 0; i < S.res.length && todo.length < BATCH; i++) if (!S.res[i]) todo.push(i);
      progress(S.res.filter(Boolean).length, S.res.length);
      if (!todo.length) break;
      const { results } = await api("api/match", { market, tracks: todo.map((i) => S.pl.tracks[i]) });
      if (S !== my) return;
      todo.forEach((i, k) => {
        const r = results[k];
        S.res[i] = { status: r.status, best: r.best, candidates: r.candidates, choice: null, on: r.status !== "missing" };
        renderRow(i);
      });
      renderCounts(); save();
    }
    if (S === my) {
      progress(S.res.length, S.res.length);
      setTimeout(() => { if (S === my) { $("progress").classList.add("gone"); reveal($("sendCard")); step(3); } }, reduce() ? 0 : 450);
    }
  } catch (e) {
    if (S !== my) return;
    if (e.code === "login-required") {
      banner(tr("Spotify verlangt für die Suche eine Anmeldung."), "info", [{ label: tr("Mit Spotify verbinden"), primary: true, href: "login" }]);
    } else {
      banner(esc(errText(e)), "warn", [{ label: tr("Weiter suchen"), primary: true, onClick: () => { banner(""); runMatch(); } }]);
    }
  } finally { matching = false; }
}

$("filters").querySelectorAll("button").forEach((b) => (b.onclick = () => { S.filter = b.dataset.f; setSeg($("filters"), b); renderRows(true); save(); }));
$("rows").addEventListener("change", (e) => {
  const i = e.target.dataset.on;
  if (i === undefined) return;
  S.res[i].on = e.target.checked;
  e.target.closest(".row").classList.toggle("off", !e.target.checked);
  renderCounts(); save();
});
$("rows").addEventListener("click", (e) => { const b = e.target.closest("[data-pick]"); if (b) openPick(Number(b.dataset.pick)); });
$("restart").onclick = () => {
  S = null; save();
  ["reviewCard", "sendCard", "doneBox", "missingBox"].forEach((id) => ($(id).hidden = true));
  $("sendRow").hidden = false; $("sendNote").hidden = false;
  step(1); banner("");
  $("linkInput").value = ""; $("fileInput").value = "";
  window.scrollTo({ top: 0, behavior: reduce() ? "auto" : "smooth" });
  setTimeout(() => $("linkInput").focus({ preventScroll: true }), 300);
};

/* ------------------------------------------------------------------ Treffer wählen (Dialog) */
let pickIdx = -1;
function candHtml(c, chosen) {
  const pct = Math.round((c.score ?? 0) * 100);
  const col = c.score >= 0.82 ? "var(--ok)" : c.score >= 0.5 ? "var(--warn)" : "var(--bad)";
  return `<div class="cand${chosen ? " on" : ""}" role="option" tabindex="0" aria-selected="${chosen}" data-id="${esc(c.id)}">
    <span class="thumb" style="${c.image ? `background-image:url('${esc(c.image)}')` : ""}"></span>
    <span><div class="t1">${esc(c.name)}${c.explicit ? ' <span class="kbd">E</span>' : ""}</div><div class="t2">${esc(c.artists.join(", "))} · ${esc(c.album)}</div></span>
    <span class="right">${fmtDur(c.durationMs)}${c.score != null ? `<span class="meter" data-tip="${esc(tr("Übereinstimmung {p} %", { p: pct }))}"><span style="width:${pct}%;background:${col}"></span></span>` : ""}
      <a class="listen" href="${esc(c.url)}" target="_blank" rel="noopener" data-tip="In Spotify anhören" aria-label="${esc(tr("In Spotify anhören"))}"><svg viewBox="0 0 24 24"><use href="#i-spotify"/></svg></a></span></div>`;
}
function renderPick(list) {
  const r = S.res[pickIdx], cur = pickOf(r);
  $("pickList").innerHTML = list.length ? list.map((c) => candHtml(c, r?.on && cur && cur.id === c.id)).join("")
    : `<p class="muted">${esc(tr("Keine Treffer. Versuch es mit weniger Wörtern."))}</p>`;
  $("pickList")._list = list;
}
function openPick(i) {
  pickIdx = i;
  const t = S.pl.tracks[i], r = S.res[i];
  $("pickTitle").textContent = t.title;
  $("pickSub").textContent = `${t.artist}${t.album ? " · " + t.album : ""}${t.durationMs ? " · " + fmtDur(t.durationMs) : ""}`;
  $("pickQ").value = `${t.title} ${t.artist}`.trim();
  renderPick(r?.candidates || []);
  openDlg($("pickDlg"));
}
$("pickSearch").onsubmit = async (e) => {
  e.preventDefault();
  const q = $("pickQ").value.trim();
  if (!q) return;
  $("pickList").innerHTML = `<p class="muted">${esc(tr("Suche …"))}</p>`;
  try {
    const { items } = await api("api/search", { q, market: (S.pl.storefront || "").toUpperCase() || undefined, track: S.pl.tracks[pickIdx] });
    renderPick(items);
  } catch (err) {
    $("pickList").innerHTML = `<p class="muted">${esc(err.code === "login-required" ? tr("Spotify verlangt für die Suche eine Anmeldung.") : errText(err))}</p>`;
  }
};
function choose(id) {
  const c = ($("pickList")._list || []).find((x) => x.id === id);
  if (!c) return;
  const r = S.res[pickIdx] || (S.res[pickIdx] = { status: "missing", best: null, candidates: [] });
  r.choice = c; r.on = true;
  if (!r.candidates.some((x) => x.id === c.id)) r.candidates = [c, ...r.candidates].slice(0, 8);
  renderPick($("pickList")._list);
  renderRow(pickIdx); renderCounts(); save();
  setTimeout(() => closeDlg($("pickDlg")), reduce() ? 0 : 260);
}
$("pickList").addEventListener("click", (e) => {
  if (e.target.closest(".listen")) return;
  const el = e.target.closest(".cand"); if (el) choose(el.dataset.id);
});
$("pickList").addEventListener("keydown", (e) => {
  if ((e.key === "Enter" || e.key === " ") && e.target.classList.contains("cand")) { e.preventDefault(); choose(e.target.dataset.id); }
});
$("pickSkip").onclick = () => {
  const r = S.res[pickIdx];
  if (r) { r.on = false; renderRow(pickIdx); renderCounts(); save(); }
  closeDlg($("pickDlg"));
};

/* ------------------------------------------------------------------ Schritt 3: Übertragen */
function updateSend() {
  if (!S) return;
  const c = counts(), btn = $("createBtn"), n = c.on.toLocaleString(LOC);
  const spot = '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-spotify"/></svg>';
  if (!me.configured) { btn.innerHTML = spot + esc(tr("Spotify fehlt")); btn.disabled = true; }
  else if (!me.user) { btn.innerHTML = spot + esc(tr("Verbinden & anlegen")); btn.disabled = false; }
  else { btn.innerHTML = spot + esc(tr("{n} Titel anlegen", { n })); btn.disabled = !c.on; }
  $("copyLabel").textContent = tr("{n} Links kopieren", { n });
  $("copyBtn").disabled = !c.on;
  $("sendNote").textContent = me.user ? tr("Privat in „{u}“", { u: me.user.name }) : "";
}
$("createBtn").onclick = async () => {
  if (!me.user) { save(); location.href = "login"; return; }
  const btn = $("createBtn");
  const items = S.pl.tracks.map((t, i) => ({ t, r: S.res[i] }));
  const uris = items.filter((x) => isOn(x.r)).map((x) => pickOf(x.r).uri);
  if (!uris.length) return;
  btn.classList.add("busy");
  try {
    const res = await api("api/create", { name: $("plTitle").value.trim() || S.pl.name, uris, source: S.pl.source === "link" ? S.pl.name : "" });
    S.done = { url: res.url, name: res.name, count: res.count, missing: items.filter((x) => !isOn(x.r)).map((x) => `${x.t.title} – ${x.t.artist}`) };
    save();
    showDone(S.done);
  } catch (e) {
    if (e.code === "login-required" || e.status === 401) { await loadMe(); banner(tr("Bitte noch einmal mit Spotify verbinden."), "info", [{ label: tr("Mit Spotify verbinden"), primary: true, href: "login" }]); }
    else banner(esc(errText(e)), "warn");
  } finally { btn.classList.remove("busy"); }
};
function showDone(d) {
  $("doneTitle").textContent = tr("„{p}“ ist in Spotify", { p: d.name });
  $("doneSub").textContent = tr("{n} Titel · privat", { n: d.count.toLocaleString(LOC) });
  $("doneLink").href = d.url;
  reveal($("doneBox"));
  $("sendRow").hidden = true; $("sendNote").hidden = true;
  if (d.missing.length) {
    $("missingTitle").textContent = tr("{n} fehlen", { n: d.missing.length });
    $("missingList").innerHTML = d.missing.map((m) => `<li>${esc(m)}</li>`).join("");
    reveal($("missingBox"));
  }
}
/** Weg ohne Anmeldung: Spotify-Links kopieren, in der Spotify-Desktop-App in eine Playlist einfügen (⌘V / Strg+V). */
$("copyBtn").onclick = async () => {
  const links = S.pl.tracks.map((t, i) => S.res[i]).filter(isOn).map((r) => `https://open.spotify.com/track/${pickOf(r).id}`);
  if (!links.length) return;
  try { await navigator.clipboard.writeText(links.join("\n")); }
  catch { banner(esc(tr("Kopieren hat nicht geklappt – bitte noch einmal.")), "warn"); return; }
  const lbl = $("copyLabel");
  lbl.textContent = tr("{n} Links kopiert", { n: links.length.toLocaleString(LOC) });
  $("copyBtn").classList.add("copied");
  setTimeout(() => { $("copyBtn").classList.remove("copied"); updateSend(); }, 2600);
  // Beim ersten Mal gleich zeigen, wie es weitergeht (ab Schritt 2: Spotify-App öffnen)
  try { if (!localStorage.getItem("pt-copy-tut")) { localStorage.setItem("pt-copy-tut", "1"); openTut("copy", 1); } } catch {}
};
$("plTitle").addEventListener("input", (e) => { if (S) { S.title = e.target.value; save(); } });
$("copyMissing").onclick = async () => {
  try { await navigator.clipboard.writeText(S.done.missing.join("\n")); $("copyMissing").querySelector("span").textContent = tr("Kopiert"); } catch {}
};

/* ------------------------------------------------------------------ Tutorials: kurze Bild-Folien statt Text auf der Seite */
// Jede Folie: Illustration (reines HTML/CSS, Animation startet beim Zeigen, einmal) + ein Satz (+ optional klein darunter).
const I = (id) => `<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#${id}"/></svg>`;
const ART = {
  phone: `<div class="ph"><span class="dots"><b></b><b></b><b></b></span><div class="cv"></div><i></i><i class="s"></i><i></i><i></i></div>`,
  share: () => `<div class="ph" style="opacity:.5"><div class="cv"></div><i></i><i class="s"></i></div>
    <div class="sheet"><span>${esc(tr("Teilen …"))}</span><span class="hl">${I("i-copy")}${esc(tr("Link kopieren"))}</span><span>AirDrop</span></div>`,
  paste: `<div class="fake-in"><span class="txt">music.apple.com/at/playlist/…</span><span class="g">${I("i-arrow")}</span></div>`,
  hundred: () => `<div class="badge100">100<small>${esc(tr("Titel per Link"))}</small></div>`,
  macSelect: `<div class="win"><span class="bar3"><b></b><b></b><b></b></span><div class="sb"><i></i><i></i><i class="sel"></i><i></i></div><div class="main"><i></i><i></i><i></i><i></i></div></div>`,
  macMenu: () => `<div class="win"><span class="bar3"><b></b><b></b><b></b></span><div class="sb"><i></i><i class="sel"></i></div><div class="main"></div>
    <div class="menu"><span>${esc(tr("Ablage"))} › ${esc(tr("Mediathek"))}</span><span>${esc(tr("Mediathek importieren …"))}</span><span class="hl">${esc(tr("Playlist exportieren …"))}</span></div></div>`,
  xml: `<div class="filecard">XML</div>`,
  copyBtn: () => `<span class="fake-btn ghost">${I("i-copy")}${esc(tr("Links kopieren"))}</span>`,
  spotNew: `<div class="win"><span class="bar3"><b></b><b></b><b></b></span><div class="sb spot"><i class="sel"></i><i></i><i></i></div><div class="main"><i style="width:50%;height:14px;background:var(--spot)"></i><i></i></div></div>`,
  keys: () => `<div class="keys"><span class="key">${navigator.platform?.startsWith("Mac") || /Mac/.test(navigator.userAgent) ? "⌘" : "Strg"}</span><span class="plus">+</span><span class="key">V</span></div>`,
  filled: `<div class="win"><span class="bar3"><b></b><b></b><b></b></span><div class="sb spot"><i class="sel"></i><i></i></div><div class="main"></div><div class="tracks"><i></i><i></i><i></i><i></i><i></i></div></div>`,
  login: () => `<span class="fake-btn">${I("i-spotify")}${esc(tr("Verbinden"))}</span>`,
  seats: `<div class="seats"><i class="f"></i><i class="f"></i><i></i><i></i><i></i></div>`,
  yours: `<div class="lock"><div class="plc">${I("i-logo")}</div></div>`,
  why: `<div class="flows"><div class="flow"><span class="a">Apple</span><svg class="ok" viewBox="0 0 70 28"><path d="M4 14h56M50 5l10 9-10 9"/></svg><span class="s">Spotify</span></div>
    <div class="flow"><span class="s">Spotify</span><svg class="no" viewBox="0 0 70 28"><path d="M4 14h56M50 5l10 9-10 9"/><path class="cross" d="M28 4l14 20M42 4L28 24"/></svg><span class="a">Apple</span></div></div>`,
  marks: () => `<div class="marks">
    <div><span class="st sure">${I("i-check")}</span>${esc(tr("sicher"))}</div>
    <div><span class="st review">${I("i-question")}</span>${esc(tr("bitte prüfen"))}</div>
    <div><span class="st missing">${I("i-x")}</span>${esc(tr("nicht gefunden"))}</div></div>`,
  tap: () => `<div class="row" style="width:88%;background:var(--card2);grid-template-columns:minmax(0,1fr) 28px"><div class="side"><span class="thumb" style="background:var(--spot)"></span>
    <span class="tt"><div class="t1">${esc(tr("Antippen"))}</div><div class="t2">${esc(tr("→ anderen Treffer wählen"))}</div></span></div><span class="st review">${I("i-question")}</span></div>`,
};
const TUT = {
  intro: { t: "So geht's", s: [
    { a: "paste", p: "Link einfügen – oder Datei.", m: "Aus der Musik-App, am Handy oder am Mac." },
    { a: "marks", p: "Treffer prüfen.", m: "Unsichere antippen und den richtigen wählen." },
    { a: "copyBtn", p: "Ab in dein Spotify.", m: "Mit Anmeldung direkt – oder Links kopieren und einfügen." } ] },
  link: { t: "Link holen", s: [
    { a: "phone", p: "Playlist in der Musik-App öffnen." },
    { a: "share", p: "••• → Teilen → Link kopieren.", m: "Geteilte Playlists sind öffentlich – nur dann klappt's." },
    { a: "paste", p: "Hier einfügen, Pfeil drücken." },
    { a: "hundred", p: "Mehr als 100 Titel?", m: "Apple zeigt per Link nur 100. Dann die Datei nehmen.", act: { label: "So geht die Datei", tut: "file" } } ] },
  file: { t: "Datei exportieren", s: [
    { a: "macSelect", p: "Musik-App am Mac: Playlist anklicken.", m: "Unter Windows: iTunes." },
    { a: "macMenu", p: "Ablage › Mediathek › Playlist exportieren …" },
    { a: "xml", p: "Als XML sichern und hierher ziehen.", m: "Bleibt auf deinem Gerät. Am iPhone gibt's keinen Export." } ] },
  review: { t: "Die Zeichen", s: [
    { a: "marks", p: "✓ passt · ? lieber prüfen · ✕ fehlt.", m: "Live-, Remix- oder Akustik-Fassungen landen bei ?." },
    { a: "tap", p: "Treffer antippen, um zu tauschen.", m: "Oder selbst suchen. Häkchen weg = Titel weglassen." } ] },
  create: { t: "Direkt anlegen", s: [
    { a: "login", p: "Mit Spotify verbinden.", m: "Die Playlist landet in deinem Konto – nicht bei mir." },
    { a: "seats", p: "Spotify erlaubt nur 5 freigeschaltete Konten.", m: "Nicht dabei? Zugang anfragen – oder Links kopieren.", act: { label: "Zugang anfragen", fb: "access" } },
    { a: "yours", p: "Fertig: privat in deinem Spotify." } ] },
  copy: { t: "Links einfügen", s: [
    { a: "copyBtn", p: "Links kopieren.", m: "Geht ohne Anmeldung." },
    { a: "spotNew", p: "Spotify-App am Computer: neue Playlist.", m: "Am Handy geht Einfügen leider nicht." },
    { a: "keys", p: "In die Playlist klicken, einfügen." },
    { a: "filled", p: "Alle Titel sind drin." } ] },
  why: { t: "Nur in diese Richtung", s: [
    { a: "why", p: "Spotify lässt Playlists anlegen – Apple nur gegen Bezahlung.", m: "Apples Entwickler-Zugang (MusicKit) kostet. Kommt vielleicht später." } ] },
};
let tut = null, tutIdx = 0;
function openTut(id, at = 0) {
  const T = TUT[id]; if (!T) return;
  tut = T;
  $("tutTitle").textContent = tr(T.t);
  $("tutTrack").innerHTML = T.s.map((x, i) => {
    const art = typeof ART[x.a] === "function" ? ART[x.a]() : ART[x.a];
    const act = x.act ? `<div class="slide-act"><button type="button" class="chip" data-act="${i}">${esc(tr(x.act.label))}</button></div>` : "";
    return `<div class="slide" aria-hidden="true"><div class="art">${art}</div><p>${esc(tr(x.p))}${x.m ? `<small>${esc(tr(x.m))}</small>` : ""}</p>${act}</div>`;
  }).join("");
  $("tutDots").innerHTML = T.s.length > 1 ? T.s.map((_, i) => `<i data-i="${i}"></i>`).join("") : "";
  $("tutTrack").style.transition = "none";
  openDlg($("tutDlg"));
  goTut(at, false);
  requestAnimationFrame(() => requestAnimationFrame(() => ($("tutTrack").style.transition = "")));
}
function goTut(i, animate = true) {
  const n = tut.s.length, slides = $("tutTrack").children, view = $("tutView");
  tutIdx = Math.max(0, Math.min(n - 1, i));
  if (animate && !reduce()) { view.style.height = `${view.offsetHeight}px`; }
  [...slides].forEach((el, k) => { el.classList.toggle("on", k === tutIdx); el.setAttribute("aria-hidden", k !== tutIdx); });
  $("tutTrack").style.transform = `translateX(${-100 * tutIdx}%)`;
  $("tutDots").querySelectorAll("i").forEach((d, k) => d.classList.toggle("on", k === tutIdx));
  $("tutPrev").disabled = tutIdx === 0;
  $("tutNextLabel").textContent = tr(tutIdx === n - 1 ? "Fertig" : "Weiter");
  const h = slides[tutIdx].offsetHeight;
  if (animate && !reduce()) requestAnimationFrame(() => { view.style.height = `${h}px`; });
  else view.style.height = `${h}px`;
}
document.addEventListener("click", (e) => { const b = e.target.closest("[data-tut]"); if (b) { e.preventDefault(); openTut(b.dataset.tut); } });
$("tutNext").onclick = () => (tutIdx >= tut.s.length - 1 ? closeDlg($("tutDlg")) : goTut(tutIdx + 1));
$("tutPrev").onclick = () => goTut(tutIdx - 1);
$("tutDots").addEventListener("click", (e) => { const d = e.target.closest("[data-i]"); if (d) goTut(Number(d.dataset.i)); });
$("tutTrack").addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]"); if (!b) return;
  const a = tut.s[Number(b.dataset.act)].act;
  closeDlg($("tutDlg"));
  setTimeout(() => (a.fb ? openFeedback(a.fb) : openTut(a.tut)), reduce() ? 0 : 260);
});
$("tutDlg").addEventListener("keydown", (e) => { if (e.key === "ArrowRight") goTut(tutIdx + 1); if (e.key === "ArrowLeft") goTut(tutIdx - 1); });
// Wischen am Handy
let tx = null;
$("tutView").addEventListener("touchstart", (e) => (tx = e.touches[0].clientX), { passive: true });
$("tutView").addEventListener("touchend", (e) => { if (tx == null) return; const d = e.changedTouches[0].clientX - tx; tx = null; if (Math.abs(d) > 40) goTut(tutIdx + (d < 0 ? 1 : -1)); });

/* ------------------------------------------------------------------ Fehler melden / Idee / Zugang (Web3Forms, wie im Vorleser) */
// Formulardaten statt JSON: „einfache“ CORS-Anfrage ohne Preflight (den blockt Web3Forms). Der Key darf im Code stehen –
// er sendet nur an Simons hinterlegte Adresse, die selbst nirgends steht.
const FB = { key: "b8bf57d6-9254-472a-8d37-72aac7141ccd", endpoint: "https://api.web3forms.com/submit", limit: 3, window: 3600e3 };
const KIND = {
  bug: { title: "Fehler melden", word: "Fehler", ph: "Was stimmt nicht oder funktioniert nicht? Wenn es um einen bestimmten Titel geht, nenn ihn kurz." },
  idea: { title: "Idee vorschlagen", word: "Idee", ph: "Was würde die Seite für dich nützlicher machen?" },
  access: { title: "Zugang anfragen", word: "Zugang", ph: "Kurz, wer du bist – Simon schaltet Konten von Hand frei (Spotify erlaubt höchstens 5)." },
};
let fbKind = "bug";
let version = "";
const fbRecent = () => { try { return JSON.parse(localStorage.getItem("pt-feedback") || "[]").filter((t) => Date.now() - t < FB.window); } catch { return []; } };
function fbContext() {
  const c = S ? counts() : null;
  return [`${tr("Projekt")}: Playlist-Transfer ${version}`, `${tr("Seite")}: ${location.origin}${location.pathname}`,
    `${tr("Schritt")}: ${S ? (S.done ? 3 : 2) : 1}${S ? ` · ${S.pl.source === "file" ? tr("Datei") : "Link"} · ${tr("{n} Titel", { n: c.all })} (${c.sure} ✓ · ${c.review} ? · ${c.missing} ✕)` : ""}`,
    `Spotify: ${me.user ? tr("verbunden") : tr("nicht verbunden")}`,
    `Browser: ${navigator.userAgent}`, `${tr("Sprache")}: ${navigator.language}`, `${tr("Fenster")}: ${innerWidth}×${innerHeight}`].join("\n");
}
function fbBanner(text) { if (text) $("fbBannerText").textContent = text; showWrap($("fbBanner"), !!text); }
function fbSetKind(kind) {
  fbKind = kind;
  const k = KIND[kind];
  setSeg($("fbKind"), $("fbKind").querySelector(`[data-kind="${kind}"]`));
  $("fbTitle").textContent = tr(k.title);
  $("fbMsg").placeholder = tr(k.ph);
  $("fbMail").placeholder = tr(kind === "access" ? "E-Mail deines Spotify-Kontos" : "E-Mail (optional, für eine Antwort)");
}
function fbCheckLimit() {
  const r = fbRecent(), d = $("fbDlg");
  if (r.length < FB.limit) { d.classList.remove("blocked"); if (d.dataset.banner === "limit") { fbBanner(""); delete d.dataset.banner; } return false; }
  const at = new Date(Math.min(...r) + FB.window).toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit" });
  d.classList.add("blocked"); d.dataset.banner = "limit";
  fbBanner(tr("Du hast in der letzten Stunde schon {n} Nachrichten geschickt. Ab {t} Uhr geht wieder eine – dein Text bleibt hier.", { n: FB.limit, t: at }));
  return true;
}
function openFeedback(kind) {
  const d = $("fbDlg");
  d.classList.remove("sent", "sending");
  $("fbStatus").textContent = "";
  delete d.dataset.banner; fbBanner("");
  $("fbCtx").textContent = fbContext();
  openDlg(d);
  initSeg($("fbKind"));
  fbSetKind(kind);
  fbCheckLimit();
  setTimeout(() => $(kind === "access" ? "fbMail" : "fbMsg").focus(), 30);
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-feedback]");
  if (!b) return;
  e.preventDefault();
  openFeedback(b.dataset.feedback in KIND ? b.dataset.feedback : "bug");
});
$("fbKind").querySelectorAll("button").forEach((b) => (b.onclick = () => fbSetKind(b.dataset.kind)));
$("fbForm").onsubmit = async (e) => {
  e.preventDefault();
  const msg = $("fbMsg").value.trim(), mail = $("fbMail").value.trim(), d = $("fbDlg");
  if (fbKind === "access" && !mail) { $("fbStatus").textContent = tr("Ohne E-Mail-Adresse kann Simon dein Konto nicht freischalten."); return $("fbMail").focus(); }
  if (fbKind !== "access" && msg.length < 5) { $("fbStatus").textContent = tr("Bitte schreib ein paar Worte."); return $("fbMsg").focus(); }
  if (mail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) { $("fbStatus").textContent = tr("Die E-Mail-Adresse sieht nicht richtig aus."); return $("fbMail").focus(); }
  if (fbCheckLimit()) return;
  const word = KIND[fbKind].word;
  const fields = {
    access_key: FB.key, botcheck: $("fbBot").checked ? "true" : "",
    subject: `Playlist-Transfer: ${word}`, from_name: "Playlist-Transfer",
    message: msg || "(ohne Text)", Art: word, [fbKind === "access" ? "Spotify-Konto (E-Mail)" : "Antwort an"]: mail || "(keine Angabe)",
    "Technische Infos": $("fbTech").checked ? fbContext() : "(nicht mitgeschickt)",
    ...(mail ? { email: mail, replyto: mail } : {}),
  };
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  d.classList.add("sending");
  $("fbStatus").textContent = tr("Wird gesendet …");
  try {
    const r = await fetch(FB.endpoint, { method: "POST", headers: { Accept: "application/json" }, body: form });
    const res = await r.json().catch(() => ({}));
    if (!r.ok || !res.success) throw new Error(res.message || r.status);
    try { localStorage.setItem("pt-feedback", JSON.stringify([...fbRecent(), Date.now()])); } catch {}
    $("fbStatus").textContent = ""; fbBanner(""); delete d.dataset.banner;
    $("fbMsg").value = "";
    d.classList.add("sent");
    setTimeout(() => { if (d.open && d.classList.contains("sent")) closeDlg(d); }, 2200);
  } catch {
    $("fbStatus").textContent = "";
    d.dataset.banner = "error";
    fbBanner(tr(navigator.onLine ? "Senden hat nicht geklappt – bitte gleich noch einmal versuchen. Dein Text ist noch da." : "Du bist offline – bitte versuch es wieder, wenn du online bist."));
  } finally { d.classList.remove("sending"); }
};

/* ------------------------------------------------------------------ Besuchszähler (GoatCounter, ohne Cookies) */
function loadCounter() {
  if (/^(localhost|127\.|192\.168\.|homeserver)/.test(location.hostname)) return;
  const sc = document.createElement("script");
  sc.async = true; sc.src = "/c/count.js"; sc.dataset.goatcounter = "/c/count";
  document.head.appendChild(sc);
}

/* ------------------------------------------------------------------ Start */
applyI18n();
document.querySelectorAll(".seg").forEach(initSeg);
addEventListener("resize", () => document.querySelectorAll(".seg").forEach(placePill));
document.fonts?.ready.then(() => document.querySelectorAll(".seg").forEach(initSeg));
fetch("version.json", { cache: "no-store" }).then((r) => r.json()).then((v) => {
  version = v.commit; $("version").textContent = tr("Version {v} · {d}", { v: v.commit, d: v.date });
}).catch(() => {});
loginFeedback();
const saved = restore();
loadMe().then(() => {
  if (saved?.pl) {
    S = saved;
    render(false);
    if (!S.res.every(Boolean)) runMatch();
  }
});
loadCounter();
