# Playlist-Transfer

Apple-Music-Playlist → private Spotify-Playlist. Läuft auf https://simon.schnetzer.at/playlist-transfer/

1. **Einlesen:** öffentlichen music.apple.com-Link einfügen (bis 100 Titel) oder die Playlist aus der Musik-App als
   XML/Text exportieren und hineinziehen (beliebig lang, bleibt im Browser).
2. **Prüfen:** jeder Titel wird auf Spotify gesucht und bewertet (Titel, Künstler, Dauer, Album) – sicher, prüfen oder
   nicht gefunden; Treffer lassen sich tauschen oder selbst suchen.
3. **Übertragen:** mit Spotify anmelden, private Playlist wird in der Original-Reihenfolge angelegt.

Nur in diese Richtung: Playlists in Apple Music anlegen geht nur über Apples kostenpflichtiges Entwicklerprogramm.

## Entwickeln

```sh
cp .env.example .env     # Spotify Client-ID/Secret eintragen, Redirect URI http://127.0.0.1:8787/callback
npm start                # http://127.0.0.1:8787
npm test
```

Node ≥ 22, keine Abhängigkeiten. Betrieb: `ops/` (Docker, Deploy-Skript), Hinweise in `CLAUDE.md`.
