# Filmquiz

Filme anhand knapper Beschreibungen erraten. Kein Build, kein eigener Server.

- **Hosten:** Settings → Pages → „Deploy from a branch“ → `main` / `(root)` → Save
- **Filme ändern:** Liste `FILME` oben im Skript in `index.html` bearbeiten
- **Spielstände** liegen im Browser (localStorage) des Geräts, auf dem gespielt wird
- **Zusammen spielen:** „Einladen“ öffnet einen Raum mit QR-Code. Das Gerät mit dem Raum hält Spiel und Punkte und muss offen bleiben. Die Verbindung vermittelt der öffentliche PeerJS-Server.
- **Gültige Antworten ergänzen:** Liste `AUCH_RICHTIG` in `antworten.js`
