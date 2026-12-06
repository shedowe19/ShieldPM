# ADR: SSH-Host-Key-Pinning für Terminal-Ziele

Status: active
Last verified: 2026-12-06
Confidence: high

## Zweck

Dokumentiert die TOFU-Bindung des SSH-Server-Keys und die Zugriffspolicy für
`terminal_host` (Audit SEC-05).

## Titel

`2026-12-06 terminal-hostkey-pinning`

## Status

Seitenstatus: `active`
ADR-Zustand: accepted (Branch `fix/security-terminal-hostkey`, gestapelt auf
`fix/security-hotfix-integration`, nicht gepusht/gemergt)

## Kontext

`backend/internal/terminal.js` übergab `ssh2` weder `hostHash` noch
`hostVerifier`; ssh2 akzeptiert dann jeden Host-Key. Ein MITM zwischen ShieldPM
und dem SSH-Ziel konnte die Sitzung übernehmen und gespeicherte Zugangsdaten
bzw. Tippeingaben abgreifen. Gleichzeitig prüfte `validateProxyHostFields` nur
`forward_host`, nicht das tatsächlich verwendete `terminal_host`. Ein
delegierter Nutzer konnte damit interne SSH-Ziele erreichen, obwohl die
Upstream-Grenze aus SEC-02 für andere Host-Typen gilt.

## Entscheidung

1. **TOFU mit persistiertem SHA-256-Fingerprint.** Beim ersten erfolgreichen
   Handshake wird der von ssh2 gelieferte Digest als `sha256:<hex>` in der neuen,
   ausschließlich service-geschriebenen Spalte `proxy_host.terminal_host_key`
   gespeichert. Die Speicherung erfolgt bedingt auf `NULL`, damit parallele
   Erstverbindungen nicht zwei Keys akzeptieren. Erst nach erfolgreichem
   Speichern wird der Handshake fortgesetzt.
2. **Strikte Prüfung späterer Verbindungen.** `hostHash: "sha256"` plus
   `hostVerifier` vergleicht den präsentierten Key mit dem Pin. Abweichungen
   brechen ab, schreiben `terminal.host_key_mismatch` und nennen den
   Reset-Endpunkt in der Fehlermeldung.
3. **Expliziter Reset statt Auto-Update.** `POST
   /api/nginx/proxy-hosts/{hostID}/terminal/host-key/reset` löscht den Pin nur
   nach `proxy_hosts:update` für den Host und auditiert
   `terminal.host_key_reset`. Die nächste Verbindung pinnt den neuen Key.
4. **Kein Schreibpfad über Host-Schemas.** `terminal_host_key` ist read-only in
   der Antwort und nicht in POST/PUT, GitOps-Import oder Revision-Restore
   enthalten. Nur der Terminal-Service und der Reset-Endpunkt schreiben die
   Spalte.
5. **Ziel-Policy an beiden Grenzen.** `validateProxyHostFields` prüft
   `terminal_host` mit `validateUpstreamHost` und dem Admin-Kontext. Beim
   Verbindungsaufbau wird derselbe Resolver erneut ausgeführt; für Delegierte
   wird die erste validierte öffentliche Adresse an ssh2 übergeben. Die
   Admin-Ausnahme richtet sich nach der Rolle des Host-Owners.

## Alternativen

- **`known_hosts` auswerten:** verworfen für diesen Hotfix; kein bestehender
  Host-Key-Bestand, zusätzlicher Dateipfad und schwierigere Rotation.
- **Fingerprint in `meta` speichern:** verworfen; `meta` ist über Host-Updates
  und GitOps beeinflussbar und wäre kein manipulationsgeschützter Pin.
- **Bei Mismatch automatisch neu pinnen:** verworfen; hebt den Schutz gegen
  Key-Austausch auf.
- **Nur beim Schreiben validieren:** verworfen; Bestandsrows und DNS-Änderungen
  würden die Grenze umgehen.
- **Hostnamen statt validierter IP an ssh2 geben:** verworfen für Delegierte;
  lässt ein DNS-Rebinding zwischen Prüfung und Connect zu.

## Konsequenzen

- Eine legitime SSH-Key-Rotation erfordert einen expliziten Reset durch einen
  berechtigten Nutzer; unbeaufsichtigte Rotation blockiert das Terminal
  fail-closed.
- Ein Speicherfehler beim ersten Connect verhindert die Sitzung; es gibt keine
  stille Akzeptanz ohne Pin.
- Administratoren können weiterhin private Ziele nutzen. Ein delegierter Owner
  kann ein privates Ziel auch dann nicht öffnen, wenn ein Admin es zuvor
  eingetragen hat; der Owner muss die Rolle wechseln oder der Host muss einem
  Admin gehören.
- Der Pin überlebt Host-Updates und Revision-Restores. Ein gelöschter Host
  verliert ihn mit der Row.
- DNS-Rotation bei Delegierten wird erst nach einem erneuten Connect mit
  weiterhin öffentlicher Antwort übernommen.

## Offene Fragen

- TODO: Optionaler UI-Knopf für den Reset im Proxy-Host-Formular.
- TODO: Export/Import des Pins für Disaster Recovery bewusst entscheiden.
- TODO: Mehrere A/AAAA-Antworten mit Host-Key-Pinning und Failover testen.

## Verwandte Seiten

- [Entscheidungen](./README.md)
- [Terminal (SSH)](../reference/module/terminal.md)
- [Sicherheit](../security/overview.md)
- [Index](../index.md)
