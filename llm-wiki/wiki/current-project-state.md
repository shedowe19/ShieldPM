# Aktueller Projektzustand

Status: active
Last verified: 2026-12-06
Confidence: high

Last updated: 2026-12-06

Dies ist eine rollierende Momentaufnahme, keine Historie. Ältere Details gehören
in den [Log](./log.md) oder in die passende Bereichsseite.

## Zweck

Diese Seite sagt einem Agenten in unter einer Minute, welcher Stand gilt, was
zuletzt fertig wurde, was bewusst fehlt und welche Risiken gerade aktiv sind.

## Stand

- Finalisierung, Branch `roadmap/final` auf `fix/quality-incremental`
  @ `0df20a65`: QUAL-03 ist mit einer dokumentierten Allowlist der fünf
  historischen Doppel-Zeitstempel und einem CI-Guard abgeschlossen; die elf
  Dateien bleiben unverändert. Der Branch enthält alle Pakete 1–12 und ist
  der kumulative Review-Stand. Backend 3.173 bestanden / 59 übersprungen,
  der exakte CI-Befehl mit Coverage lief 3/3 grün, Frontend 1.098 Tests,
  E2E 14/14, A11y 5/5. Nicht gepusht, keine PR, kein Merge nach `develop`.
- QUAL-01/02, Branch `fix/quality-incremental` auf
  `roadmap/integration` @ `3c9bd077`: `backend/tsconfig.strict.json` prüft
  sechs sicherheitsnahe Module plus fünf transitive Abhängigkeiten mit
  `strict: true` (223 → 0 Fehler, keine Suppressions). `yarn typecheck:strict`
  und ein CI-Schritt sichern das Gate. Die Summary-/Top-List-Logik wandert
  nach `internal/analytics-summary.js`; `analytics.js` schrumpft um 166
  Zeilen. Die globale `tsconfig` bleibt `strict: false`, `routes/` und
  `migrations/` bleiben außerhalb des Typechecks. Nicht gepusht/gemergt.
- Roadmap-Integration, Branch `roadmap/integration` auf
  `fix/security-supplychain` @ `7f8b85a9`: Die Stabilitätsbranches
  `fix/api-limiter-polling` (`67821690`) und `fix/ci-test-stability`
  (`875bc435`) sind per `--no-ff` gemergt (`96de7375`, `1e72a86e`). Alle
  Pakete 1–10 sind enthalten, die Gesamtsuite ist grün. Nicht gepusht, kein
  Merge nach `develop`.
- Branch `fix/ci-test-stability` auf Basis `develop` @ `9c781a92`: 30 s
  Hook- und 15 s Test-Timeout, vier Worker als feste Parallelitätsgrenze sowie
  explizite 30-s-Limits für drei PGlite-Hooks. In `roadmap/integration` gemergt,
  nicht gepusht.
- Branch `fix/api-limiter-polling` auf Basis `develop` @ `9c781a92`:
  getrennte Read-/Write-Limiter, gedrosseltes Analytics-Polling (5 s Status,
  30 s Summary/Series) und kompaktes Produktions-JSON. In `roadmap/integration`
  gemergt, nicht gepusht.
- Paket 10 „Supply-Chain-Härtung und letzte Security-/UX-Punkte“, Branch
  `fix/security-supplychain` auf `fix/ci-hardening` @ `b0021439`. SEC-08:
  `minimatch` 11.0.10, `basic-ftp` 6.2.6 über `get-uri`, blockierender
  High/Critical-Audit, Caddy-Digest, SHA-256-Pins für Anubis/OAuth2 und
  Compose-Tag-Override. SEC-09: AI-Provider-Key nur noch maskiert. SEC-10:
  Git-URL-Redaktion in Status/Audit und Validierung. P-11: Navigation ohne
  300-ms-Exit-Blockade. P-12: gemessenes Budget mit engerem Largest-Chunk-Limit.
  Nicht gepusht/gemergt.
- Zwei lokale Hotfix-Branches auf Basis `develop` @ `9c781a92`: Branch A
  (`fix/security-hotfix-a`) für SEC-01/SEC-03/SEC-07, Branch B
  (`fix/security-hotfix-b`) für SEC-02 inklusive DNS-Rebinding-Schutz. Nicht
  gepusht, nicht gemergt. Der Integrationsbranch
  `fix/security-hotfix-integration` belegt nur die Kombination.
- Security-Hardening 2, Branch `fix/security-terminal-hostkey` (SEC-05) und
  Branch `fix/security-ai-schema` (SEC-04), zweigen beide vom
  Security-Integrationsbranch ab. Der lokale Branch
  `fix/security-hardening2-integration` führt beide zusammen. Nicht
  gepusht/gemergt.
- SEC-06, Branch `fix/security-secrets-at-rest`, zweigt vom
  Security-Hardening-2-Integrationsbranch ab. DDNS-Token/Custom-URLs,
  Access-List-SSO-Secrets und Zertifikats-DNS-Zugangsdaten/private Custom-Keys
  liegen in JSON-Spalten als `v2`-Ciphertext; Bestandsdaten werden per
  Backfill-CLI migriert. Nicht gepusht/gemergt.
- Paket 6 „Build-/Access-List-/Migrations-Performance“, Branch
  `fix/build-accesslist-migrations` auf `fix/analytics-sqlite` @ `56ce4b9a`.
  Docker-Layer-Cache, opt-in-Pagination mit Zählern und Indizes, bcrypt-
  Worker-Pool und chunked/idempotente Claim-Migration. Nicht gepusht/gemergt.
- Paket 8 „i18n, Dashboard-UX und Doku-Drift“, Branch `fix/i18n-ux-docs` auf
  `fix/a11y-gate` @ `7d2fe708`. `ApiError` normalisiert `message_i18n` und
  `messageI18n`; `en`/`de` sind Kern-Locales mit deklariertem Fallback für die
  übrigen Sprachen; Dashboard-Widgets trennen Laden/Fehler/Leer/Daten; README,
  Backup-, Security-, Konfigurations- und Build-Doku folgen dem Code.
  Nicht gepusht/gemergt.
- Paket 9 „CI-/Qualitäts-Härtung“, Branch `fix/ci-hardening` auf
  `fix/i18n-ux-docs` @ `947e5f83`. Versions-Stempel entfernt und durch
  `.version`-Konsistenzgate ersetzt, Biome-Vollgate mit Schema-Migration,
  CodeQL für JavaScript/Python/Actions, Hadolint 2.15.1 mit Prüfsumme ohne
  `node_modules`, höhere globale/per-Verzeichnis-Coverage-Schwellen und
  Dashboard-Tests. Nicht gepusht/gemergt.
- Paket 7 „WCAG-2.2-AA-A11y-Release-Gate“, Branch `fix/a11y-gate` auf
  `fix/build-accesslist-migrations` @ `eea24abe`. Semantische Kontrast-Tokens,
  vollständiger Axe-Dokumentlauf, Formfehler-Verknüpfung und Reduced Motion.
  Nicht gepusht/gemergt.
- Paket 5 „Analytics/SQLite-Performance“, Branch `fix/analytics-sqlite` auf
  `fix/security-secrets-at-rest` @ `fd93c537`. Sechs Commits für Summary-Cache,
  5-Minuten-Charts, WAL/NORMAL, `host_domain`-Index, Audit-Batching und
  SQL-gruppierte globale Serie. Nicht gepusht/gemergt.
- Frühere Security-Review-Behebung auf `fix/security-hardening` (Basis
  `develop` @ `b1826f19`).
- Letzte Version `4.5.2` in `.version`, `backend/package.json` und
  `frontend/package.json`.
- Wiki versioniert seit `443d764f`; die Nacharbeiten dieser Sitzung betreffen
  OpenAPI, OpenAppSec, die Wiki-Prüfung in CI und zwei Dependabot-Alarme.

## Was zuletzt fertig wurde

| Datum      | Ergebnis                                                                                                                                                                                                                          | Quelle                                                                                                                       |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-06 | Finalisierung: QUAL-03-Allowlist + CI-Guard; `roadmap/final` enthält Pakete 1–12; Backend 3.173/59, 3× CI grün, Frontend 1.098, E2E 14/14, A11y 5/5; nicht gepusht                                                                | `ROADMAP-FINAL.md`, [Migrationen](./data/migrations.md), [ADR](./decisions/2026-12-06-migrations-zeitstempel-allowlist.md)   |
| 2026-12-06 | QUAL-01/02: Strict-Subset 223 → 0 Fehler ohne Suppressions, CI-Gate, Analytics-Summary nach `internal/analytics-summary.js`; Backend 3.168/59, Biome und Wiki grün; nicht gepusht                                                 | `QUALITY-INCREMENTAL.md`, [ADR](./decisions/2026-12-06-incremental-strictness-module-boundaries.md), [Log](./log.md)         |
| 2026-12-06 | Roadmap-Integration: Pakete 1–10 + API-Limiter + CI-Stabilität; Backend 3.164/59, Frontend 1.098, 3× CI grün, E2E 14/14; nicht gepusht                                                                                            | `ROADMAP-INTEGRATION.md`, [Log](./log.md)                                                                                    |
| 2026-12-06 | Q-01: 30-/15-Sekunden-Timeouts, vier Worker und dreifach grüner CI-Befehl; PGlite-Hooks explizit begrenzt                                                                                                                         | [ADR](./decisions/2026-12-06-ci-test-stability.md), [Tests](./testing/overview.md)                                           |
| 2026-12-06 | P-01/P-07: getrennte Read-/Write-Limiter, Analytics-Polling 5 s/30 s, kompaktes Produktions-JSON; 720 Requests/15 min ohne 429                                                                                                    | [ADR](./decisions/2026-12-06-api-limiter-polling.md), [Sicherheit](./security/overview.md)                                   |
| 2026-12-06 | SEC-08/09/10, P-11/P-12: null Audit-Advisories, blockierender High/Critical-Gate, Caddy-Digest, Anubis/OAuth2-SHA-256, maskierter AI-Key, redigierte Git-PATs, Navigation ohne 300-ms-Blockade, Budget 126.000/1.250.000/17.500 B | [ADR](./decisions/2026-12-06-supply-chain-secret-hygiene.md), `SECURITY-SUPPLYCHAIN.md`                                      |
| 2026-12-06 | QUAL-04/05, CI-01..03, TEST-01: ungenutzte Deps entfernt, Biome-Vollgate, CodeQL Python/Actions, Hadolint-Pin, Coverage 80/73/79/78 bzw. 75/69/64/74                                                                              | [ADR](./decisions/2026-12-06-ci-quality-hardening.md), `CI-HARDENING.md`                                                     |
| 2026-12-06 | I18N-01/02, UX-01, DOC-01..05/OPS-01: deutsche Login-/API-Fehler, deklarierter Locale-Fallback, echte Dashboard-Zustände, sechs Doku-/Compose-Korrekturen                                                                         | [ADR](./decisions/2026-12-06-i18n-fallback-dashboard-states.md), `I18N-UX-DOCS.md`                                           |
| 2026-12-06 | A11Y-01..06: Kontrast-Tokens, Toast-Name, Axe-Dokumentgate, Main/H1, Formfehler-Verknüpfung, Reduced Motion; 3/3 Gate-Läufe grün                                                                                                  | [ADR](./decisions/2026-12-06-wcag-a11y-release-gate.md), `A11Y-GATE.md`                                                      |
| 2026-12-06 | P-08/P-04/P-13: Backend-Dependency-Layer vor Quellcode, Access-List-Pagination mit Zählern/Indizes, bcrypt-Worker-Pool und chunked/idempotente Claim-Migration                                                                    | [ADR](./decisions/2026-12-06-build-accesslist-migrations-performance.md), [Access-Lists](./reference/module/access-lists.md) |
| 2026-12-06 | P-02/P-03/P-05/P-06/P-09/P-10: Summary-Detailcache 120 s, 24h-Chart 288 Punkte, SQLite WAL/NORMAL, `host_domain`-Index, Audit-Batches, globale Serie SQL-gruppiert                                                                | [ADR](./decisions/2026-12-06-analytics-sqlite-performance.md), [Analytics](./reference/module/analytics.md)                  |
| 2026-12-06 | Integrationskorrekturen SEC-02/05: drei DE-Terminal-Labels, statischer `upstream_boundary_rejected`-Audit-Emitter und volle Frontend-Suite                                                                                        | [Log](./log.md)                                                                                                              |
| 2026-12-06 | SEC-06: DDNS-Token/Custom-URLs, Access-List-SSO-Secrets und Zertifikats-Meta-Secrets liegen als `v2`-Ciphertext in JSON-Spalten; Backfill-/Rotations-CLI und Fail-closed-Tests                                                    | [ADR](./decisions/2026-12-06-verschluesselung-json-secrets.md)                                                               |
| 2026-12-06 | SEC-05: Terminal-Host-Key-Pinning per TOFU, Mismatch-Audit, Reset-Endpunkt, Private-/DNS-Policy für `terminal_host`                                                                                                               | [Terminal](./reference/module/terminal.md), [ADR](./decisions/2026-12-06-terminal-hostkey-pinning.md)                        |
| 2026-12-06 | SEC-04: `adv_limit_req_unit`-Enum in AI-Tools, Servervalidierung für API/GitOps/Revisionen und `luaString` im Anubis-Template                                                                                                     | [ADR](./decisions/2026-12-06-ai-rate-limit-contract.md), [AI-Agent](./reference/module/ai-agent.md)                          |
| 2026-12-06 | Security-Hotfix A+B: Maintenance-Injection, Pool-/DNS-/Rebinding-Grenze, Multipart-Limits                                                                                                                                         | [Sicherheit](./security/overview.md), `SECURITY-HOTFIX.md`                                                                   |
| 2026-11-23 | P2-Analytics: Stunden-Rollup, Retention-Gate und Langzeit-Query-Switch                                                                                                                                                            | [Analytics](./reference/module/analytics.md), [Aufgaben](./tasks.md)                                                         |
| 2026-11-23 | T-030: Cosign/SBOM/Provenienz, AES-Rotation, OIDC-Step-up, verschlüsselte 2FA-/OIDC-Secrets, DB-gestütztes KI-Budget                                                                                                              | [Sicherheit](./security/overview.md), [Aufgaben](./tasks.md)                                                                 |
| 2026-11-23 | Security-Review-Behebung: K-01/K-02/K-03, Identität, Betrieb, KI, Analytics, Secrets, Audit, UX und Doku                                                                                                                          | [Sicherheit](./security/overview.md), Branch `fix/security-hardening`                                                        |
| 2026-11-04 | Dependabot-Alarme für `qs`, `seroval` und `minimatch` geschlossen                                                                                                                                                                 | [Log](./log.md)                                                                                                              |
| 2026-11-05 | Warnungs-Triage: 350 Warnungen sortiert, 16 Sofortfixes, Folgeaufgaben T-020–T-027                                                                                                                                                | [Triage](./analyses/2026-11-05-warnungs-triage.md)                                                                           |
| 2026-11-05 | Datei-Audit mit 173 Agents: 2.066 Dateien, 22 Fehler, 350 Warnungen; 21 Fehler behoben                                                                                                                                            | [Analyse](./analyses/2026-11-05-datei-audit.md)                                                                              |
| 2026-11-04 | Backlog abgearbeitet: Authentik-Beispiel, Fastly-Ranges, Advanced-Modell, Token-Kompatibilität, Tabellen-Kommentar                                                                                                                | [Log](./log.md)                                                                                                              |
| 2026-11-04 | Wiki-Prüfung in der CI verankert; OpenAppSec-Regressionstest CRLF-robust                                                                                                                                                          | [Log](./log.md)                                                                                                              |
| 2026-11-04 | Internes Wiki auf `llm-wiki/` konsolidiert; `docs/wiki-intern/` nach `llm-wiki/wiki/reference/` übernommen                                                                                                                        | [ADR](./decisions/2026-11-04-wiki-struktur.md)                                                                               |
| 2026-10-27 | Sicherheitsupdates für Redirect-, URI- und IP-Parser-Abhängigkeiten (PR #158)                                                                                                                                                     | Commit `2324db48`                                                                                                            |
| 2026-10-27 | Referenzkorrektur und Entfernung der Wasm/WASI-Ausführung                                                                                                                                                                         | [ADR](./decisions/2026-10-27-entfernung-der-wasm-laufzeit.md)                                                                |
| 2026-10-27 | Abhängigkeiten in Frontend und Backend aktualisiert (PR #157)                                                                                                                                                                     | Commit `afec2978`                                                                                                            |
| 2026-10    | Host-Versionen mit Rollback, Instanzbackups, Störungszentrale, IP-Firewall, Proxy-Host-Überwachung und Diagnose                                                                                                                   | [Interne Feature-Doku](reference/features/README.md)                                                                         |

## Was funktioniert

Die folgenden Aussagen stammen aus Dokumentation und Code, nicht aus einem
Testlauf dieser Sitzung:

- Konfigurationserzeugung über Liquid-Templates mit `nginx -tq`-Validierung und
  Rollback bei Fehlern (`backend/internal/nginx.js:110-226`).
- Serielle Schreibvorgänge über `withConfigurationLock` (`backend/internal/nginx.js:77`).
- API-Validierung über JSON Schema/AJV und Swagger UI unter `/docs`.
- Multi-Datenbank-Betrieb über Knex/Objection.
- Die Wiki-Prüfung läuft in der CI (`lint-and-format.yml`, Schritt
  „Check internal LLM wiki“); Lauf `41894222573` war grün.

## Was bewusst fehlt

- Wasm/WASI-Ausführung, Kataloge und zugehörige UI/API wurden entfernt; die
  Migration `20261027150000_remove_retired_host_runtime.js` räumt Reste auf.
- Die „Host-Workspace“-Oberfläche wurde auf Wunsch des Nutzers zurückgezogen; die
  Migration `20261017190600_host_workspace.js` bleibt aus Kompatibilitätsgründen.
  Quelle: `GEMINI.md:24`.

## Nächste Schritte

- Review und Freigabe von `roadmap/integration` stehen aus; erst danach
  entscheidet der Nutzer über Push/PR nach `develop`.
- **Nächster Lint:** bei etwa 20 neuen Seiten oder vor einem Release; letzter
  Durchlauf 2026-11-04 ([Aufgaben](./tasks.md), Routinen `M-001` bis `M-003`).
- Offene Punkte aus der internen Doku abarbeiten:
  [offene Fragen](./questions/open-questions.md).

## Bekannte Defekte und offene Aufgaben

- Keine bestätigten Produktdefekte in dieser Sitzung.
- Offene Arbeiten: T-020 bis T-027 (aus der Warnungs-Triage) sowie `T-007` und
  `T-017` (blockiert, brauchen einen laufenden OpenAppSec-Agent)
  ([Aufgaben](./tasks.md)).
- Pull Request #160 („chore(deps): update npm dependencies“) wurde am 2026-11-04
  als `f60a14f1` gemergt; der Branch ist gelöscht, alle 21 Prüfungen waren grün.

## Aktive Risiken

- **Synthese gegen Tiefe:** `llm-wiki/wiki/` und `llm-wiki/wiki/reference/` können
  auseinanderlaufen. Gegenmaßnahme: dieses Wiki fasst zusammen und verlinkt, statt
  zu kopieren; Moduländerungen aktualisieren zuerst `reference/`; Details siehe
  [ADR](./decisions/2026-11-04-wiki-struktur.md).
- **Veraltete Policy-Texte:** Mehrere Agenten-Dokumente enthalten Aussagen, die
  der Code überholt hat ([Widersprüche](./contradictions/README.md)).
- **Security-Stack vollständig grün:** Die vier auf `fd93c537` sichtbaren
  Frontend-Vertragsfehler (drei DE-Terminal-Labels, dynamischer
  `upstream_boundary_rejected`-Emitter) sind als Integrationskorrekturen aus
  SEC-02/05 behoben. Volle Frontend-Suite 224 Dateien / 1061 Tests grün.
- **Höhere Coverage-Gates:** Die neuen globalen und per-Verzeichnis-Schwellen
  blockieren größere ungetestete Seiten früher. Neue Seiten unter
  `src/pages/`/`src/modals/` müssen ihre Verzeichnis-Schwelle tragen; das ist
  gewollt und keine Ausnahme für Altlasten.

- **Integrationsbeleg ohne echten CI-/Docker-Lauf:** Die Läufe fanden lokal
  mit Node 26 statt; ein echter GitHub-Actions-Lauf, ein vollständiger
  Docker-Image-Build (private `shieldpm-nginx`-Basis), die MariaDB-Suite und
  der Real-Backend-E2E stehen aus. QUAL-01 (`strict: false`) und QUAL-02
  (God-Module) bleiben offen.

## Verwandte Seiten

- [Index](./index.md)
- [Überblick](./overview.md)
- [Aufgaben](./tasks.md)
- [Log](./log.md)
