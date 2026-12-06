# Aufgaben

> Eine Aufgabe = eine Checkbox = ein prüfbares Abnahmekriterium.
> Erledigt heißt: geprüft, datiert und nach **Done** verschoben, mit Beleg.
> Aufgaben werden nie gelöscht, sondern verschoben.
> **Blocked** heißt: das Kriterium ist formuliert, aber nur außerhalb dieses
> Repositorys prüfbar. **Routinen** sind wiederkehrend und keine Checkboxen.

## Now

- Keine offenen Aufgaben.

## Next

- [ ] **T-048 Finalbranch `roadmap/final` reviewen und über Push/PR entscheiden.**
      Abnahme: der kumulative Branch ist reviewt; QUAL-03-Guard, alle Pakete
      1–12, die 48/48-Matrix und die Gate-Belege sind geprüft, und der Nutzer
      entscheidet über Push und PR nach `develop`. Belege:
      `ROADMAP-FINAL.md`, `patches/final/roadmap-final.diff`,
      `backend/test/ci/migration-timestamps.spec.js`.
- [ ] **T-039 Qualitäts-Inkrement reviewen.** Abnahme: der Branch
      `fix/quality-incremental` ist reviewt; `yarn typecheck:strict` prüft das
      dokumentierte Subset ohne Suppressions, die Analytics-Summary-Extraktion
      ist verhaltensneutral und die Backend-Suite bleibt grün. Belege:
      `QUALITY-INCREMENTAL.md`, `backend/tsconfig.strict.json`,
      `backend/internal/analytics-summary.js`,
      `backend/test/ci/strict-type-subset.spec.js`. Der Stand ist in
      `roadmap/final` enthalten; die Review kann dort erfolgen.
- [ ] **T-035 Security-Hotfix reviewen und deployen.** Abnahme: die Branches
      `fix/security-hotfix-a` und `fix/security-hotfix-b` sind reviewt, nach
      `develop` gemergt und mit `nginx -t` sowie der Backend-Suite auf
      `--maxWorkers=4` verifiziert. Belege: `SECURITY-HOTFIX.md`, Tests
      `maintenance-validation.spec.js`, `upstream-pool-access.spec.js`,
      `multipart-upload-limits.spec.js`, `upstream-ssrf.spec.js`.
- [ ] **T-036 API-Limiter-Split und Polling-Takt reviewen.** Abnahme: der
      Branch `fix/api-limiter-polling` ist reviewt; Reads und Writes haben
      getrennte Limiter, die Analytics-Seite pollt im 5-/30-Sekunden-Takt,
      Produktions-JSON ist kompakt und die 15-Minuten-Simulation erzeugt keinen 429. Belege: `api-rate-limit.spec.js`, `app-json-spaces.spec.js`,
      `useAnalyticsLiveMetrics.test.ts`, `useAnalyticsData.test.ts`.
- [ ] **T-037 CI-Teststabilität reviewen.** Abnahme: der Branch
      `fix/ci-test-stability` ist reviewt; `hookTimeout`, `testTimeout` und die
      Vier-Worker-Grenze sind gesetzt, der exakte CI-Befehl lief dreimal grün
      und weder Coverage-Schwellen noch Skips wurden geändert. Belege:
      `backend/vitest.config.js`, die drei PGlite-Hook-Timeouts und der
      Dreifachlauf.
- [ ] **T-038 Roadmap-Integration reviewen und freigeben.** Abnahme: der
      Branch `roadmap/integration` ist reviewt; Pakete 1–10 plus
      API-Limiter-Split und CI-Stabilität sind enthalten, alle Gates sind
      belegt, und der Nutzer entscheidet über Push/PR nach `develop`. Belege:
      `ROADMAP-INTEGRATION.md`, Merge-Commits `96de7375` und `1e72a86e`,
      `patches/integration/roadmap-integration.diff`.
- [ ] **T-020 Sicherheits-Härtung.** Abnahme: CSP ohne Inline-Skripte, SRI für
      Terminal-CDN, Docker-Socket im Demo-Compose, Entwickler-Adminpasswort,
      Chat-Token-Exposition, Cloudflared-Decrypt und Login-Drosselung sind
      behoben oder begründet geschlossen.
- [ ] **T-021 CI und Release.** Abnahme: Version-Stamping wirkt, Hadolint und
      Nginx-Basis sind gepinnt, Tags bereinigt, `caddy-fmt` rebased, Shell-EOL
      festgelegt. Version-Stamping (entfernt) und Hadolint-Pinning sind mit
      T-044 erledigt; Nginx-Basis, Tags, `caddy-fmt` und Shell-EOL bleiben offen.
- [ ] **T-022 Schema-Verträge.** Abnahme: die 87 Schema-Warnungen sind geprüft;
      Vertragstests grün, Restabweichungen dokumentiert.
- [ ] **T-023 Migrationen.** Abnahme: jede Migration vorwärts und rückwärts auf
      SQLite, MariaDB und PostgreSQL geprüft.
- [ ] **T-024 Dokumentation.** Abnahme: die 55 verbleibenden Doku-Warnungen sind
      korrigiert oder als historisch markiert.
- [ ] **T-025 Lokalisierung.** Abnahme: keine englischen Reststrings in `bg`,
      `es`, `it` und `de`; Locale-Check grün.
- [ ] **T-026 Portabilität.** Abnahme: `.tscanner`-Tests plattformneutral,
      Backend-Typecheck umfasst `routes/` und `migrations/`.
- [ ] **T-027 Konfigurations-Hygiene.** Abnahme: Biome, `.yarnrc.yml`,
      Notices-Header und CodeQL-Begründung sind konsistent. Biome-Vollgate und
      CodeQL-Sprachen sind mit T-044 erledigt; `.yarnrc.yml` und Notices-Header
      bleiben zu prüfen.

## Blocked

- [ ] **T-029 Unabhängiger Penetrationstest.** Der lokale Live-Restore-Drill und
      der interne Pentest sind am 2026-11-23 bestanden (Belege:
      `docs/legal/Live-Restore-Drill-2026-11-23.md` und
      `docs/legal/Pentest-Report-2026-11-23.md`). Abnahme des verbleibenden
      Teils: Ein unabhängiger Prüfer bestätigt die kritischen Pfade gegen eine
      öffentlich erreichbare Instanz. Blockiert: braucht einen externen
      Prüfauftrag.
- [ ] **T-031 Produktiven AES-Schlüssel rotieren.** Abnahme: Auf der laufenden
      Instanz ist `SHIELDPM_ENCRYPTION_KEY` auf den neuen Schlüssel gesetzt,
      `SHIELDPM_ENCRYPTION_KEY_PREVIOUS` enthält den alten, der Re-Encrypt-Lauf
      meldet keine verbleibenden Werte und ein Neustart ohne Previous-Key
      funktioniert. Blockiert: braucht den produktiven Schlüssel, ein
      Datenbank-Backup und ein Wartungsfenster; Werkzeug und Anleitung liegen
      vor.
- [ ] **T-007 OpenAppSec-Policy auf einer laufenden Instanz anwenden.** Abnahme:
      `open-appsec-ctl --apply-policy` meldet keinen Schemafehler und die aktive
      Policy entspricht `local_policy.yaml`. Blockiert: braucht einen laufenden
      OpenAppSec-Agent, der in dieser Umgebung nicht vorhanden ist. Die Policy
      selbst ist gegen das veröffentlichte v1beta1-Schema validiert und durch
      `backend/test/ci/openappsec-local-policy.spec.js` abgesichert.
- [ ] **T-017 Advanced-Modell auf einem laufenden Agent verifizieren.** Abnahme:
      `open-appsec-ctl --status` zeigt das Advanced Model. Blockiert: braucht
      einen laufenden OpenAppSec-Agent; Installation und Extraktion sind
      umgesetzt und durch `backend/test/ci/openappsec-advanced-model.spec.js`
      abgesichert.

## Backlog-Kandidaten (unbestätigt)

- Keine offenen Kandidaten; die fünf früheren Punkte sind als T-012 bis T-016
  erledigt.

## Routinen

| Routine                         | Letzter Lauf | Nächster Auslöser                | Abnahme                                                                                                                                                                                    |
| ------------------------------- | ------------ | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **M-001 Werkzeug-Lint**         | 2026-11-04   | etwa 20 neue Seiten oder Release | `node llm-wiki/tools/wiki-check.mjs` meldet PASS; Lauf im [Log](./log.md)                                                                                                                  |
| **M-002 Manuelle Lint-Prüfung** | 2026-11-04   | gleicher Auslöser                | Widersprüche, überholte Aussagen, verwaiste Seiten, Querverweise, Fast-Duplikate und die Tabelle „Selbstprüfung“ in [Abdeckung](./coverage.md) sind geprüft; Befunde als Aufgaben abgelegt |
| **M-003 Fragen-Triage**         | 2026-11-04   | gleicher Auslöser                | Jede Zeile in [Offene Fragen](./questions/open-questions.md) hat eine Prüfstelle und ist beantwortet, als Aufgabe verlinkt oder begründet geschlossen                                      |

## Done

- [x] **T-047 QUAL-03: doppelte Migration-Timestamps eingefroren und Guard
      ergänzt.** Done 2026-12-06. Beleg: fünf historische Zeitstempel mit elf
      Dateien sind in
      `backend/test/ci/fixtures/legacy-migration-timestamps.json` dokumentiert;
      `backend/test/ci/migration-timestamps.spec.js` blockiert neue Duplikate
      und Umbenennungen und läuft als eigener CI-Schritt vor der Backend-Suite.
      Ein Knex-Probelauf belegt, dass ein Umbenennen bestehende
      Migrationshistorien mit „directory is corrupt“ bricht; die Dateien
      bleiben daher unverändert. Details:
      [Migrationen](./data/migrations.md).
- [x] **T-046 QUAL-01/02 inkrementell (Strict-Subset und Analytics-Summary).**
      Done 2026-12-06. Beleg: Branch `fix/quality-incremental` auf
      `roadmap/integration` @ `3c9bd077`; `backend/tsconfig.strict.json` prüft
      sechs Sicherheitsmodule plus fünf transitive Abhängigkeiten mit
      `strict: true` (223 → 0 Fehler, keine Suppressions), `yarn
  typecheck:strict` und CI-Schritt sind vorhanden. Die Summary-/Top-List-
      Logik liegt in `internal/analytics-summary.js` (308 Zeilen), die
      bestehenden Analytics-Tests bleiben unverändert grün. Backend 3.168
      bestanden / 59 übersprungen, Biome 679 Dateien und Wiki-Check PASS.
      Nicht gepusht/gemergt.
- [x] **T-045 Supply-Chain-Härtung und Secret-Hygiene (SEC-08/09/10, P-11/P-12).**
      Done 2026-12-06. Beleg: Branch `fix/security-supplychain` auf
      `fix/ci-hardening` @ `b0021439`; `minimatch` 11.0.10 und
      `happy-dom/ws` 8.23.1 gepinnt, `get-uri` nutzt `basic-ftp` 6.2.6,
      High/Critical-Audit blockierend, Caddy 2.11.4 per Digest,
      Anubis/OAuth2 mit SHA-256 je Architektur, Compose-Tag-Override,
      AI-Key maskiert, Git-URLs redigiert/validiert, Routen ohne
      `AnimatePresence mode="wait"`, Budget 126.000/1.250.000/17.500 Byte.
      Tests: Backend 337/3.161, Frontend 230/1.098, Typecheck, Build,
      Bundle-Budget, Python 191 Tests, Biome, Shellcheck, Dockerlint,
      Wiki. Nicht gepusht/gemergt.
- [x] **T-044 CI-/Qualitäts-Härtung (QUAL-04/05, CI-01..03, TEST-01).** Done
      2026-12-06. Beleg: Branch `fix/ci-hardening` auf `fix/i18n-ux-docs`
      @ `947e5f83`; `i18next`/`react-i18next`/`jwt-decode` und der
      `path`-Polyfill entfernt, `node:path` in drei Backend-Dateien,
      Lockfiles konsistent. Biome 2.6.8 prüft beide vollständigen Bäume ohne
      Warnungen; CodeQL analysiert JavaScript, Python und Actions;
      Hadolint 2.15.1 ist per SHA-256 gepinnt und überspringt
      `node_modules`; Versions-Stempel entfernt und durch
      `.version`-Konsistenzgate ersetzt; Coverage 80/73/79/78 (Backend) und
      75/69/64/74 (Frontend) plus Verzeichnis-/Dashboard-Schwellen. Tests:
      Backend 337 Dateien/3.157 Tests, Frontend 229/1.096, Python 184,
      Typecheck, Build, Bundle-Budget, Locale-Check, Biome, Actionlint und
      Dockerlint grün. Nicht gepusht/gemergt.
- [x] **T-043 i18n, Dashboard-UX und Doku-Drift (I18N-01/02, UX-01, DOC-01..05,
      OPS-01).** Done 2026-12-06. Beleg: Branch `fix/i18n-ux-docs` auf
      `fix/a11y-gate` @ `7d2fe708`; `ApiError` liest `message_i18n` und
      `messageI18n`, Login/Setup zeigen deutsche Fehler, `en`/`de` sind
      Kern-Locales mit deklarierter englischer Fallback-Liste, Dashboard-Zähler
      und Widgets unterscheiden Laden/Fehler/Leer/Daten mit Retry, und
      Setup-Token/64-GiB-Backup/4.5.x/`TRUST_PROXY`/`BACKUP_MAX_BYTES`/
      `SHIELDPM_NGINX_IMAGE`/`443/udp` sind dokumentiert. Tests:
      Frontend 229 Dateien/1088 Tests, Typecheck, Build, Bundle-Budget,
      E2E 14/14, Compose-Config und Locale-Check grün. Nicht gepusht/gemergt.
- [x] **T-042 WCAG-2.2-AA-A11y-Release-Gate (A11Y-01..06).** Done 2026-12-06.
      Beleg: Branch `fix/a11y-gate` auf `fix/build-accesslist-migrations`
      @ `eea24abe`; semantische Success-/Warning-/Destructive-Text-Tokens,
      `brand`-Button und `--muted-foreground` 44 %, Toast-Close mit
      zugänglichem Namen, vollständiger Axe-Dokumentlauf mit
      `color-contrast` auf Login, Setup, Dashboard und Proxy-Host-Dialog inkl.
      Tabs/Toast sowie Light/Dark/Mobile, `<main>`/`h1` auf Login/Setup,
      `aria-invalid`/`aria-describedby`/`required` für die zentralen Felder und
      `prefers-reduced-motion`. Vorher 2,71/2,21/4,34/2,63:1; nachher
      4,69/5,04/5,01/4,81/8,72:1. Tests: A11y-Gate 3/3, volle Frontend-Suite
      1074/1074, Typecheck, Build, Bundle-Budget, volle E2E-Suite 14/14 und
      Wiki-Check grün. Nicht gepusht/gemergt.
- [x] **T-041 Build-/Access-List-/Migrations-Performance (P-08, P-04, P-13).**
      Done 2026-12-06. Beleg: Branch `fix/build-accesslist-migrations` auf
      `56ce4b9a`; Backend-Dependency-Layer vor Quellcode, Access-List-Pagination
      mit `auth_count`/`client_count` und drei Indizes, bcrypt-Worker-Pool
      (Kosten 13) plus chunked/idempotente Claim-Migration. Messungen:
      100×1.000-Clients-Payload 16,3 MiB/238 ms → 21 KiB/2 ms; 500 bcrypt-Hashes
      196.097 ms → 26.849 ms; 10.000 Claims 447 ms → 94 ms. Tests:
      `access-list-pagination`, `access-lists-route-pagination`,
      `access-list-pagination-contract`, `access-list-id-indexes`,
      `hash-access-list-passwords`, `host-domain-claims`,
      `docker-cache-layout`, `TableWrapper.pagination`; volle Backend-Suite,
      Frontend-Suite, Typecheck, Build und Wiki-Check grün. Nicht gepusht/gemergt.
- [x] **T-040 Analytics-/SQLite-Performance (P-02, P-03, P-05, P-06, P-09,
      P-10).** Done 2026-12-06. Beleg: Branch `fix/analytics-sqlite` auf
      `fd93c537`; Summary-Detailcache 120 s mit In-Flight-Coalescing,
      24h-Chart 288 statt 1.440 Punkte, SQLite WAL/`synchronous=NORMAL`,
      idempotenter `host_domain(proxy_host_id)`-Index, Audit-String-Cutoff
      plus 5.000er-Batches und SQL-gruppierte globale Serie mit 31-Tage-Limit.
      Messungen: `ANALYTICS-SQLITE.md`; Tests: `analytics-summary-cache`,
      `analytics-response`, `nginx-analytics-series`, `analytics-series`,
      `sqlite-pragmas`, `host-domain-proxy-host-index`,
      `audit-log-retention-batching`; volle Backend-Suite 3128/58, volle
      Frontend-Suite 1061/1061, Typecheck und Build grün. Die vier
      SEC-02/05-Integrationskorrekturen (DE-Terminal-Labels, statischer
      Audit-Emitter) sind separat belegt. Nicht gepusht/gemergt.
- [x] **T-039 Encryption at Rest für JSON-/Meta-Secrets (SEC-06).** Done
      2026-12-06. Beleg: Branch `fix/security-secrets-at-rest` (gestapelt auf
      `fix/security-hardening2-integration`); feldweise `v2`-Verschlüsselung in
      `lib/encrypted-json.js` und den Modellen `ddns_provider`, `access_list`,
      `certificate`; idempotenter `--backfill`-Modus der
      Re-Encrypt-CLI. Tests: `encrypted-json.spec.js`,
      `encrypted-json-postgres.spec.js`, `secrets-at-rest-models.spec.js`,
      `encryption-rotation-script.spec.js`, `service-credentials.spec.js`;
      volle Backend-Suite 3111/58, Typecheck grün. Nicht gepusht/gemergt.
- [x] **T-038 Integrationsbeleg SEC-05 + SEC-04.** Done 2026-12-06. Beleg:
      Branch `fix/security-hardening2-integration` (Merge von
      `99d2236f` und `a63d2af0` auf `e7c631cc`); Konflikte in
      `host-input.js`-Kombination und Wiki additiv aufgelöst. Fokussierte
      Kombination 122 Tests, volle Backend-Suite 3094/58, Backend- und
      Frontend-Typecheck, `EventFormatter` 101 Tests, Wiki-Check PASS.
      Nicht gepusht/gemergt.
- [x] **T-036 Terminal-SSH-Host-Key-Pinning (SEC-05).** Done 2026-12-06. Beleg:
      Branch `fix/security-terminal-hostkey` (gestapelt auf
      `fix/security-hotfix-integration`); TOFU-Pin in
      `proxy_host.terminal_host_key`, `hostHash`/`hostVerifier`, Mismatch-Audit
      und Reset-Endpunkt. Tests: `terminal-hostkey.spec.js`,
      `terminal-host-key.spec.js`, `host-input.spec.js`, `proxy-host.spec.js`,
      Migrationstest. Nicht gepusht/gemergt.
- [x] **T-037 AI-/Rate-Limit-Vertrag für SEC-04.** Done 2026-12-06. Beleg:
      Branch `fix/security-ai-schema` (gestapelt auf
      `fix/security-hotfix-integration`); Enum in beiden Proxy-Host-Tools,
      `validateAdvLimitReqUnit` in `validateProxyHostFields` und
      `validateHostTrafficPolicy`, `luaString` im Anubis-Template. Tests:
      `ai-tool-security.spec.js`, `host-input.spec.js`,
      `host-template-injection.spec.js`, `host-traffic-policy.spec.js`.
      Nicht gepusht/gemergt.
- [x] **T-034 Branch-Protection, Secret Scanning und Rechtstemplates.** Done 2026-11-23. Beleg: Ruleset `Protect develop` (1 Review, Quality/Frontend-Smoke/MariaDB-Pflicht, Admin-Bypass), Tag-Ruleset `v*`, Secret Scanning samt Push Protection, Dependabot Security Updates; AVV-/SCC-TIA-/Retention-/DSAR-/Unterauftragnehmer-Vorlagen unter `docs/legal/`.
- [x] **T-032 P2-Analytics-Rollup umgesetzt.** Done 2026-11-23. Beleg:
      `analytics_hourly` und `analytics_rollup_state` mit Migration für SQLite,
      MariaDB/MySQL und PostgreSQL; idempotenter Stunden-Job mit
      Wasserzeichen, Set-Semantik und spätem Fenster; Detail-Retention erst
      nach committetem Rollup; 7d/30d- und globale Langzeit-KPIs aus dem
      Rollup. Tests: `analytics-rollup.spec.js`,
      `analytics-query.spec.js`, `analytics-hourly-rollup.spec.js`,
      `analytics-retention-rollup.spec.js`; bestehende Analytics-Tests grün.

- [x] **T-033 Sicherheitsdetektion und Alarmierung.** Done 2026-11-23. Beleg:
      Audit-Ereignisse fuer Login/OIDC/Token, 2FA, Rollen/Rechte, Secret-Exporte,
      Terminal, GitOps, Git-Deploy, Docker, ChatOps und ACME; Regelwerk
      `SPM-AUTH-001` bis `SPM-ACME-001` mit Severity und Dedup in
      `security_incident`; Zustellung ueber vorhandene Notification-Targets;
      API `GET /api/incidents/security`. Tests:
      `security-detection.spec.js`, `security-event-audit.spec.js`,
      `two-factor-audit.spec.js`, `wireguard-export-audit.spec.js`,
      `certificate-lifecycle.spec.js`. Offen bleiben SIEM-Push, Hash-Kette und
      Host-/FIM-Telemetrie.

- [x] **T-030 Signatur, Attestierung, Rotation und OIDC-Step-up.** Done
      2026-11-23. Beleg: Keyless-Cosign für Image und `SHA256SUMS`,
      SBOM-/Provenienz-Attestierung im manuellen `docker-latest`-Push,
      versionierter AES-Envelope mit Previous-Key und Re-Encrypt-CLI,
      OIDC-Step-up für lokale 2FA sowie verschlüsselte TOTP-/Duo-/OIDC-Secrets.
      Tests: `encryption-rotation.spec.js`, `third-auth-encryption.spec.js`,
      `oidc-security.spec.js`, `2fa-otplib.spec.js`, `ai-chat-confirmation.spec.js`.
- [x] **T-028 Security-Review 2026-11 behoben.** Done 2026-11-23. Beleg: Branch
      `fix/security-hardening`; K-01/K-02/K-03 an der Trust-Grenze geschlossen,
      229 Dateien gehärtet, Regressionstests für Injection, Host-Typen,
      API-Gates, Audit-Kontext und Analytics-Idempotenz. Details:
      [Sicherheit](./security/overview.md) und [Log](./log.md).
- [x] **T-019 Warnungen aus dem Datei-Audit triagiert.** Done 2026-11-05.
      Beleg: 355 Einträge nach Bereich und Schwere sortiert; 16 sicherheits- und
      fehlerrelevante Punkte sofort behoben; der Rest ist als T-020 bis T-027
      gruppiert. Details:
      [Warnungs-Triage 2026-11-05](./analyses/2026-11-05-warnungs-triage.md).
- [x] **T-018 Vollständiger Datei-Audit mit mehreren Agents.** Done 2026-11-05.
      Beleg: 2.066/2.066 Dateien in 152 Batches, 173 Agents, 0 unvollständige
      Batches; 1.687 sauber, 350 Warnungen, 22 Fehler. 21 Fehler behoben, ein
      Fehlalarm bestätigt. Details:
      [Datei-Audit 2026-11-05](./analyses/2026-11-05-datei-audit.md).
- [x] **T-016 Users-Tabellen-Kommentar aufgeräumt.** Done 2026-11-04. Beleg:
      `pages/Users/Table.tsx` nutzt den generischen Formatter ohne Hack-Kommentar.
- [x] **T-015 Legacy-Token-Scope gekapselt.** Done 2026-11-04. Beleg:
      `lib/token-scope.js` normalisiert `all` zu `user`; Test
      `test/internal/token-scope-compat.spec.js`.
- [x] **T-014 OpenAppSec-Advanced-Modell im Native-Installer.** Done 2026-11-04.
      Beleg: Ablage unter `/advanced-model/...`, Extraktion nach
      `/etc/cp/conf/waap`, `--stop-agent`/`--start-agent`/`--status`; Test
      `test/ci/openappsec-advanced-model.spec.js`. Live-Prüfung: T-017.
- [x] **T-013 Fastly-IP-Ranges ergänzt.** Done 2026-11-04. Beleg:
      `internal/ip_ranges.js` lädt `api.fastly.com/public-ip-list`, validiert
      IPv4/IPv6 und behandelt Fastly-Ausfälle nicht fatal; Tests in
      `test/internal/ip-ranges.spec.js`. Akamai ist als nicht verfügbar dokumentiert.
- [x] **T-012 Authentik-Forward-Auth-Beispiel dokumentiert.** Done 2026-11-04.
      Beleg: `reference/module/oauth2-proxy.md` beschreibt Provider,
      Application, Outpost, `authentik_host`, gerenderte Nginx-Locations und den
      Testablauf.
- [x] **T-011 Abschlussprüfung aller geänderten Dateien.** Done 2026-11-04.
      Beleg: 52 geänderte Dateien geprüft; OpenAPI-Metadaten um sechs fehlende Tags
      und sechs DDNS-Operation-IDs ergänzt; zwei veraltete Wiki-Stellen korrigiert;
      Graph neu erzeugt. Prüfungen: Wiki-Werkzeug PASS, Prettier PASS, 15 YAML-Dateien
      valide, 11 gezielte Tests grün, Lockfiles frozen, CodeQL 0, Dependabot 0.
- [x] **T-010 CodeQL-Funde im Wiki-Werkzeug und Graphen beheben.** Done 2026-11-04.
      Beleg: `wiki-check.mjs` entfernt HTML-Kommentare und Tags über Scanner statt
      Einzel-Regex; `wiki-graph.html` (generiert, eingebettete Minified-Bundles) ist
      in `.github/codeql/codeql-config.yml` von der Analyse ausgenommen.
- [x] **T-009 Offene Dependabot-Alarme für `qs` und `seroval` geschlossen.**
      Done 2026-11-04. Beleg: `express/**/qs` von 6.16.0 auf 6.16.1, `seroval` im
      Frontend-Lock von 1.6.8 auf 1.6.11 (inzwischen 1.6.12), `archiver/**/minimatch` auf 11.0.4;
      `yarn install --frozen-lockfile` und die CI-Tests
      `dependabot-security-resolutions`/`npm-package-constraints` bestehen.
- [x] **T-008 Wiki-Prüfung in CI verankern und Test portabel machen.** Done
      2026-11-04. Beleg: `.github/workflows/lint-and-format.yml` führt im Job
      `quality` `node llm-wiki/tools/wiki-check.mjs` aus;
      `backend/test/ci/openappsec-local-policy.spec.js` normalisiert CRLF, damit der
      Test auch auf Windows-Checkouts läuft. CI-Lauf `41894222573` grün, inklusive
      Wiki-Schritt und Backend-Tests.
- [x] **T-005 OpenAppSec-Policy an das v1beta1-Schema angepasst.** Done 2026-11-04.
      Beleg: Die vom Installer erzeugte Policy nutzt benannte Practice- und
      Log-Trigger-Ressourcen, validiert gegen das veröffentlichte v1beta1-Schema; der
      Installer ruft `open-appsec-ctl --apply-policy` auf; Regressionstest
      `backend/test/ci/openappsec-local-policy.spec.js`. Live-Anwendung: T-007.
- [x] **T-004 OpenAPI-Spezifikation vervollständigt.** Done 2026-11-04. Beleg:
      `backend/schema/swagger.json` enthält 19 neue Pfade mit 22 Operationen:
      Analytics 5, OIDC 3, GitOps 8 Pfade/9 Operationen, Upload-Relay 3 Pfade/5
      Operationen. Alle `$ref`s lösen auf, Operation-IDs sind eindeutig (120 Pfade,
      169 Operationen, 168 IDs, 26 Tags).
- [x] **M-004 Glossare zusammengeführt.** Done 2026-11-04. Beleg:
      `reference/projekt/begriffe.md` verweist nur noch auf `reference/glossar.md`;
      das kuratierte Glossar linkt dieselbe Quelle.
- [x] **T-001 Widerspruch „SQLite nur in Entwicklung“ aufgelöst.** Done 2026-11-04.
      Beleg: `AGENTS.md` nennt SQLite als unterstützte Produktionsoption,
      `.cursorrules` unterscheidet Default/Alternativen; der alte Satz kommt nicht
      mehr vor.
- [x] **T-002 Reload-Beschreibung in `.cursorrules` präzisiert.** Done 2026-11-04.
      Beleg: `.cursorrules` beschreibt serielle Schreibvorgänge und den
      Docker-Debounce; kein Satz behauptet ein verzögertes Engine-Reload.
- [x] **T-003 Tote Pfadfilter in `docker.yml` bereinigen.** Done 2026-11-04. Beleg:
      Beide Einträge entfernt; `node llm-wiki/tools/wiki-check.mjs` prüft seitdem, dass
      jeder literale `paths`-Filterpfad existiert, und meldet PASS.
- [x] **T-006 Alt-Wiki in `llm-wiki` integriert.** Done 2026-11-04. Beleg:
      `docs/wiki-intern/` existiert nicht mehr; 103 Seiten liegen unter
      `llm-wiki/wiki/reference/`, Prüfskript meldet keine defekten Links.
      Siehe [Log](./log.md).
- [x] **T-000 LLM-Wiki initialisieren.** Done 2026-11-04. Beleg: `llm-wiki/` mit
      sechs Kernseiten und Bereichsseiten; Selbstprüfung per Link- und
      Index-Prüfskript ohne Befund (siehe [Log](./log.md)).
