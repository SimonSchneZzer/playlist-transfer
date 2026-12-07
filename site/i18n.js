// Sprache nach Systemeinstellung: Deutsch im Code (Schlüssel = deutscher Text), Englisch hier.
// tr("…", {n}) setzt {n} ein. HTML: data-t (Text), data-t-html (Schlüssel für HTML-Block), data-tip (Tooltip, wird beim Zeigen übersetzt).
// Neuer Text → hier eintragen; `node --test tests/` findet Lücken.
export const LANG = (navigator.language || "de").toLowerCase().startsWith("de") ? "de" : "en";
export const LOC = LANG === "de" ? "de-AT" : "en-GB";

export const EN = {
  "Abbrechen": "Cancel",
  "Abmelden": "Sign out",
  "Alle Titel": "All tracks",
  "Als Spotify-Playlist anlegen": "Create as a Spotify playlist",
  "Als XML sichern": "Save as XML",
  "Am iPhone gibt es keinen Export – dort bitte den Link nehmen.": "There is no export on iPhone – please use the link there.",
  "Andere Playlist": "Other playlist",
  "Anderen Treffer wählen": "Choose another match",
  "Anmeldung abgebrochen.": "Sign-in cancelled.",
  "Apple Music hat nicht geantwortet. Bitte gleich noch einmal versuchen.": "Apple Music didn't respond. Please try again in a moment.",
  "Apple gibt per Link nur die ersten {n} von {t} Titeln heraus. Für alle Titel: die Playlist in der Musik-App als Datei exportieren und hier einlesen.":
    "Via link, Apple only hands out the first {n} of {t} tracks. For all tracks: export the playlist from the Music app as a file and load it here.",
  "Apple hat die Seite umgebaut, der Link lässt sich gerade nicht lesen. Die Datei aus der Musik-App geht weiterhin. Simon ist schon informiert.":
    "Apple changed its page, links can't be read right now. Files from the Music app still work. Simon has been notified.",
  "Apple-Music-Playlist einlesen": "Load an Apple Music playlist",
  "Bitte noch einmal mit Spotify verbinden.": "Please connect to Spotify again.",
  "Bitte prüfen – Treffer unsicher": "Please check – uncertain match",
  "Bitte schreib ein paar Worte.": "Please write a few words.",
  "Danke – ist angekommen!": "Thanks – it arrived!",
  "Das hat nicht geklappt – bitte noch einmal versuchen.": "That didn't work – please try again.",
  "Das ist ein Album-Link. Hier gehen nur Playlists.": "That's an album link. Only playlists work here.",
  "Das sieht nicht nach einem Link zu einer Apple-Music-Playlist aus. Er beginnt mit https://music.apple.com/…/playlist/…":
    "That doesn't look like a link to an Apple Music playlist. It starts with https://music.apple.com/…/playlist/…",
  "Datei": "File",
  "Datei auswählen": "Choose a file",
  "Datei nehmen": "Use a file",
  "Datenschutz": "Privacy",
  "Dein Spotify-Konto ist noch nicht freigeschaltet. Spotify erlaubt kleinen Apps nur <b>5 freigeschaltete Konten</b> – der Abgleich geht trotzdem, nur das Anlegen nicht.":
    "Your Spotify account hasn't been approved yet. Spotify only allows small apps <b>5 approved accounts</b> – matching still works, only creating the playlist doesn't.",
  "Deine E-Mail (optional, nur wenn du eine Antwort möchtest)": "Your e-mail (optional, only if you want a reply)",
  "Deine Nachricht": "Your message",
  "Die Anmeldung bei Spotify hat nicht geklappt. Bitte noch einmal versuchen.": "Signing in to Spotify didn't work. Please try again.",
  "Die Datei ist zu groß.": "The file is too large.",
  "Die E-Mail-Adresse sieht nicht richtig aus.": "The e-mail address doesn't look right.",
  "Die Verbindung zu Spotify ist gerade gestört. Simon ist informiert.": "The connection to Spotify is disrupted right now. Simon has been notified.",
  "Die Verbindung zu Spotify ist noch nicht eingerichtet.": "The connection to Spotify isn't set up yet.",
  "Diese Datei kann ich nicht lesen. Bitte in der Musik-App als XML oder Text exportieren.": "I can't read this file. Please export it from the Music app as XML or text.",
  "Diese Playlist gibt es nicht (mehr) – oder sie ist nicht öffentlich geteilt.": "This playlist doesn't exist (anymore) – or it isn't shared publicly.",
  "Du bist offline – bitte versuch es wieder, wenn du online bist.": "You're offline – please try again once you're online.",
  "Du hast in der letzten Stunde schon {n} Nachrichten geschickt. Ab {t} Uhr geht wieder eine – dein Text bleibt hier.":
    "You've already sent {n} messages in the last hour. You can send another one at {t} – your text stays here.",
  "E-Mail-Adresse deines Spotify-Kontos (nötig zum Freischalten)": "E-mail address of your Spotify account (needed for approval)",
  "Einlesen": "Load",
  "Exportieren": "Export",
  "Falls sich das ändert, kommt die Gegenrichtung dazu.": "If that changes, the other direction will be added.",
  "Fehler": "Bug",
  "Fehler melden": "Report a bug",
  "Fenster": "Window",
  "Format „XML“ wählen (Text geht auch) und die Datei hier hineinziehen.": "Choose the “XML” format (text works too) and drag the file in here.",
  "Gerade sehr viele Anfragen – bitte in ein paar Minuten weitermachen.": "Lots of requests right now – please continue in a few minutes.",
  "Idee": "Idea",
  "Idee vorschlagen": "Suggest an idea",
  "In Spotify anhören": "Listen on Spotify",
  "In Spotify öffnen": "Open in Spotify",
  "In der Musik-App am Mac (oder iTunes unter Windows) links die Playlist anklicken.": "In the Music app on a Mac (or iTunes on Windows), click the playlist in the sidebar.",
  "In der Playlist stehen keine Titel – oder sie ist nicht öffentlich geteilt.": "The playlist has no tracks – or it isn't shared publicly.",
  "Keine Titel in dieser Ansicht.": "No tracks in this view.",
  "Keine Treffer. Versuch es mit weniger Wörtern.": "No matches. Try fewer words.",
  "Kopiert": "Copied",
  "Kurz, wer du bist – Simon schaltet Konten von Hand frei (Spotify erlaubt höchstens 5).": "Briefly, who you are – Simon approves accounts by hand (Spotify allows at most 5).",
  "Link": "Link",
  "Liste kopieren": "Copy list",
  "Mit Spotify verbinden": "Connect to Spotify",
  "Mit Spotify verbunden.": "Connected to Spotify.",
  "Name der neuen Playlist": "Name of the new playlist",
  "Nicht gefunden": "Not found",
  "Nicht übertragen ({n})": "Not transferred ({n})",
  "Nichts gefunden – selbst suchen": "Nothing found – search yourself",
  "Noch einmal": "Try again",
  "Ohne E-Mail-Adresse kann Simon dein Konto nicht freischalten.": "Without an e-mail address Simon can't approve your account.",
  "Ohne diesen Titel": "Without this track",
  "Playlist aus der Musik-App exportieren": "Export a playlist from the Music app",
  "Playlist auswählen": "Select the playlist",
  "Projekt": "Project",
  "Prüfen": "Review",
  "Schritt": "Step",
  "Seite": "Page",
  "Senden": "Send",
  "Senden hat nicht geklappt – bitte gleich noch einmal versuchen. Dein Text ist noch da.": "Sending didn't work – please try again in a moment. Your text is still here.",
  "Sicher gefunden": "Confident match",
  "Simon Schnetzer": "Simon Schnetzer",
  "So exportierst du eine Playlist": "How to export a playlist",
  "Spotify erlaubt das Anlegen nur für freigeschaltete Konten (höchstens 5).": "Spotify only allows approved accounts (at most 5) to create playlists here.",
  "Spotify hat das abgelehnt. Ist dein Konto freigeschaltet?": "Spotify refused. Is your account approved?",
  "Spotify ist gerade ausgelastet. Bitte gleich noch einmal versuchen.": "Spotify is busy right now. Please try again in a moment.",
  "Spotify lässt gerade keine weiteren Anfragen zu (Tageskontingent). Bitte später weitermachen.": "Spotify isn't accepting more requests right now (daily quota). Please continue later.",
  "Spotify noch nicht eingerichtet": "Spotify not set up yet",
  "Spotify verlangt für die Suche eine Anmeldung.": "Spotify requires you to sign in to search.",
  "Sprache": "Language",
  "Suche auf Spotify … {n} von {t}": "Searching Spotify … {n} of {t}",
  "Suche …": "Searching …",
  "Suchen": "Search",
  "Technische Infos mitschicken": "Include technical info",
  "Version {v} · {d}": "Version {v} · {d}",
  "Von dir gewählt": "Chosen by you",
  "Warum nur Apple Music → Spotify?": "Why only Apple Music → Spotify?",
  "Warum nur in diese Richtung?": "Why only this direction?",
  "Was stimmt nicht oder funktioniert nicht? Wenn es um einen bestimmten Titel geht, nenn ihn kurz.": "What's wrong or not working? If it's about a specific track, name it briefly.",
  "Was würde die Seite für dich nützlicher machen?": "What would make this page more useful for you?",
  "Weiter suchen": "Continue searching",
  "Wird als private Playlist in deinem Konto „{u}“ angelegt.": "Will be created as a private playlist in your account “{u}”.",
  "Wird gesendet …": "Sending …",
  "Wird gesucht …": "Searching …",
  "XML, Text oder M3U aus der Musik-App · bleibt auf deinem Gerät": "XML, text or M3U from the Music app · stays on your device",
  "Zugang": "Access",
  "Zugang anfragen": "Request access",
  "aus Datei": "from file",
  "lesen: öffentlicher Link": "read: public link",
  "nicht verbunden": "not connected",
  "oder hierher ziehen": "or drag it here",
  "schreiben: nur mit Bezahl-Zugang": "write: paid access only",
  "schreiben: offizielle API": "write: official API",
  "verbunden": "connected",
  "von {c}": "by {c}",
  "{n} Titel": "{n} tracks",
  "{n} Titel bleiben weg.": "{n} tracks will be left out.",
  "{n} Titel übertragen": "Transfer {n} tracks",
  "{n} Titel übertragen.": "{n} tracks transferred.",
  "{n} von {t} ausgewählt": "{n} of {t} selected",
  "Übereinstimmung {p} %": "Match {p} %",
  "Übertragen": "Transfer",
  "„{p}“ ist in Spotify": "“{p}” is in Spotify",
};

// HTML-Blöcke (data-t-html): Schlüssel → englisches HTML
export const EN_HTML = {
  linkhint: "In the Music app: open the playlist → <b>Share</b> → <b>Copy Link</b>. The playlist has to be shared publicly. Via link, Apple reveals at most <b>100 tracks</b> – use the file for longer playlists.",
  footnote: "Only title, artist, album and duration go to Spotify for the search. No database, no accounts on my side.",
  whytext: "A web app can only <b>create</b> a playlist in Apple Music through Apple's developer interface (MusicKit) – and that requires the paid Apple Developer Program. Spotify, on the other hand, lets small projects create playlists too. That's why this only works in one direction.",
  howmenu: "Menu <span class=\"kbd\">File</span> › <span class=\"kbd\">Library</span> › <span class=\"kbd\">Export Playlist …</span>",
  fbnote: "Sent as an e-mail to Simon via Web3Forms. Your browser only remembers when you last sent something (against double sending). Details: <a href=\"/legal\" target=\"_blank\" rel=\"noopener\">Privacy</a>",
};

export function tr(key, vars) {
  let s = LANG === "de" ? key : EN[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, v);
  return s;
}

export function applyI18n(root = document) {
  document.documentElement.lang = LANG;
  if (LANG === "de") return;
  root.querySelectorAll("[data-t]").forEach((el) => { const v = EN[el.dataset.t]; if (v) el.textContent = v; });
  root.querySelectorAll("[data-t-html]").forEach((el) => { const v = EN_HTML[el.dataset.tHtml]; if (v) el.innerHTML = v; });
  root.querySelectorAll("[aria-label]").forEach((el) => { const v = EN[el.getAttribute("aria-label")]; if (v) el.setAttribute("aria-label", v); });
  const extra = { "Schließen": "Close", "Quelle": "Source", "Filter": "Filter", "Art": "Type", "Schritte": "Steps",
    "Link zur Apple-Music-Playlist": "Link to the Apple Music playlist", "Auf Spotify suchen": "Search Spotify" };
  root.querySelectorAll("[aria-label]").forEach((el) => { const v = extra[el.getAttribute("aria-label")]; if (v) el.setAttribute("aria-label", v); });
  document.title = "Playlist Transfer · Apple Music → Spotify";
}
