# Terminal (SSH)

Status: active
Last verified: 2026-12-06
Confidence: high

## Zweck

Web-basiertes SSH-Terminal im Browser.

## Kontext

Ermöglicht SSH-Verbindungen direkt über die ShieldPM Web-UI.

## Wichtige Dateien

- `backend/internal/terminal.js` — WebSocket-, SSH-Verbindung und Host-Key-Prüfung
- `backend/lib/terminal-host-key.js` — Normalisierung und Vergleich der SHA-256-Fingerprints
- `backend/lib/host-input.js` — Private-/DNS-Policy für `terminal_host`
- `backend/migrations/20261206090000_add_terminal_host_key.js` — Pin-Spalte
- `rootfs/html/terminal/index.html` — ausgelieferte eigenständige Terminal-Seite mit lokal gebündeltem xterm.js

## Verhalten

- WebSocket-basierte Verbindung zwischen Browser und Backend
- Backend verbindet sich via `ssh2` zum Zielhost
- Terminal-Emulation in der statischen HTML-Seite; Skripte und CSS kommen aus
  `/vendor/` (kein CDN-Abruf zur Laufzeit).

Terminal-Hosts werden über die regulären Proxy-Host-Routen mit `forward_scheme: "terminal"` verwaltet. Ein eigenständiger REST-Bereich `terminal-hosts` und eigene `terminal_hosts`-Capabilities existieren nicht; veraltete, unreferenzierte Schemadateien dafür wurden entfernt.

## Abhängigkeiten

- `ssh2` — SSH-Client und Host-Key-Verifikation (`hostHash: "sha256"`)
- `ws` — WebSocket-Server
- `@xterm/*` — lokal gebündelte Terminal-Emulation

### Zugriff und Verbindungsgrenzen

Nginx setzt für den Terminal-WebSocket einen hostgebundenen HMAC-Token im internen Header `X-ShieldPM-Terminal-Token`. `backend/lib/terminal-access.js` leitet ihn mit Kontexttrennung aus dem vorhandenen persistenten Verschlüsselungsschlüssel ab; der Schlüssel selbst wird nicht übertragen. Nginx überschreibt einen gleichnamigen Client-Header. Der Backend-WebSocket akzeptiert nur gültige Tokens und aktivierte, nicht gelöschte Terminal-Hosts, bevor er SSH-Zugangsdaten liest. Direkte WebSocket-Verbindungen zur Verwaltungs-API umgehen dadurch nicht mehr die Zugriffskontrolle des veröffentlichten Hosts.

Die `/ws`-Location erbt die Basic-Auth- und OIDC-Zugriffskontrolle des Hosts; eine Sonderausnahme für WebSockets ist nicht vorgesehen. Ein Terminal ohne konfigurierte Zugriffskontrolle bleibt entsprechend seiner Host-Konfiguration öffentlich erreichbar.

WebSocket-Nachrichten sind auf 64 KiB begrenzt. Resize-Nachrichten erlauben nur ganzzahlige Dimensionen zwischen 1 und 1000; `ssh2.setWindow()` erhält zuerst Zeilen, dann Spalten. Fehler beim Entschlüsseln der SSH-Zugangsdaten werden innerhalb der Verbindungsfehlerbehandlung abgefangen.

### SSH-Host-Key-Pinning (TOFU)

Beim ersten erfolgreichen Handshake akzeptiert ShieldPM den Server-Key nur, wenn
der SHA-256-Fingerprint zuvor in `proxy_host.terminal_host_key` gespeichert
werden konnte. Der Wert hat die Form `sha256:<hex>`; die Speicherung erfolgt
bedingt (`WHERE terminal_host_key IS NULL`), damit parallele Erstverbindungen
sich auf einen Key einigen. Jede spätere Verbindung übergibt `hostHash:
"sha256"` und einen `hostVerifier`; ein abweichender Key beendet den Handshake,
schreibt `terminal.host_key_mismatch` ins Audit-Log und liefert eine klare
Fehlermeldung. Der Pin bleibt dabei erhalten.

Bestehende Hosts ohne Pin führen beim nächsten Connect TOFU aus. Die Session
wird erst nach erfolgreicher Speicherung freigegeben; ein Speicherfehler
verhindert die Verbindung. Der Pin ist read-only in der Host-Antwort sichtbar
(`terminal_host_key`) und nicht über POST/PUT, GitOps-Import oder
Revision-Restore schreibbar.

Ein berechtigter Nutzer mit `proxy_hosts:update` für den Host kann die Bindung
über `POST /api/nginx/proxy-hosts/{hostID}/terminal/host-key/reset` löschen.
Der Reset wird als `terminal.host_key_reset` auditiert; die nächste Verbindung
pinnt den neuen Key. Der Endpunkt ist in `backend/schema/swagger.json`
dokumentiert.

### Ziel-Policy

`terminal_host` verwendet dieselbe Grenze wie andere Upstreams: Nicht-Admins
dürfen nur öffentliche Ziele ohne Loopback-, Link-Local-, Private-, CGNAT- oder
Metadata-Bereich verwenden. Die Prüfung läuft beim Anlegen/Ändern in
`validateProxyHostFields` und erneut beim Verbindungsaufbau; bei Delegierten
wird die erste validierte öffentliche Adresse direkt an `ssh2` übergeben, damit
eine DNS-Änderung nach der Prüfung nicht umleitet. Administratoren behalten
private Ziele und lokale Namen. Maßgeblich ist die Rolle des Host-Owners; ein
delegierter Owner kann keinen privaten Terminal-Zielhost öffnen.

### Abbruch und frühe Browser-Ereignisse

WebSocket-Fehler und Schließen-Ereignisse werden bereits vor der asynchronen Host-Abfrage registriert. Trennt sich der Browser während dieser Abfrage, wird danach keine verwaiste SSH-Verbindung eröffnet. Auch während SSH-Handshake und Shell-Erzeugung bleibt der Abbruchzustand maßgeblich.

Frühe gültige Resize-Ereignisse werden bis zur Shell-Erzeugung gespeichert und anschließend angewendet. Fehler der Shell-Streams und WebSocket-Protokollfehler werden behandelt, statt als unbehandelte EventEmitter-Fehler den Backend-Prozess zu beenden.

### Wiederholte Initialisierung

Der Terminal-Service registriert pro HTTP-Server nur einen Upgrade-Listener und einen WebSocket-Server. Wiederholt die Backend-Startsequenz die Initialisierung, bleibt die vorhandene Instanz erhalten; doppelte WebSocket-Upgrades werden dadurch vermieden.

## Offene Fragen

- TODO: Ein periodischer Host-Key-Abgleich (bekannter Fingerprint außerhalb der
  DB) ist nicht umgesetzt; TOFU bleibt die Vertrauensbasis.
- TODO: Ein UI-Knopf für den Reset fehlt; der dokumentierte API-Flow ist der
  unterstützte Weg.

## Verwandte Seiten

- [Entscheidung: Host-Key-Pinning](../../decisions/2026-12-06-terminal-hostkey-pinning.md)
- [Sicherheit](../../security/overview.md)
- [Modulübersicht](./README.md)
