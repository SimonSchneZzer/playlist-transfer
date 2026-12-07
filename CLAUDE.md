# Playlist-Transfer – Hinweise für AI-Assistenten

Übergreifende Regeln: `../CLAUDE.md`. Läuft auf **simon.schnetzer.at/playlist-transfer/** (Caddy `handle_path` → `playlist-web:8080`).
**Nur Apple Music → Spotify** (Simon 07.12.2026): Playlists in Apple Music anlegen geht nur mit MusicKit = kostenpflichtiges
Apple Developer Program. Die Seite sagt das offen („Warum nur in diese Richtung?“). Gegenrichtung erst, wenn Simon zahlt –
dann auch Apple-API statt Seiten-Lesen (ISRC, >100 Titel).

- **Aufbau:** Node 22 ohne npm-Pakete, ohne Datenbank. `server/server.mjs` (Routen, Sitzungen im Speicher, Missbrauchsgrenzen),
  `apple.mjs` (Link lesen), `match.mjs` (Bewertung), `spotify.mjs` (API), `notify.mjs` (ntfy, JS-Kopie von
  `homeserver-dashboard/server/notify.py`), `stats.mjs` (Tageszähler fürs Dashboard). Oberfläche `site/` (ES-Module, kein Build).
- **Apple per Link:** eingebettete Daten `serialized-server-data` der öffentlichen Seite; **nur die ersten 100 Titel** (geprüft
  07.12.2026), Gesamtzahl aus der Fußzeile → Hinweis auf Datei. Apples eigenen Web-Token NICHT benutzen (AGB).
  Bricht die Struktur → ntfy „Fehler“ + täglicher Test `Apple-Link lesbar`; Fixture `tests/fixtures/apple-playlist.html` nachziehen.
- **Datei:** XML/Text/M3U aus der Musik-App, nur im Browser (`site/importfile.js`), nie hochladen.
- **Abgleich:** keine ISRC verfügbar → Titel/Künstler/Dauer/Album. Lieber „prüfen“ als falsch „sicher“; falscher Hauptkünstler
  nie vorausgewählt; Live/Remix/Akustik … = andere Aufnahme. Schwellen `SURE`/`MAYBE` in `match.mjs`, Tests in `tests/test_core.mjs`.
- **Spotify (Development Mode, Stand 2026):** max. 5 freigeschaltete Konten (Dashboard → User Management), Besitzer braucht
  Premium, Suche `limit` ≤ 10, `POST /me/playlists` + `POST /playlists/{id}/items` (alte Pfade entfernt), Kontingent je
  Entwicklerkonto (`QUOTA_EXCEEDED` → ntfy „Warnung“). Nicht freigeschaltetes Konto → `/me` 403 → Seite bietet „Zugang anfragen“
  (Formular mit Spotify-Mail) + ntfy „Hinweis“. Redirect-URI exakt `https://simon.schnetzer.at/playlist-transfer/callback`
  (lokal `http://127.0.0.1:8787/callback`). Suche ohne Anmeldung über App-Token, pro IP 600 Titel/h, gesamt 4000/h.
- **Datenschutz:** Tokens nur im Speicher (2 h Leerlauf), Cookies `pt_sid`/`pt_oauth` (HttpOnly), Zustand im sessionStorage,
  Zähler ohne Inhalte. Neue Datenerhebung → `/legal` im Portfolio (Abschnitt „Playlist Transfer“) mitziehen.
- **UI (Simon 07.12.2026):** immer schwarz (keine helle Variante), Neon-Pink = Apple, Neon-Grün = Spotify, große plakative
  Schrift, **so wenig Text wie möglich** – Erklärungen nur auf Anfrage über „?“-Knöpfe, die ein **Bild-Tutorial** öffnen
  (`TUT`/`ART` in `app.js`, Folien gleiten, Illustration in reinem CSS animiert einmal). Neue Funktion → eigenes Tutorial.
  Farben nur über `:root`. Bewegung einmal, nichts springt, Dialoge weich auf/zu (`openDlg`/`closeDlg`), reduced-motion.
  Sprache nach System: Deutsch im Code, Englisch in `site/i18n.js` (Test findet Lücken, auch in TUT).
  Optik mit Playwright WebKit prüfen (de/en, 1280 + 390 px) – Spotify dafür im Scratchpad per `node --import` attrappen, nie im Repo.
- **Zwei Wege nach Spotify:** freigeschaltete Konten legen per Anmeldung direkt an (in IHREM Konto); alle anderen
  „Links kopieren“ → Spotify-Desktop-App, leere Playlist, ⌘V/Strg+V (am Handy geht Einfügen nicht).
- **Server:** Klon `~/playlist-transfer/repo`, Laufzeit `~/playlist-transfer/{app,data,config.env}`, `ops/deploy.sh` (Auto-Deploy).
  Schlüssel nur in `config.env`. Dashboard `#/playlist`, Tests in `checks.py` (Seite, Apple-Link, Spotify-Suche).
- Tests: `npm test` (Parser, Abgleich, Datei-Import, fehlende Übersetzungen). Lokal: `.env` aus `.env.example`, `npm start`.
