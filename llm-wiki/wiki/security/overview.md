# Sicherheit

Status: active
Last verified: 2026-12-06
Confidence: high

## Zweck

ShieldPM wirbt mit Sicherheit als Kernprinzip. Diese Seite ordnet die
Schutzmechanismen ein: was die Anwendung selbst absichert, was Nginx absichert
und was extern bleibt.

## Schutzschichten der Anwendung

| Mechanismus        | Umsetzung                                                                                                           | Ort                                                                                                    |
| ------------------ | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Sicherheits-Header | `helmet` mit eigener CSP                                                                                            | `backend/app.js:144-164`                                                                               |
| Rate-Limit         | Reads 5.000, Writes 400 Anfragen/15 min je IP; Login-Limiter separat (30/15 min)                                    | `backend/lib/express/api-rate-limit.js`, `backend/routes/tokens.js`                                    |
| CSRF               | Double-Submit-Cookie                                                                                                | `backend/app.js:166-246`                                                                               |
| JWT-Auth           | Bearer oder Cookie `shieldpm_jwt`                                                                                   | `backend/lib/express/jwt.js`                                                                           |
| Sitzungen          | serverseitig widerrufbar                                                                                            | `internal/auth-session-service.js`, `internal/sessions.js`                                             |
| Passwörter         | gehasht über `bcryptjs` (Model/Reset)                                                                               | `backend/models/auth.js`, `backend/password-reset.js`; `lib/auth-password.js` prüft nur die Richtlinie |
| 2FA                | TOTP, Passkey (WebAuthn), Duo, Backup-Codes                                                                         | `internal/2fa-service.js`, `routes/2fa.js`                                                             |
| OIDC               | `openid-client`                                                                                                     | `routes/oidc.js`                                                                                       |
| Berechtigungen     | JSON-Schemas je Aktion                                                                                              | `lib/access/`                                                                                          |
| Verschlüsselung    | sensible Felder, auch einzelne Felder in JSON-/Meta-Spalten                                                         | `lib/encryption.js`, `lib/encrypted-json.js`                                                           |
| Demo-Schutz        | sperrt ausgewählte Admin-Bereiche, prüft Host-Payloads (kein globaler Schreibschutz)                                | `lib/express/demo.js`                                                                                  |
| Host-Eingaben      | zentrale Validierung inklusive strikter Maintenance-Datetimes, Multipart-Limits und delegierter DNS-/Pinning-Grenze | `backend/lib/host-input.js`, `backend/lib/upload-limits.js`, `backend/lib/host-owner.js`               |
| Admin-Gates        | `path`-Modus, `advanced_config`, interne/private Upstreams, Pool-Ziele und Streams, unix-Sockets, interne CA        | `lib/host-input.js`, `lib/host-traffic-policy.js`, `routes/nginx/certificates.js`                      |
| Setup              | Einmal-Token (`SETUP_TOKEN` oder `/data/setup-token`, 0600)                                                         | `backend/setup.js`, `routes/users.js`                                                                  |
| Audit-Kontext      | IP, User-Agent, Session-, Request-ID, Outcome, Actor je Request                                                     | `lib/request-context.js`, `internal/audit-log.js`                                                      |
| Secret-Redaktion   | Logger, Settings-API, GitOps-Export und Host-Antworten maskieren Geheimnisse                                        | `backend/logger.js`, `internal/setting.js`, `internal/gitops.js`, `lib/host-response.js`               |

## Schutz auf Nginx-Ebene

- **Access-Lists:** Basic Auth und mTLS, verwaltet in der UI, als Dateien
  materialisiert (`internal/access-list.js`, `lib/access-list-files.js`).
- **IP-Firewall je Proxy-Host:** Geo-Lookups plus Server-Filter, eigene
  403-Sperrseite (`backend/templates/_ip_firewall.conf`, `ip-blocked.html`).
- **WAF:** ModSecurity mit OWASP CRS v4 und optional OpenAppSec als Attachment.
- **IPS:** CrowdSec über Lua-Bouncer, Konfiguration im Basis-Image.
- **TLS:** ACME/Let's Encrypt, interne PKI, eigene Zertifikate.

Wichtig: ModSecurity-Regelsätze, CrowdSec-Parser und der Lua-Bouncer liegen
teilweise im Repository `shieldpm-nginx` oder in `rootfs/` — nicht in der
Anwendungslogik.

## Secrets

- Instanzschlüssel: `/data/shieldpm/keys.json` (nicht versionieren).
- Zertifikate und private Schlüssel: `/data/tls/**`.
- Datenbankzugangsdaten: Umgebung oder `/data/shieldpm/default.json`.
- Das Wiki dokumentiert ausschließlich Variablennamen und Pfade, nie Werte.

## Risiken und Stolperfallen

- **CSRF-Secret fehlt:** Tokens werden bei jedem Neustart ungültig; im Betrieb
  führt das zu sporadischen 403-Fehlern.
- **`TRUST_PROXY`:** Falsch gesetzt, greift das Rate-Limit auf die falsche IP.
- **Berechtigung vergessen:** Ein neuer interner Dienst ohne `access.can(...)`
  ist für jeden authentifizierten Benutzer erreichbar.
- **Fehlerdetails:** `public: true` leakt Meldungen nach außen. Interne Ursachen
  gehören in `previous`/Logs.
- **IP-Firewall:** Schützt nur HTTP/HTTPS-Proxy-Hosts, keine Streams und kein
  TLS-Passthrough. Bestehende Verbindungen werden nicht getrennt.
- **Backup-Dateien:** Instanzbackups sind verschlüsselt; der Schlüssel gehört
  nicht ins gleiche Backup-Ziel.

## Supply Chain und Secret-Ausgaben (Paket 10, lokal, nicht gepusht)

- **Abhängigkeiten:** `minimatch` ist auf `11.0.10` gepinnt, `happy-dom/ws` auf
  `8.23.1`; die veraltete `basic-ftp`-Resolution entfällt, sodass `get-uri` die
  direkte `6.2.6` erhält. Der Quality-Job blockiert High/Critical über
  `scripts/ci/audit-dependencies.mjs`; Moderate/Low bleiben sichtbar.
- **Downloads:** Anubis 1.27.0 und OAuth2-Proxy 7.15.3 tragen SHA-256-Pins je
  Architektur in `rootfs/usr/local/bin/third-party-binaries.sh`. Dockerfile und
  `scripts/install.sh` prüfen vor dem Entpacken; unbekannte Architektur bricht
  ab. Caddy 2.11.4 ist per Multiarch-Digest gepinnt. Upstream veröffentlicht für
  OAuth2 Prüfsummendateien; Anubis liefert `.asc`-Signaturen ohne dokumentierten
  öffentlichen Schlüssel, daher ist der lokal geprüfte SHA-256 der verbindliche
  Pin.
- **AI-Key:** `GET /api/ai/config` liefert im Feld `api_key` nur die Maske `********` und
  `api_key_configured`; der entschlüsselte Provider-Key bleibt serverseitig.
  `AI-Config`-Tests prüfen, dass der gespeicherte Wert weder in der Antwort noch
  in einer Fehlermeldung erscheint.
- **Git-URLs:** `git-status` und Audit-Metadaten redigieren Userinfo und
  Query-Token über `redactRepositoryUrl`; neue URLs mit eingebetteten
  Credentials werden abgewiesen und auf `git_credentials` verwiesen.

## Hotfix 2026-12 (lokal, nicht gepusht)

Der Security-Hotfix liegt auf zwei von `develop` abzweigenden Branches. Branch A schließt
`SEC-01` (strikte Maintenance-Datetimes plus Nginx-/HTML-Escaping), `SEC-03` (Zugriffskontext für
Upstream-Pool-Ziele und Status-Probes) und `SEC-07` (Multipart-Limits für Zertifikate und Avatare,
Berechtigung vor dem Parsen). Branch B schließt `SEC-02`: Legacy-IPv4-Formen, DNS-Auflösung aller
Antworten für Delegierte, Render-Pinning der ersten öffentlichen Adresse, Startup-Repin und
Quarantäne samt Audit bei einer internen Antwort. Die Review-Branches sind weder gemergt noch
deployed; der Integrationsbranch `fix/security-hotfix-integration` belegt die Kombination.
Restrisiken und Abweichungen stehen im Übergabedokument `SECURITY-HOTFIX.md` außerhalb des
Repositories.

## Security-Hardening 2 (lokal, nicht gepusht)

Paket 3 baut auf dem Security-Integrationsbranch auf. Branch
`fix/security-terminal-hostkey` schließt SEC-05: `terminal_host` läuft durch
dieselbe Private-/DNS-Grenze wie andere Upstreams (Admin-Ausnahme) und wird beim
Verbindungsaufbau erneut geprüft. Der SSH-Server-Key wird per TOFU als
SHA-256-Fingerprint in `proxy_host.terminal_host_key` gepinnt; ein Mismatch
blockiert, wird als `terminal.host_key_mismatch` auditiert und über den
dokumentierten Reset-Endpunkt bewusst freigegeben. Details:
[Terminal (SSH)](../reference/module/terminal.md) und
[ADR](../decisions/2026-12-06-terminal-hostkey-pinning.md).

Branch `fix/security-ai-schema` schließt SEC-04: Das AI-Tool-Schema für
`create_proxy_host`/`update_proxy_host` deklariert `adv_limit_req_unit` als
`["string", "null"]` mit `enum: ["s", "m", null]`. Derselbe Vertrag wird
serverseitig in `validateProxyHostFields` und für GitOps-/Revisionspfade in
`validateHostTrafficPolicy` geprüft. Das Anubis-Template serialisiert die
Einheit mit dem `luaString`-Filter; ein Injection-Payload bleibt damit ein
Lua-String-Literal. Details:
[ADR](../decisions/2026-12-06-ai-rate-limit-contract.md). Die Ausnutzung war
bedingt (aktives AI, Anubis, bestätigter Tool-Call, Rate-Limit > 0).

Der lokale Branch `fix/security-hardening2-integration` vereinigt beide
Änderungen; er ist nicht gepusht und nicht nach `develop` gemergt.

## Sicherheitsdetektion

Seit 2026-11-23 schreibt ShieldPM sicherheitsrelevante Aktionen mit
Request-Kontext (IP, User-Agent, Session/Familie, Request-ID, Outcome) ins
Audit-Log und wandelt sie in Security-Incidents um. Jeder Incident traegt eine
stabile Regel-ID, eine Severity und einen Dedup-Zaehler; Wiederholungen innerhalb
des Fensters erhoehen den Zaehler statt neue Zeilen zu erzeugen.

- Regeln: SPM-AUTH-001..010 (Login, OIDC, Replay, 2FA, Rollen/Rechte, Passwort,
  SSO-Blockade), SPM-TOKEN-001 (Familie von neuer IP), SPM-EXFIL-001..004
  (Backup, Zertifikat/Key, WireGuard, Root-CA), SPM-EXEC-001 (Terminal),
  SPM-CONFIG-001..005 (GitOps, Git-Deploy, Docker, WAF/CrowdSec aus),
  SPM-TUNNEL-001 (Cloudflare-Token), SPM-CHATOPS-001, SPM-ACME-001.
- Zustellung: bestehende Notification-Targets (Webhook/ntfy/Discord); Admins
  erhalten Alarme auch fuer Aktionen anderer Konten.
- Sichtbarkeit: `GET /api/incidents/security`,
  `POST /api/incidents/security/{id}/resolve` (nur `auditlog:list`).
- Grenzen: kein SIEM-Push, keine Hash-Kette, keine Container-/FIM-Telemetrie;
  Container-Escape, Dateiaenderungen und Manipulation der Audit-DB bleiben
  ausserhalb der Regelabdeckung.

## Prüfung 2026-11 und Behebung

Drei Prüfrunden mit 39 Rollen (rund 498 Rohbefunde, 463 nach Zusammenführung)
ergaben drei kritische und 69 hohe Themen. Die kritischen lagen alle an den
Trust-Grenzen: `path`-Forwarding gab `/data` frei, Host-Felder wurden als
vertrauenswürdige Nginx-/Lua-Konfiguration behandelt, und die interne CA
signierte beliebige Client-Zertifikate. Alle drei sind im Branch
`fix/security-hardening` behoben; die Behebung ist read-only geprüft und durch
Regressionstests abgesichert.

Was bewusst außerhalb des Repositories bleibt:

- Zertifizierungen (ISO 27001, SOC 2, PCI DSS, CRA), Auditor-Rolle und Access
  Reviews.
- Unterschriebene AVV/SCC/TIA-Verträge und ein rechtlich freigegebener
  Retention-Plan; die Vorlagen liegen unter `docs/legal/`.
- Ein unabhängiger Pentest gegen eine öffentlich erreichbare Instanz; der
  lokale Restore-Drill und der interne Pentest sind belegt.
- Die tatsächliche Rotation des produktiven AES-Schlüssels: Das Werkzeug ist
  umgesetzt (`v2`-Envelope, Previous-Key, Re-Encrypt-CLI), die Ausführung
  braucht den produktiven Schlüssel und ein Datenbank-Backup.

Umgesetzt und nicht mehr offen:

- Cosign-Signatur der Release-Artefakte (keyless über GitHub OIDC) sowie
  SBOM- und Provenienz-Attestierung im manuellen `docker-latest`-Push.
- AES-Schlüsselrotation mit versioniertem Ciphertext, Previous-Key und
  Re-Encrypt-Werkzeug.
- OIDC-Step-up-UI für lokale 2FA: Der Callback stellt einen kurzlebigen
  Pending-Token aus, die Login-Seite fragt den zweiten Faktor ab.
- TOTP-Seeds, Duo-Client-Secrets und OIDC-Client-Secrets liegen verschlüsselt
  in der Datenbank.
- DDNS-Token und benutzerdefinierte Update-URLs, Access-List-OAuth2/OIDC-Secrets
  sowie Zertifikats-DNS-Zugangsdaten und private Custom-Keys liegen in ihren
  JSON-Spalten als `v2`-Ciphertext. Nicht-geheime Felder bleiben lesbar; alte
  Klartextzeilen werden beim nächsten Schreiben oder per Backfill-CLI migriert.
  ([ADR](../decisions/2026-12-06-verschluesselung-json-secrets.md),
  [Secrets](../reference/konfiguration/secrets-und-sicherheit.md))
- GitHub-Rulesets für `develop` und `v*`-Tags, Secret Scanning samt Push
  Protection und Dependabot Security Updates.
- Lokaler Live-Restore-Drill und interner Pentest am 2026-11-23; Belege unter
  `docs/legal/`.

## Abhängigkeiten

- Sicherheitsrelevante transitive Abhängigkeiten werden in
  `backend/package.json` über `resolutions` auf gepatchte Versionen gepinnt.
  Stand 2026-11-04: `express/**/qs` 6.16.1, `archiver/**/minimatch` 11.0.4; im
  Frontend-Lockfile `seroval` 1.6.11.
- `backend/test/ci/dependabot-security-resolutions.spec.js` prüft die Lockfiles
  gegen festgelegte Mindestversionen, `npm-package-constraints.spec.js` die
  erlaubten Pins. Beide laufen in der CI.
- Offene Dependabot-Alarme werden zusätzlich im Repository überwacht; die
  Lockfiles sind die Quelle der Wahrheit, nicht die Anzeige im Advisory-Dashboard.

## Statische Analyse

- CodeQL analysiert JavaScript auf `develop`, `main`, `master` und `feature/*`.
- Der Wiki-Checker entfernt HTML-Kommentare und Tags mit Scannern statt mit
  einem einzelnen Regex; so ist die Bereinigung vollständig und die
  Zeilennummern bleiben erhalten.
- Der generierte Graph `llm-wiki/wiki/reference/wiki-graph.html` ist von CodeQL
  ausgenommen: Er bettet minifizierte Fremdbibliotheken für den Offline-Betrieb
  ein; die Quelle ist `scripts/wiki-graph.py`.

## Offene Fragen

- Unklar: Ob die globale Rate-Limit-Grenze für öffentlich erreichbare Instanzen
  ausreicht. `confidence: low`.

## Verwandte Seiten

- [Request-Lebenszyklus](../architecture/request-lifecycle.md)
- [Backend](../backend/overview.md)
- [Konfiguration](../infrastructure/configuration.md)
- [Secrets und Sicherheit (Tiefe)](../reference/konfiguration/secrets-und-sicherheit.md)
- [IP-Firewall (Tiefe)](../reference/module/ip-firewall.md)
- [Benutzer und Auth (Tiefe)](../reference/module/benutzer-auth.md)
