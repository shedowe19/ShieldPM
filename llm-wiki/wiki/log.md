# Log

Append-only, neueste zuerst. Ein Eintrag pro relevanter Aktion, mit allen Feldern.

## [2026-12-06] finalisierung | QUAL-03, roadmap/final und Gesamtverifikation

- Command: Finalisierungsauftrag Roadmap, Worktree `repo-final`, Branch
  `roadmap/final` aus `fix/quality-incremental` @ `0df20a65`.
- Type: quality
- Areas affected: Migration-Timestamps, Quality-Workflow, Wiki,
  Gesamtverifikation.
- Files changed: `backend/test/ci/migration-timestamps.spec.js`,
  `backend/test/ci/fixtures/legacy-migration-timestamps.json`,
  `.github/workflows/lint-and-format.yml`, Wiki-Seiten.
- Wiki pages updated: [Projektzustand](./current-project-state.md),
  [Aufgaben](./tasks.md), [Migrationen](./data/migrations.md),
  [Tests](./testing/overview.md), [Changelog](./changelog.md),
  [ADR](./decisions/2026-12-06-migrations-zeitstempel-allowlist.md),
  [ADR-Index](./decisions/README.md), [Index](./index.md), diese Seite.
- New TODOs: T-048 (Finalbranch reviewen); T-047 erledigt.
- New bugs: keine neuen.
- New decisions: Historische doppelte Migration-Zeitstempel werden
  eingefroren, nicht umbenannt; der Guard blockiert neue Duplikate.
- Verification: Knex-Umbenennungsprobe bricht mit „directory is corrupt“;
  Guard mit Zusatzdatei rot, ohne Zusatzdatei 5/5 grün. Backend 352
  Dateien / 3.173 bestanden / 59 übersprungen; exakter CI-Befehl mit Coverage
  3/3 grün (79,73 Statements, 74,55 Branches, 80,69 Functions, 81,26 Lines);
  Frontend 230/1.098, Typecheck, Build und Budget PASS
  (119.898/1.209.152/16.837 B); E2E 14/14, A11y 5/5, Biome 680/685,
  Python 191, Dockerlint, Audit 0/0, Locale, Version und Wiki PASS.
  Nicht gepusht, keine PR, kein Merge nach `develop`.

## [2026-12-06] quality | QUAL-01/02: Strict-Subset und Analytics-Summary

- Command: Umsetzungsauftrag QUAL-01/02, Worktree `repo-qual`, Branch
  `fix/quality-incremental` aus `roadmap/integration` @ `3c9bd077`.
- Type: quality
- Areas affected: Backend-Typecheck, JSDoc-Typen der Eingabe-/Krypto-/Upload-
  Module, CI-Quality-Gate, Analytics-Summary, Wiki.
- Files changed: `backend/tsconfig.strict.json`,
  `backend/types/vendor-modules.d.ts`, `backend/test/ci/strict-type-subset.spec.js`,
  `backend/package.json`, `.github/workflows/lint-and-format.yml`,
  `backend/lib/{config,encrypted-json,encryption,error,host-input,host-response,host-traffic-policy,retired-host-metadata,upload-limits}.js`,
  `backend/logger.js`, `backend/internal/analytics.js`,
  `backend/internal/analytics-summary.js`.
- Wiki pages updated: [Projektzustand](./current-project-state.md),
  [Aufgaben](./tasks.md), [Tests](./testing/overview.md),
  [Analytics](./reference/module/analytics.md), [Changelog](./changelog.md),
  [ADR](./decisions/2026-12-06-incremental-strictness-module-boundaries.md),
  diese Seite.
- New TODOs: T-039 (Review des Qualitäts-Inkrements).
- New bugs: keine neuen.
- New decisions: Strict-Prüfung wächst als explizite Dateiliste; God-Module
  werden in getrennten Paketen geschnitten; Analytics-Summary ist der erste
  Schnitt.
- Verification: voller Strict-Scope 3.450 Fehler (mit `routes/`/`migrations/`
  4.883), Strict-Subset 223 → 0, globale `tsc --noEmit` und
  `tsc -p tsconfig.strict.json` Exit 0; Backend 351 Dateien / 3.168 bestanden
  / 59 übersprungen in 38,68 s; fokussierte Analytics-Tests 16/16; Biome 679
  Dateien; `git diff --check` und Wiki-Check PASS. Nicht gepusht, keine PR,
  kein Merge nach `develop`.

## [2026-12-06] integration | Roadmap-Abschluss: Pakete 1–10, API-Limiter und CI-Stabilität

- Command: Integrationsauftrag Roadmap-Abschluss, Worktree
  `repo-integration`, Branch `roadmap/integration` aus
  `fix/security-supplychain` @ `7f8b85a9`.
- Type: integration
- Areas affected: globaler API-Limiter, Analytics-Polling und Downsampling,
  JSON-Ausgabe, Backend-Testkonfiguration, Wiki.
- Files changed: `backend/app.js`, `backend/lib/express/api-rate-limit.js`,
  `backend/test/routes/api-rate-limit.spec.js`,
  `backend/test/app-json-spaces.spec.js`, `backend/vitest.config.js`, drei
  PGlite-Hook-Timeouts, `frontend/src/pages/Analytics/*` und die
  Wiki-/ADR-Seiten der beiden Branches.
- Wiki pages updated: [Projektzustand](./current-project-state.md),
  [Aufgaben](./tasks.md), [Tests](./testing/overview.md),
  [Changelog](./changelog.md), diese Seite.
- New TODOs: T-038 (Review und Freigabe der Integration).
- New bugs: keine neuen.
- New decisions: Die Stabilitätsbranches werden per `--no-ff` in den
  kumulativen Branch integriert; Konflikte werden additiv und ohne
  funktionale Änderung aufgelöst.
- Merge-Commits: `96de7375` (`fix/api-limiter-polling` @ `67821690`) und
  `1e72a86e` (`fix/ci-test-stability` @ `875bc435`).
- Conflicts: Textuelle Konflikte nur in Wiki-Seiten (`changelog.md`,
  `current-project-state.md`, `decisions/README.md`, `index.md`, `log.md`,
  `security/overview.md`, `tasks.md`, `testing/overview.md`); `backend/app.js`,
  `backend/vitest.config.js` und die Analytics-Dateien merged Git automatisch,
  sie wurden auf Inhaltsverlust geprüft.
- Verification: Backend `--maxWorkers=4` 3.164 bestanden / 59 übersprungen in
  39,72 s; exakter CI-Befehl `CI=true yarn test --run --coverage` dreimal grün
  (48,57 s, 48,53 s, 48,30 s), Coverage 79,72/74,58/80,65/81,25; Frontend 230
  Dateien / 1.098 Tests, Coverage 75,18/70,12/65,29/76,40; Typecheck, Build,
  Budget 119.898/1.209.152/16.837 B, E2E 14/14, A11y 5/5, Biome 676/685
  Dateien, Python 191 Tests, Dockerlint, Audit 0 Advisories, Locale, Version
  und Wiki-Check grün. 720-Request-Simulation ohne 429 und Login erreichbar.
  Nicht gepusht, kein Merge nach `develop`, keine PR.

## [2026-12-06] security/performance | Paket 10: SEC-08/09/10, P-11/P-12

- Command: Umsetzungsauftrag Paket 10, Branch `fix/security-supplychain` auf
  `fix/ci-hardening` @ `b0021439`; Worktree `repo-sec10`.
- Type: security
- Areas affected: Backend- und Frontend-Abhängigkeiten, Dependency-Audit im
  Quality-Workflow, Docker-/Caddy-Basis und native Binaries, Compose-Tags,
  AI-Settings-API, Git-Deploy-Status/Audit, Router-Animation, Bundle-Budget,
  internes Wiki.
- Files changed: `backend/package.json`, `backend/yarn.lock`,
  `frontend/package.json`, `frontend/yarn.lock`, `backend/internal/ai.js`,
  `backend/internal/git-deploy.js`, `backend/lib/host-input.js`,
  `backend/test/internal/{ai-config-read-errors,git-deploy-sync}.spec.js`,
  `backend/test/lib/host-input.spec.js`,
  `backend/test/ci/{lint-and-format-workflow,npm-package-constraints,update-shieldpm-node-runtime}.spec.js`,
  `frontend/src/{Router.tsx,Router.navigation.test.tsx}`,
  `frontend/src/components/AnimatedPage.tsx`, `frontend/src/pages/Settings/Ai.tsx`
  - Test, `frontend/src/api/backend/models.ts`, `frontend/tailwind.config.js`,
    `frontend/performance-budget.json`,
    `frontend/scripts/ci/check-bundle-budget.cjs`,
    `frontend/src/framer-motion-features.test.ts`, `Dockerfile`,
    `caddy/Dockerfile`, `rootfs/usr/local/bin/third-party-binaries.sh`,
    `scripts/install.sh`, `scripts/ci/audit-dependencies.mjs`,
    `scripts/tests/test_{audit_gate,third_party_binaries}.py`,
    `.github/workflows/lint-and-format.yml`, `compose.yaml`,
    `compose.easy.yaml`, `docker-compose.demo.yaml`, Wiki.
- Wiki pages updated: [Projektzustand](./current-project-state.md),
  [Aufgaben](./tasks.md), [Changelog](./changelog.md), [Index](./index.md),
  [Entscheidungen](./decisions/README.md), [Sicherheit](./security/overview.md),
  [Frontend](./frontend/overview.md),
  [Build und Release](./infrastructure/build-and-release.md),
  [Build (Tiefe)](./reference/entwicklung/build.md),
  [Deployment (Tiefe)](./reference/entwicklung/deployment.md),
  [AI-Agent (Tiefe)](./reference/module/ai-agent.md),
  [Git-Deploy (Tiefe)](./reference/module/git-deploy.md),
  [Frontend-Internas](./reference/ui/frontend-internas.md).
- New wiki pages: [ADR Supply-Chain und Secret-Hygiene](./decisions/2026-12-06-supply-chain-secret-hygiene.md).
- New TODOs: keine; T-045 dokumentiert das Paket. T-021 bleibt für die
  verbleibenden Tag-/Caddy-fmt-/Shell-EOL-Punkte offen, die Supply-Chain-Anteile
  sind mit T-045 belegt.
- New bugs: keine über die Audit-Befunde SEC-08/09/10 und P-11/P-12 hinaus.
- New decisions: High/Critical blockiert, Moderate/Low bleibt sichtbar;
  Artefakte werden zentral per Version+SHA-256 gepinnt; AI-Keys und Git-PATs
  verlassen die API nicht mehr; Navigation mountet ohne Exit-Wartezeit; das
  Budget wird anhand einer Neuvermessung angepasst.
- Open questions: Anubis veröffentlicht nur `.asc`-Signaturen ohne
  dokumentierten öffentlichen Schlüssel; der SHA-256-Pin ist verbindlich, eine
  zusätzliche Signaturprüfung bleibt offen.
- Next steps: Review des Branches; kein Push/Merge in diesem Paket.
- Verification: Backend 337 Dateien/3.161 Tests, Frontend 230/1.098, Typecheck,
  Build, Bundle-Budget 119.897/1.209.131/16.837 B, Biome beide Bäume,
  Shellcheck, Dockerlint, Python 191 Tests, Wiki PASS. Lockfiles mit
  `yarn install --ignore-scripts` in temporären Kopien erzeugt; Audit dort
  0 Advisories.

## [2026-12-06] ci/quality | Paket 9: QUAL-04/05, CI-01..03, TEST-01

- Command: Umsetzungsauftrag Paket 9, Branch `fix/ci-hardening` auf
  `fix/i18n-ux-docs` @ `947e5f83`.
- Type: ci
- Areas affected: Frontend-/Backend-Abhängigkeiten, Biome-Konfiguration,
  Dashboard-Tests, Vitest-Coverage, GitHub-Actions-Workflows für Quality,
  Docker, CodeQL und Dockerlint, internes Wiki.
- Files changed: `frontend/package.json`, `frontend/yarn.lock`,
  `frontend/vite.config.ts`, `frontend/biome.json`, drei Testdateien mit
  Komponenten-Factories, `AiChat.tsx`, `AnalyticsKpis.tsx`,
  `pages/Dashboard/{index,index.test,DashboardNotesWidget.test}`,
  `backend/package.json`, `backend/yarn.lock`, `backend/db.js`,
  `backend/migrate.js`, `backend/internal/certificate.js`,
  `backend/biome.json`, `backend/vitest.config.js`,
  `.github/workflows/{lint-and-format,docker,docker-latest,dockerlint,codeql}.yml`,
  `scripts/ci/{dockerlint.sh,check-app-version.mjs}`,
  `scripts/tests/test_dockerlint.py`, `backend/test/ci/{application-version,codeql-workflow}.spec.js`,
  Workflow-Vertragstests, Wiki.
- Wiki pages updated: [Projektzustand](./current-project-state.md),
  [Aufgaben](./tasks.md), [Changelog](./changelog.md), [Index](./index.md),
  [Entscheidungen](./decisions/README.md),
  [Build und Release](./infrastructure/build-and-release.md),
  [Tests](./testing/overview.md), [Build (Tiefe)](./reference/entwicklung/build.md),
  [Tests (Tiefe)](./reference/entwicklung/tests.md).
- New wiki pages: [ADR CI-/Qualitäts-Gates](./decisions/2026-12-06-ci-quality-hardening.md).
- New TODOs: T-021 und T-027 bleiben für Nginx-Basis/Tags/caddy-fmt/Shell-EOL
  bzw. `.yarnrc.yml`/Notices offen; T-044 dokumentiert den erledigten Teil.
- New bugs: keine neuen Produktfehler; die drei Biome-Fehler und der
  wirkungslose Versions-Stempel waren die Audit-Befunde.
- New decisions: Biome blockiert den vollständigen Baum, Versionen kommen nur
  aus `.version`/den Manifesten, CodeQL analysiert drei Sprachen, Hadolint ist
  gepinnt, Coverage nutzt globale plus Verzeichnis-Schwellen.
- Open questions: OCI-Label `org.opencontainers.image.version` ist nicht
  eingeführt; die Anwendungsversion bleibt über `/api` und die Manifeste
  sichtbar.
- Next steps: Review des Branches; kein Push/Merge in diesem Paket.
- Verification: Biome 674/684 Dateien Exit 0 mit `--error-on-warnings`;
  Backend 337 Dateien/3.157 Tests, Frontend 229/1.096, Python 184; Coverage
  81,24/74,57/80,62/79,70 bzw. 76,36/70,09/65,24/75,15; Typecheck, Build,
  Bundle-Budget, Locale-Check, Actionlint 1.7.12 und Dockerlint grün;
  `node scripts/ci/check-app-version.mjs` meldet `4.5.2`.

## [2026-12-06] i18n/ux/docs | Paket 8: I18N-01/02, UX-01, DOC-01..05, OPS-01

- Command: Umsetzungsauftrag Paket 8, Branch `fix/i18n-ux-docs` auf
  `fix/a11y-gate` @ `7d2fe708`.
- Type: fix
- Areas affected: API-Fehlerclient, Login/2FA/Setup, Locale-Check und
  Locale-Dateien, Dashboard-Zähler und Widgets, README, SECURITY.md,
  öffentliche Wiki-Doku, Demo-Compose, internes Wiki.
- Files changed: `frontend/src/api/backend/base.ts` + Test,
  `pages/Login/{index,TwoFAStep}.tsx` + neuer Locale-Test,
  `pages/Setup/index.tsx` + Test, `src/locale/lang/{en,de}.json`,
  `check-locales.cjs`, `src/locale/{README.md,IntlProvider.test.ts}`,
  `src/locale/lang/coverage.test.ts` (neu),
  `pages/Dashboard/{index,CertificateExpiryWidget,TopHostsWidget,DashboardNotesWidget}.tsx`
  - Tests, `hooks/useDashboardNotes.ts`, `README.md`, `SECURITY.md`,
    `docker-compose.demo.yaml`, `docs/wiki/{Backup-Restore,Configuration,Development}.md`,
    `docs/legal/Retention-Plan.md`, `GEMINI.md`.
- Wiki pages updated: [Projektzustand](./current-project-state.md),
  [Aufgaben](./tasks.md), [Changelog](./changelog.md), [Index](./index.md),
  [ADR-Index](./decisions/README.md), [Frontend](./frontend/overview.md),
  [API-Überblick](./api/overview.md), [Backend](./backend/overview.md),
  [Request-Lebenszyklus](./architecture/request-lifecycle.md),
  [Konfiguration](./infrastructure/configuration.md),
  [i18n (Tiefe)](./reference/ui/i18n.md),
  [Screens (Tiefe)](./reference/ui/screens.md),
  [Build (Tiefe)](./reference/entwicklung/build.md),
  [Instanzbackups (Modul)](./reference/module/instance-backups.md),
  [Instanzbackups (API)](./reference/api/instance-backups.md).
- New wiki pages: [ADR i18n/Dashboard](./decisions/2026-12-06-i18n-fallback-dashboard-states.md).
- New TODOs: keine; T-043 als erledigt belegt. T-024 (restliche Doku-Warnungen)
  und T-025 (native Reststrings in bg/es/it) bleiben offen.
- New bugs: keine über die Audit-Befunde I18N-01/02, UX-01 und DOC-/OPS-Drift
  hinaus.
- New decisions: [Lokalisierte API-Fehler, Locale-Fallback und
  Dashboard-Zustände](./decisions/2026-12-06-i18n-fallback-dashboard-states.md).
- Open questions: native Übersetzung der neuen Setup-Schlüssel für die zehn
  Fallback-Locales; keine Maschinenübersetzung.
- Next steps: Review des Branches `fix/i18n-ux-docs`; T-024/T-025 getrennt
  weiterführen; kein Merge/Push in diesem Paket.
- Verification: Commits `ab49013a` (I18N-01), `87c4b2dd` (I18N-02),
  `548c0a6e` (UX-01), `71f5c1f1` (Doku/Ops) und der abschließende
  GEMINI-Build-Kommandofix; Frontend-Suite 229 Dateien /
  1088 Tests, Typecheck, Build, Bundle-Budget (CSS 16.852/17.000 Bytes),
  E2E 14/14, `docker compose config` für Demo und Haupt-Compose,
  `node frontend/check-locales.cjs` (Exit 0) und `git diff --check` grün;
  Wiki-Check siehe Abschluss dieses Commits.

## [2026-12-06] a11y | Paket 7 WCAG-2.2-AA-Release-Gate (A11Y-01..06)

- Command: Umsetzungsauftrag Paket 7, Branch `fix/a11y-gate` auf
  `fix/build-accesslist-migrations` @ `eea24abe`.
- Type: a11y
- Areas affected: Design-Tokens/Theme, Badge/Button/Tabs/Toast/Card,
  Login/Setup/Dashboard, Proxy-Host-Dialog und dessen Formularfelder,
  Framer-Motion-Seitenübergänge, Playwright-Harness.
- Files changed: `frontend/src/index.css`, `tailwind.config.js`,
  `components/ui/{badge,button,card,toast}.tsx`, `pages/Login`,
  `pages/Setup`, `pages/Dashboard`, `modals/ProxyHost*`,
  `e2e/a11y-gate.spec.ts` (neu), `e2e/support/{axe,mock-api}.ts` (neu),
  diverse Statusfarben in Tabellen/Widgets, Tests und Wiki.
- Wiki pages updated: [Projektzustand](./current-project-state.md),
  [Aufgaben](./tasks.md), [Changelog](./changelog.md), [Index](./index.md),
  [ADR-Index](./decisions/README.md), [Frontend](./frontend/overview.md),
  [Tests](./testing/overview.md), [Theme & Styling](./reference/ui/theme.md),
  [Tests (Tiefe)](./reference/entwicklung/tests.md).
- New wiki pages: [ADR WCAG-2.2-AA-Release-Gate](./decisions/2026-12-06-wcag-a11y-release-gate.md).
- New TODOs: Screenreader-/Browser-Matrix und 200-%-Zoom als Restrisiko im
  `A11Y-GATE.md` und ADR vermerkt.
- New bugs: keine bestätigten nach dem Fix; der Vorher-Lauf belegte die
  Audit-Werte exakt.
- New decisions: semantische Status-Tokens, vollständiger Dokument-Axe-Gate,
  `aria-errormessage` für React Select, `useReducedMotion` zusätzlich zur
  CSS-Regel (siehe ADR).
- Open questions: keine blockierenden.
- Next steps: Review des gestackten Branches; kein Push/Merge.
- Verification: A11y-Gate 3/3 grün (15,38 s/15,47 s/14,47 s; 14 Scans,
  0 serious/critical, 1× minor `empty-table-header`), volle E2E-Suite 14/14,
  Frontend-Suite 1074/1074, Typecheck, Build, Bundle-Budget PASS, Wiki-Check
  PASS; Vorher/Nachher-Axe in `A11Y-GATE.md`.

## [2026-12-06] performance | Paket 6 Build/Access-List/Migrationen (P-08, P-04, P-13)

- Command: Umsetzungsauftrag Paket 6, Branch `fix/build-accesslist-migrations`
  auf `fix/analytics-sqlite` @ `56ce4b9a`.
- Type: performance
- Areas affected: Dockerfile/.dockerignore, Access-List-API und -Frontend,
  Knex-Migrationen für Passwort-Hashes, Domain-Claims und `access_list_id`-
  Indizes.
- Files changed: `Dockerfile`, `.dockerignore`,
  `backend/internal/access-list.js`, `backend/routes/nginx/access_lists.js`,
  `backend/lib/bcrypt-batch.js` (neu), `backend/lib/bcrypt-hash-worker.js` (neu),
  `backend/migrations/20260116000000_hash_access_list_passwords.js`,
  `backend/migrations/20261017190200_add_host_domain_claims.js`,
  `backend/migrations/20261206092000_add_access_list_id_indexes.js` (neu),
  OpenAPI-Schemas, Frontend-API/Hook/Tabelle/Selector und Tests.
- Wiki pages updated: [Access-Lists](./reference/module/access-lists.md),
  [Migrationen](./data/migrations.md), [Build und Release](./infrastructure/build-and-release.md),
  [Projektzustand](./current-project-state.md), [Aufgaben](./tasks.md),
  [Changelog](./changelog.md), [Index](./index.md), [ADR-Index](./decisions/README.md).
- New wiki pages: [ADR Build-/Access-List-/Migrations-Performance](./decisions/2026-12-06-build-accesslist-migrations-performance.md).
- New TODOs: keine.
- New bugs: keine bestätigten; P-13-Claim-Verdacht war bei 10.000 Domains kein
  Minutenblocker, wurde aber idempotent und gechunkt.
- New decisions: Pagination opt-in und bcrypt-Worker-Pool (siehe ADR).
- Open questions: keine.
- Next steps: Review des gestackten Branches; kein Push/Merge.
- Verification: siehe `BUILD-ACCESSLIST-MIGRATIONS.md`; volle Backend-Suite,
  Frontend-Suite, Typecheck, Build und Wiki-Check werden dort belegt.

## [2026-12-06] fix | SEC-02/05-Integrationskorrekturen vor Paket-5-Abnahme

- Command: Abnahme-Nacharbeit auf `fix/analytics-sqlite`; keine neuen Branches.
- Type: fix
- Areas affected: deutsches Terminal-Audit-Label, SEC-02-Upstream-Grenzen-
  Audit, Frontend-Audit-Aktionsenum, Regressionstest.
- Files changed: `frontend/src/locale/lang/de.json`,
  `frontend/src/locale/lang/en.json`, `frontend/src/types/enums.ts`,
  `backend/internal/nginx.js`,
  `backend/test/internal/upstream-rebinding.spec.js`.
- Wiki pages updated: [Projektzustand](./current-project-state.md),
  [Aufgaben](./tasks.md), [Changelog](./changelog.md).
- New wiki pages: keine.
- New TODOs: keine.
- New bugs: keine; die vier auf `fd93c537` reproduzierbaren Vertragsfehler
  sind geschlossen.
- New decisions: keine.
- Open questions: keine.
- Next steps: Review des kumulativen Branches; kein Push/Merge.
- Verification: volle Frontend-Suite 224 Dateien / 1061 Tests, Frontend-
  Typecheck, volle Backend-Suite 3128/58, Wiki-Check PASS.

## [2026-12-06] performance | Analytics-/SQLite-Paket 5 (P-02, P-03, P-05, P-06, P-09, P-10)

- Command: Umsetzungsauftrag Paket 5, Branch `fix/analytics-sqlite` auf
  `fix/security-secrets-at-rest` @ `fd93c537`.
- Type: performance
- Areas affected: Analytics-Summary und -Serien, Chart-Downsampling, SQLite-
  Verbindung, `host_domain`-Index, Audit-Retention, globale Analytics-API.
- Files changed: `backend/internal/analytics.js`,
  `backend/internal/audit-log.js`, `backend/lib/analytics-range.js`,
  `backend/lib/analytics-response.js`, `backend/lib/sqlite-pragmas.js` (neu),
  `backend/routes/analytics.js`, `backend/routes/nginx/analytics.js`,
  `backend/db.js`, Migration
  `20261206091000_add_host_domain_proxy_host_index.js` (neu),
  `frontend/src/pages/Analytics/analytics-series.ts` (neu),
  `frontend/src/pages/Analytics/useAnalyticsData.ts`, Tests und Wiki.
- Wiki pages updated: [Analytics](./reference/module/analytics.md),
  [Datenbank](./reference/daten/datenbank.md),
  [Migrationen](./reference/daten/migrationen.md),
  [Migrationen (Synthese)](./data/migrations.md),
  [Projektzustand](./current-project-state.md), [Aufgaben](./tasks.md),
  [Changelog](./changelog.md), [Index](./index.md),
  [ADR-Index](./decisions/README.md).
- New wiki pages:
  [ADR Analytics-/SQLite-Performance](./decisions/2026-12-06-analytics-sqlite-performance.md).
- New TODOs: keine.
- New bugs: keine durch Paket 5; der vorbestehende Frontend-Fehler in
  `audit-log-object-types.test.ts` bleibt außerhalb des Pakets.
- New decisions: 120-s-Detailcache statt Dimensions-Rollup; 5-Minuten-Buckets
  für 24 h; WAL/NORMAL bei Pool 1/1; String-Cutoff und 5.000er-Batches für die
  Audit-Retention; SQL-Gruppierung plus 31-Tage-Limit für die globale Serie.
- Open questions: ob ein späterer Dimensions-Rollup bei deutlich größeren
  Installationen nötig wird.
- Next steps: Review des gestackten Branches; Merge erst nach dem
  Security-Stack; Überschneidung mit dem Frontend-Analytics-Polling der
  Stabilitätsbranches prüfen.
- Verification: volle Backend-Suite 3127 passed / 58 skipped mit
  `--maxWorkers=4`; Frontend 223 Dateien / 987 Tests grün ohne die auf der Basis
  bereits fehlschlagende `audit-log-object-types.test.ts`; Backend- und
  Frontend-Typecheck, Frontend-Produktionsbuild und Wiki-Check PASS;
  Messungen in `ANALYTICS-SQLITE.md` im Arbeitsverzeichnis.

## [2026-12-06] security | SEC-06: Feldweise Verschlüsselung sensibler JSON-/Meta-Werte

- Command: Umsetzungsauftrag Paket 4, Branch
  `fix/security-secrets-at-rest` auf
  `fix/security-hardening2-integration` @ `572c7bbd`.
- Type: security
- Areas affected: DDNS-Provider-Konfiguration, Access-List-SSO-Metadaten,
  Zertifikats-Metadaten, Objection-Modelle, Re-Encrypt-/Backfill-CLI,
  öffentliche und interne Doku.
- Files changed: `backend/lib/encrypted-json.js` (neu),
  `backend/models/ddns_provider.js`, `backend/models/access_list.js`,
  `backend/models/certificate.js`, `backend/lib/service-credentials.js`,
  `backend/internal/certificate.js`,
  `backend/scripts/rotate-encryption-key.js`, `docs/wiki/Security.md`,
  `llm-wiki/wiki/**`.
- Wiki pages updated: [Sicherheit](./security/overview.md),
  [Secrets & Sicherheit](./reference/konfiguration/secrets-und-sicherheit.md),
  [DDNS](./reference/module/ddns.md),
  [DDNS-Provider](./reference/module/ddns-provider.md),
  [Access-Lists](./reference/module/access-lists.md),
  [Zertifikate](./reference/module/zertifikate.md),
  [Projektzustand](./current-project-state.md), [Aufgaben](./tasks.md),
  [Changelog](./changelog.md), [Index](./index.md),
  [ADR-Index](./decisions/README.md).
- New wiki pages:
  [ADR JSON-/Meta-Verschlüsselung](./decisions/2026-12-06-verschluesselung-json-secrets.md).
- New TODOs: optionaler Start-Check für verbleibenden Klartext; weitere
  Meta-Felder nur mit Beleg aufnehmen.
- New bugs: keine bestätigten.
- New decisions: feldweise `v2`-Envelope statt Spaltenverschlüsselung;
  Klartext nur lesend für Bestandsdaten; Backfill ohne Previous-Key; Rotation
  erfasst die neuen Pfade; Fail-closed bei ungültigem Ciphertext.
- Open questions: ob ein automatischer Start-Backfill für sehr große
  Zertifikatsbestände sinnvoll ist.
- Next steps: Review des gestackten Branches; Merge erst nach dem
  Security-Integrationsbranch.
- Verification: `encrypted-json.spec.js` (7 Tests),
  `encrypted-json-postgres.spec.js` (1 Test auf einer echten eingebetteten
  PostgreSQL-Engine), `secrets-at-rest-models.spec.js` (6 Tests),
  `encryption-rotation-script.spec.js` (5 Tests inklusive Key-Rotation und
  Fail-closed), `service-credentials.spec.js` (17 Tests); volle Backend-Suite
  3111 passed / 58 skipped mit `--maxWorkers=4`; Backend-Typecheck sauber;
  Wiki-Check PASS.

## [2026-12-06] security | SEC-05 + SEC-04 integriert und kombiniert geprüft

- Command: Nacharbeit Paket 3, Integrationsbranch
  `fix/security-hardening2-integration` direkt von
  `fix/security-hotfix-integration` @ `e7c631cc`; Merge von
  `fix/security-terminal-hostkey` (`99d2236f`) und `fix/security-ai-schema`
  (`a63d2af0`) mit `--no-ff`.
- Type: security
- Areas affected: kombinierte Host-Validierung, Terminal-Host-Key-Pinning,
  AI-/Rate-Limit-Vertrag, Wiki und öffentliche Doku.
- Files changed: `backend/lib/host-input.js` (Terminal-Ziel-Validierung und
  `adv_limit_req_unit` automatisch zusammengeführt und geprüft),
  `backend/test/schema/fourth-published-contracts.spec.js` (beide
  Vertragstests additiv behalten), Wiki-Seiten `changelog`,
  `current-project-state`, `decisions/README`, `index`, `log`,
  `security/overview`, `tasks` (additiv).
- Wiki pages updated: [Sicherheit](./security/overview.md),
  [Aufgaben](./tasks.md), [Changelog](./changelog.md), [Index](./index.md),
  [ADR-Index](./decisions/README.md), [Projektzustand](./current-project-state.md).
- New wiki pages: keine.
- New TODOs: keine.
- New bugs: keine bestätigten.
- New decisions: keine neuen; beide ADRs bleiben `accepted`.
- Open questions: keine neuen.
- Next steps: Review des Integrationsbranches; Merge nach `develop` erst nach
  dem Security-Integrationsbranch.
- Verification: fokussierte Kombination 122 Tests grün; volle Backend-Suite
  3094 passed / 58 skipped (3152 Tests, 319 Dateien passed, 11 skipped) mit
  `--maxWorkers=4`; Backend- und Frontend-Typecheck sauber;
  `EventFormatter.test.tsx` 101 passed; Wiki-Check PASS.

## [2026-12-06] security | SEC-05: Terminal-SSH-Host-Key-Pinning und Ziel-Policy

- Command: Umsetzungsauftrag Paket 3, Branch
  `fix/security-terminal-hostkey` auf `fix/security-hotfix-integration`
  @ `e7c631cc`.
- Type: security
- Areas affected: Terminal-SSH-Verbindung, Proxy-Host-Validierung,
  Datenbankschema, Audit-Log, OpenAPI, öffentliche Proxy-Host-Doku.
- Files changed: `backend/internal/terminal.js`,
  `backend/internal/proxy-host.js`, `backend/lib/host-input.js`,
  `backend/lib/terminal-host-key.js`, `backend/lib/security-events.js`,
  `backend/models/proxy_host.js`,
  `backend/migrations/20261206090000_add_terminal_host_key.js`,
  `backend/routes/nginx/proxy_hosts.js`, `backend/schema/**`,
  `frontend/src/types/enums.ts`, `frontend/src/api/backend/models.ts`,
  `frontend/src/locale/lang/en.json`, `docs/wiki/Proxy-Hosts.md`,
  `docs/wiki/Security.md`.
- Wiki pages updated: [Terminal](./reference/module/terminal.md),
  [Sicherheit](./security/overview.md), [Aufgaben](./tasks.md),
  [Changelog](./changelog.md), [Index](./index.md), [ADR-Index](./decisions/README.md).
- New wiki pages:
  [ADR Host-Key-Pinning](./decisions/2026-12-06-terminal-hostkey-pinning.md).
- New TODOs: optionaler UI-Reset-Knopf, Pin-Export für Disaster Recovery,
  Multi-Address-Failover-Test.
- New bugs: keine bestätigten.
- New decisions: TOFU-Pin in eigener, nur service-geschriebener Spalte;
  expliziter Reset statt Auto-Repin; `terminal_host` an beiden Grenzen
  validiert.
- Open questions: Umgang mit mehreren A/AAAA-Antworten und Key-Failover.
- Next steps: Review und Merge erst nach dem Security-Integrationsbranch.
- Verification: `terminal-hostkey.spec.js` (5 Tests mit echtem ssh2-Server und
  zwei Host-Keys), `terminal-host-key.spec.js`, `host-input.spec.js`,
  `proxy-host.spec.js`, `fourth-published-contracts.spec.js`,
  `terminal-host-key`-Migrationstest; gezielter Lauf 48 Tests grün.

## [2026-12-06] security | SEC-04: AI-/Rate-Limit-Vertrag und Lua-Härtung

- Command: Umsetzungsauftrag Paket 3, Branch `fix/security-ai-schema` auf
  `fix/security-hotfix-integration` @ `e7c631cc`.
- Type: security
- Areas affected: AI-Tool-Schema, Host-Validierung, GitOps-/Revisionspfade,
  Anubis-Nginx-Template, öffentliche Doku.
- Files changed: `backend/internal/ai/tools.js`, `backend/lib/host-input.js`,
  `backend/lib/host-traffic-policy.js`, `backend/templates/proxy_host.conf`,
  `docs/wiki/{AI-Agent,Request-Rate-Limiting}.md`.
- Wiki pages updated: [AI-Agent](./reference/module/ai-agent.md),
  [Proxy-Host](./reference/module/proxy-host.md),
  [Sicherheit](./security/overview.md), [Aufgaben](./tasks.md),
  [Changelog](./changelog.md), [Index](./index.md), [ADR-Index](./decisions/README.md).
- New wiki pages:
  [ADR AI-/Rate-Limit-Vertrag](./decisions/2026-12-06-ai-rate-limit-contract.md).
- New TODOs: AI-Schema aus API-Komponenten generieren; Rate/Burst auch im
  HTTP-Schema strenger begrenzen.
- New bugs: keine bestätigten.
- New decisions: Ein Enum an API-, AI-, GitOps- und Revisionsgrenze; Lua-Ausgabe
  über `luaString` und `plus: 0`.
- Open questions: Bedingte Ausnutzung nur mit AI + Anubis + bestätigtem
  Tool-Call; genereller Schema-Generator bleibt offen.
- Next steps: Review und Merge erst nach dem Security-Integrationsbranch.
- Verification: Gezielter Lauf `ai-tool-security.spec.js`,
  `host-input.spec.js`, `host-template-injection.spec.js`,
  `host-traffic-policy.spec.js`, `fourth-published-contracts.spec.js` grün;
  voller Backend-Lauf und Wiki-Check siehe Abschlussbericht.

## [2026-12-06] security | Security-Hotfix A für SEC-01, SEC-03 und SEC-07

- Command: Umsetzungsauftrag „Security-Hotfix-Paket, Branch A“ auf Basis
  `develop` @ `9c781a92`.
- Type: security
- Areas affected: Proxy-Host-Maintenance, Nginx-/HTML-Templateausgabe,
  Upstream-Pools, Pool-Status, manueller Monitor-Check, Zertifikats- und
  Avatar-Multipart-Uploads, API-Berechtigungen, GitOps-/Revisionsvalidierung.
- Files changed: `backend/lib/host-input.js`, `backend/lib/utils.js`,
  `backend/lib/host-traffic-policy.js`, `backend/lib/trusted-host-policies.js`,
  `backend/lib/upload-limits.js`, `backend/internal/proxy-host*.js`,
  `backend/internal/host-traffic-policy.js`, `backend/internal/gitops.js`,
  `backend/internal/host-revisions.js`, `backend/routes/nginx/certificates.js`,
  `backend/routes/users.js`, Templates und Schema.
- Wiki pages updated: [Sicherheit](./security/overview.md),
  [Proxy-Host](./reference/module/proxy-host.md),
  [Upstream-Pools](./reference/module/upstream-pools.md),
  [Zertifikate](./reference/module/zertifikate.md),
  [Aufgaben](./tasks.md), [Changelog](./changelog.md), diese Seite.
- New TODOs: T-035 (Review, Merge, Deployment).
- New bugs: keine neuen; SEC-01/03/07 aus dem unabhängigen Audit behoben.
- New decisions: Maintenance akzeptiert nur SQL-/ISO-Datetime; Multipart
  erlaubt einen Parser-Slot über dem Business-Limit, damit die Route eine
  Überschreitung ablehnen kann.
- Verification: fokussierte Tests grün; Backend-Suite
  `yarn test --run --maxWorkers=4` mit 3.051 bestandenen und 58 übersprungenen
  Tests; `nginx -t` im temporären `nginx:alpine`-Container für das gerenderte
  Host-Template mit Audit-Payload und einem injizierten ungültigen Direktiven-
  Namen erfolgreich. Nicht gepusht.

## [2026-12-06] security | Security-Hotfix B für SEC-02

- Command: Umsetzungsauftrag „Security-Hotfix-Paket, Branch B“ auf Basis
  `develop` @ `9c781a92`.
- Type: security
- Areas affected: `forward_host`, Custom-Locations, Streams, DNS-Auflösung,
  Private-/Reserved-Grenze, IPv6-Verhalten, Admin-Ausnahme.
- Files changed: `backend/lib/host-input.js`,
  `backend/test/lib/upstream-ssrf.spec.js`,
  `backend/test/lib/host-input.spec.js`.
- Wiki pages updated: [Sicherheit](./security/overview.md),
  [Proxy-Host](./reference/module/proxy-host.md),
  [Stream](./reference/module/stream.md),
  [Aufgaben](./tasks.md), [Changelog](./changelog.md), diese Seite.
- New TODOs: T-035 (Review, Merge, Deployment).
- New bugs: SEC-02 aus dem unabhängigen Audit behoben.
- New decisions: [Private-Upstream-Grenze](./decisions/2026-12-06-private-upstream-grenze.md).
- New bugs: DNS-Rebinding nach dem Speichern wurde im Nachgang als realer Bypass
  erkannt und durch Render-Pinning plus Startup-Repin geschlossen.
- Verification: `upstream-rebinding.spec.js` 7/7, `upstream-ssrf.spec.js` 17/17
  und `host-input.spec.js` 8/8 grün; Backend-Suite `yarn test --run
--maxWorkers=4` mit 3.034 bestandenen und 58 übersprungenen Tests. Nicht
  gepusht.

## [2026-12-06] fix | API-Limiter getrennt und Analytics-Polling gedrosselt

- Command: Umsetzungsauftrag „Paket 2: API-Selbstsperre und CI-Stabilität“,
  Branch 1.
- Type: fix
- Areas affected: globaler API-Limiter, Analytics-Polling, JSON-Ausgabe.
- Files changed: `backend/app.js`, `backend/lib/express/api-rate-limit.js`,
  `backend/test/routes/api-rate-limit.spec.js`,
  `backend/test/app-json-spaces.spec.js`,
  `frontend/src/pages/Analytics/useAnalyticsLiveMetrics.ts`,
  `frontend/src/pages/Analytics/useAnalyticsData.ts` und die zugehörigen Tests.
- Wiki pages updated: [Request-Lebenszyklus](./architecture/request-lifecycle.md),
  [Sicherheit](./security/overview.md),
  [Secrets & Sicherheit](./reference/konfiguration/secrets-und-sicherheit.md),
  [Express-Middleware](./reference/architektur/express-middleware.md),
  [Analytics](./reference/module/analytics.md),
  [Frontend-Internas](./reference/ui/frontend-internas.md),
  [ADR](./decisions/2026-12-06-api-limiter-polling.md), [Aufgaben](./tasks.md),
  [Changelog](./changelog.md), diese Seite.
- New TODOs: T-036 (Review und Merge des Branches).
- New bugs: keine neuen; die Befunde P-01 und P-07 sind mit
  Regressionstests am Code behoben.
- New decisions: Reads und Writes haben getrennte Limiter; Analytics pollt
  5 s/30 s; JSON bleibt nur außerhalb der Produktion eingerückt.
- Verification: Backend-Suite `yarn test --run --coverage --maxWorkers=4` mit
  3.013 bestandenen und 58 übersprungenen Tests in 53,19 s; Frontend-Suite mit
  1.054 bestandenen Tests in 18,10 s; Backend- und Frontend-Typecheck grün;
  Biome für die geänderten Dateien grün; Wiki-Prüfung PASS. Nicht gepusht.

## [2026-12-06] fix | Backend-CI mit Timeouts und vier Workern stabilisiert

- Command: Umsetzungsauftrag „Paket 2: API-Selbstsperre und CI-Stabilität“,
  Branch 2.
- Type: fix
- Areas affected: Backend-Testkonfiguration, PGlite-Hooks, CI-Quality-Gate.
- Files changed: `backend/vitest.config.js`,
  `backend/test/internal/access-list-activation.spec.js`,
  `backend/test/internal/host-revisions.spec.js`,
  `backend/test/internal/sixth-nginx-current-state.spec.js`.
- Wiki pages updated: [Tests](./testing/overview.md),
  [Tests (Tiefe)](./reference/entwicklung/tests.md),
  [Build und Release](./infrastructure/build-and-release.md),
  [ADR](./decisions/2026-12-06-ci-test-stability.md), [Aufgaben](./tasks.md),
  [Changelog](./changelog.md), diese Seite.
- New TODOs: T-037 (Review und Merge des Branches).
- New bugs: keine neuen; die beobachteten Hook-/Test-Timeouts unter Last sind
  durch realistische Grenzen und eine feste Parallelität adressiert.
- New decisions: 30 Sekunden Hook-, 15 Sekunden Test-Timeout und vier Worker;
  keine Coverage-Schwellen, Skips oder Retries wurden verändert.
- Verification: Der exakte CI-Befehl `CI=true yarn test --run --coverage` lief
  dreimal hintereinander grün: 56,5 s, 56,1 s und 57,1 s Wandzeit, jeweils
  3.010 bestandene und 58 übersprungene Tests in 322 Dateien; Coverage
  unverändert bei 79,18 % Statements und 80,69 % Lines. Dieselbe Dreifachserie
  unter `taskset -c 0-3` (vier vCPU) bestand mit 57,7 s, 57,9 s und 57,6 s.
  Fokussierter Lauf der fünf zuvor betroffenen Dateien: 72 bestanden,
  8 übersprungen. Nicht gepusht.

## [2026-11-23] fix | Certbot-Erneuerung überlebt die ACME-Poll-Deadline

- Command: "check das mal bitte" zum Certbot-Fehler auf der nativen Installation.
- Type: fix
- Areas affected: Certbot-Ausführung, automatische und manuelle
  Zertifikatserneuerung, Wildcard-/DNS-01-Zertifikate, Zertifikatsrouten.
- Files changed: `backend/lib/utils.js`, `backend/routes/nginx/certificates.js`,
  `backend/test/lib/utils-hardening.spec.js`.
- Wiki pages updated: [Certbot](./reference/module/certbot.md),
  [Changelog](./changelog.md), diese Seite.
- New TODOs: keine.
- New bugs: Auf dem nativen LXC-Host beendete das 15-Minuten-Budget
  `certbot renew` für das Wildcard-Zertifikat #28 per `SIGKILL`, während
  Certbot bei ZeroSSL noch auf die DNS-Autorisierung wartete. ZeroSSL
  antwortet auf eine pending DNS-Challenge mit `Retry-After: 86400`; Certbot
  wartet bis zu seiner 30-Minuten-Poll-Deadline. Die Erneuerung schlug dadurch
  bei jedem Lauf fehl. Behoben in `9fa0db34`.
- New decisions: Certbot bekommt 60 Minuten (`CERTBOT_EXEC_TIMEOUT_MS`);
  beide Zertifikatsrouten verwenden dasselbe Budget plus eine Minute. Die
  gemeinsame Prozesssperre bleibt bestehen.
- Verification: `utils-hardening.spec.js` 22/22 grün, `tsc --noEmit` ohne
  Ausgabe, Biome ohne Befund. Auf dem Host wurde #28 direkt mit derselben
  Certbot-Konfiguration bis 2027-02-21 erneuert, die Datenbankzeile
  aktualisiert und nginx neu geladen. #29 wurde ebenfalls bis 2027-02-21
  erneuert; nginx liefert das neue Wildcard-Zertifikat für die `.eu`-Hosts aus,
  beide Datenbankzeilen stehen auf dem neuen Ablaufdatum.

## [2026-11-23] fix | Native systemd-Einheit mit dem Appliance-Layout verträglich

- Command: "ShieldPM-Dienst startet auf der nativen LXC-Installation nicht (226/NAMESPACE), bitte prüfen und beheben".
- Type: fix
- Areas affected: native Installation, systemd-Unit, Startkette, Updater,
  WireGuard, eingebautes Terminal, Regressionstest.
- Files changed: `rootfs/usr/lib/systemd/system/shieldpm.service`,
  `scripts/tests/test_native_maintenance.py`.
- Wiki pages updated: [Laufzeit](./infrastructure/runtime.md),
  [Changelog](./changelog.md), diese Seite.
- New TODOs: keine.
- New bugs: `ReadWritePaths=/var/lib/letsencrypt` fehlte auf der nativen
  Installation und beendete die Unit mit `226/NAMESPACE`; nach dem Anlegen
  blockierte `ProtectSystem=full` die Startschreibzugriffe auf
  `/etc/logrotate`, `/etc/tor/torrc` und `/usr/local/nginx/conf`.
  `ProtectKernelTunables` hätte die WireGuard-`sysctl`-Aufrufe blockiert,
  `RestrictSUIDSGID` die Paketverwaltung im Terminal. Behoben in `e850141e`.
- New decisions: Die native Unit setzt keine schreibgeschützten Systempfade;
  die Container-/VM-Grenze ist die Dateisystemgrenze. Es bleiben
  `NoNewPrivileges`, `PrivateTmp`, `ProtectControlGroups`, `RestrictRealtime`,
  `LockPersonality` und `UMask=0022`.
- Verification: `systemd-analyze verify` auf dem LXC-Host ohne Befund; Unit
  `active`, `NRestarts=0`, Ports 80/443/81 lauschen, `/` und `/api/` liefern
  HTTP 200; `NativeServiceSandboxTests` 2/2 grün.

## [2026-11-23] security | Branch-Protection, Rechtstemplates, Restore und interner Pentest

- Command: "Die verbleibenden Nachweise (Live-Restore, Pentest, AVV, Branch-Protection) mach das jetzt".
- Type: security
- Areas affected: GitHub-Rulesets, Repository-Sicherheit, Recht/Datenschutz, lokale Betriebsverifikation.
- Files changed: `docs/legal/*` (AVV, SCC/TIA, Retention, DSAR, Subprocessors, Restore-Drill, Pentest-Report), `llm-wiki`-Seiten, `backend/app.js`, `backend/lib/request-context.js`, neuer IP-Test.
- Wiki pages updated: [Sicherheit](./security/overview.md), [Aufgaben](./tasks.md), diese Seite.
- New TODOs: T-029 auf den unabhängigen Pentest reduziert; T-031 (produktive Schlüsselrotation) bleibt blockiert.
- New bugs: Rate-Limiter lieferte hinter Unix-Socket HTTP 500, weil `req.ip` fehlte; behoben und getestet.
- Verification: Rulesets `Protect develop`/`Protect release tags` aktiv, Secret Scanning/Push Protection und Dependabot Security Updates an; lokaler Restore-Drill bestanden (Host gelöscht und wiederhergestellt); interner Pentest 20/20 bestanden.

## [2026-11-23] performance | P2-Analytics-Rollup, Retention-Gate und Query-Switch

- Command: "P2 analytics-scaling work: hourly rollup, retention gate and long-range query switch".
- Type: performance
- Areas affected: Analytics-Ingestion, Datenbank (SQLite/MariaDB/PostgreSQL),
  Analytics-API, Retention, Startkette, öffentliche Analytics-Doku.
- Files changed: `backend/internal/analytics.js`,
  `backend/internal/analytics-rollup.js` (neu), `backend/lib/analytics-rollup.js`
  (neu), `backend/lib/analytics-query.js` (neu),
  `backend/lib/analytics-retention.js` (neu), Modelle `analytics_hourly` und
  `analytics_rollup_state` (neu), Migration
  `20261123000002_add_analytics_hourly_rollup.js`, `routes/analytics.js`,
  `routes/nginx/analytics.js`, `index.js`, `index-dev.js`,
  `docs/wiki/Analytics.md`, bestehende Starttests (Rollup-Mock).
- Wiki pages updated: [Analytics](./reference/module/analytics.md),
  [Nginx-Analytics-Routen](./reference/api/nginx-analytics.md),
  [Projektzustand](./current-project-state.md), [Aufgaben](./tasks.md),
  [Changelog](./changelog.md), diese Seite.
- New TODOs: keine; T-032 ist erledigt.
- New bugs: keine neuen offenen Fehler. Bekannte Grenze: Der erste Lauf nach
  einem langen Ausfall verarbeitet höchstens 72 Stunden pro Lauf; ältere
  Stunden ohne Detailzeilen werden übersprungen und geloggt.
- New decisions: `analytics_hourly` trägt `bucket_key` statt einer Teilmenge
  über die nullable `proxy_host_id`; der Rollup schreibt mit Set-Semantik und
  Wasserzeichen; Rohdetail-Löschung endet am committeten Rollup-Stand; das
  späte Fenster schrumpft mit `ANALYTICS_DETAILED_RETENTION_HOURS`, damit keine
  teilweise gelöschte Stunde neu aggregiert wird.
- Verification: `vitest` 137 Tests im gezielten Analytics-, Migrations- und
  Startlauf grün, davon 50 neue Rollup-/Query-/Retention-/Migrations-Tests;
  `tsc --noEmit` ohne Ausgabe; Biome auf allen geänderten Backend-Dateien ohne
  Befund (nur Schema-Versionshinweis der bestehenden `biome.json`).

## [2026-11-23] security | T-033 Sicherheitsdetektion umgesetzt

- Command: "P2 detection-engineering work for ShieldPM".
- Type: security
- Areas affected: Audit-Kontext, Auth/OIDC/Token, 2FA, Benutzerverwaltung,
  Zertifikate/ACME, WireGuard, Terminal, GitOps, Git-Deploy, Docker-Discovery,
  ChatOps, Incident-/Notification-Pfad, OpenAPI, oeffentliche und interne Doku.
- Files changed: `lib/security-events.js`, `internal/security-detection.js`,
  `models/security_incident.js`, Migration `security_detection`, Audit-Aufrufe
  in `routes/{tokens,oidc,2fa,incidents}.js`, `internal/{auth-session-service,
certificate,chat,docker,git-deploy,gitops,terminal,user,incidents}.js`,
  `routes/nginx/{certificates,cloudflared,wireguard}.js`.
- Wiki pages updated: [Sicherheit](./security/overview.md),
  [Audit-Log](./reference/verwaltung/audit-log.md), [Aufgaben](./tasks.md),
  [Changelog](./changelog.md), diese Seite.
- New TODOs: keine; verbleibende Grenzen (SIEM-Push, Hash-Kette, Host-/FIM)
  stehen in T-033 und in der Sicherheitsseite.
- New bugs: keine neuen offenen Fehler.
- New decisions: Detection liest den Audit-Stream statt jeden Aufrufer zu
  aendern; Incidents sind eine eigene Tabelle, weil `monitor_incident` an einen
  Proxy-Host gebunden ist; Zustellung bleibt beim vorhandenen
  Notification-Target-Pfad; Regel-IDs sind stabil (`SPM-*`).
- Verification: Neue Tests `security-detection.spec.js` (27),
  `security-event-audit.spec.js` (4), `two-factor-audit.spec.js` (2),
  `wireguard-export-audit.spec.js` (2), `audit-log-request-context.spec.js`
  (7) und `certificate-lifecycle.spec.js` (Download-Audit) gruen;
  `tsc --noEmit` gruen; Biome auf 32 geaenderten Dateien ohne Befund;
  `node validate-schema.js` "Schema is valid". Bestehende plattformbedingte
  Windows-Fehler in `csrf-session-transitions` (Duo-Cookie) und vier
  GitOps-Pfadtests sind unveraendert und nicht durch diesen Branch verursacht.

## [2026-11-23] security | T-030 umgesetzt: Signatur, SBOM, Rotation, Step-up

- Command: "Hast du alle Fehler behoben? habe ja alle gesagt".
- Type: security
- Areas affected: CI/Release, Verschlüsselung, OIDC/2FA, KI-Budget, Settings-UI.
- Files changed: `docker.yml`, `docker-latest.yml`, `lib/encryption.js`,
  `scripts/rotate-encryption-key.js`, `2fa-service.js`, `internal/setting.js`,
  `routes/oidc.js`, `internal/ai/usage.js`, Migration `ai_token_usage`,
  OIDC-Step-up im Login, OIDC-Settings-Tab.
- Wiki pages updated: [Sicherheit](./security/overview.md),
  [Aufgaben](./tasks.md), [Changelog](./changelog.md), diese Seite.
- New TODOs: T-031 (produktive AES-Rotation auf der laufenden Instanz).
- New bugs: keine neuen offenen Fehler.
- New decisions: Ciphertext ist `v2:<key-id>:...`; alte Envelopes bleiben
  lesbar; Previous-Key nur während der Rotation; TOTP-/Duo-/OIDC-Secrets werden
  verschlüsselt gespeichert; das KI-Tagesbudget liegt in der Datenbank.
- Verification: Encryption-, 2FA-, OIDC-, AI- und Workflow-Tests grün;
  Frontend-/Backend-`tsc` grün; Re-Encrypt-CLI gegen eine SQLite-Fixture
  geprüft (Legacy- und Previous-Key-Werte, TOTP/Duo/OIDC-Klartext).

## [2026-11-23] security | Drei Prüfrunden behoben, Branch `fix/security-hardening`

- Command: "Behebe alle fehler wirklich alles und mach dann ein PR für alle auf".
- Type: security
- Areas affected: Backend, Frontend, Nginx-Templates, Rootfs/Container, CI und
  Release, öffentliche Doku, internes Wiki.
- Files changed: 229 Dateien; Schwerpunkte: zentrale Host-Validierung
  (`lib/host-input.js`), Identität/Sessions, Audit-Kontext, KI-Bestätigungen,
  Analytics-Ingestion, Secret-Redaktion, Terminal, Backup, Compose/CI,
  Setup-Token, Frontend-Dialoge und Barrierefreiheit.
- Wiki pages updated: [Sicherheit](./security/overview.md),
  [Projektzustand](./current-project-state.md), [Aufgaben](./tasks.md),
  [Changelog](./changelog.md), diese Seite.
- New wiki pages: keine.
- New TODOs: T-029 (Live-Restore-Drill und Penetrationstest) und T-030
  (Cosign/SBOM im manuellen `docker-latest`-Push, AES-Schlüsselrotation,
  OIDC-Step-up-UI) als blockierte externe Punkte.
- New bugs: keine neuen offenen Fehler; vier frühere Review-Aussagen waren
  bereits im Reality Check widerlegt und sind nicht als Fixes eingeflossen.
- New decisions: `path`/`advanced_config`/private Upstreams/unix-Sockets sind
  admin-only; `json_access.log` wird für alle Proxy-Hosts geschrieben;
  `update-shieldpm` folgt dem letzten Release-Tag statt `develop`; Actions sind
  per Commit-SHA gepinnt; Analytics-Fenster werden explizit ausgewiesen.
- Open questions: keine neuen; die externen Nachweise bleiben T-028/T-029.
- Next steps: PR gegen `develop` prüfen und mergen; danach T-028/T-029
  organisatorisch verfolgen.
- Verification: Backend- und Frontend-`tsc --noEmit` grün; Frontend-Vollsuite
  1.013 Tests grün (zwei POSIX-only Locale-Tests unter Windows übersprungen);
  Backend-Zielsuites je geändertem Bereich grün, die Vollsuite läuft in der
  Linux-CI; Biome auf den geänderten Dateien; `node llm-wiki/tools/wiki-check.mjs`
  PASS; Prettier auf den kuratierten Wiki-Seiten.

## [2026-11-05] chore | T-019 Triage und 16 Sofortfixes

- Command: „T-019 mach das“.
- Type: chore
- Areas affected: Backend-Code, Wiki, Aufgabenboard
- Files changed: `token.js`, `ai/providers.js`, `auth-cookies.js`, `demo.js`,
  `access-list.js`, `analytics.js`, `2fa.js`, `tokens.js`, `certificates.js`,
  `gitops.js`, `prompt.js`; Triage-Seite und Aufgaben
- Wiki pages updated: analyses/2026-11-05-warnungs-triage (neu), analyses/README,
  index, tasks, changelog, current-project-state, log
- New wiki pages: `analyses/2026-11-05-warnungs-triage.md`
- New TODOs: T-020 bis T-027
- New bugs: keine
- New decisions: Triage nach Bereich und Schwere statt Einzelfix aller 350
- Open questions: unverändert (T-007, T-017)
- Next steps: T-020 (Sicherheit) und T-021 (CI) zuerst
- Verification: 355 Einträge klassifiziert; 16 Sofortfixes; `tsc --noEmit` grün;
  48 Tests in fünf Dateien grün; Wiki-Werkzeug PASS.

## [2026-11-05] audit | Vollständiger Datei-Audit und Behebung der 22 Fehler

- Command: „jede einzeln prüfen bitte mit mehreren Agents“.
- Type: audit
- Areas affected: gesamtes Repository, Wiki, CI-Konfiguration, OpenAPI-Schemas
- Files changed: `wiki-check.mjs`, `executor.js`, fünf Schema-Dateien,
  `docs/wiki/*` (3), `locale/README.md`, `.cursorrules`, `AGENTS.md`,
  `GEMINI.md`, `spellcheck.yml`, `renovate.json`, `frontend/package.json`,
  `.gitignore`, Fixtures-README, mehrere Wiki-Seiten
- Wiki pages updated: analyses (neu), index, analyses/README, tasks, changelog,
  log, contradictions, current-project-state, reference/api/schemas,
  reference/architektur/datenfluss, reference/entwicklung/feature-…,
  reference/module/2fa-service, certbot, ip-firewall, reference/ui/i18n
- New wiki pages: `analyses/2026-11-05-datei-audit.md`
- New TODOs: T-019 (350 Warnungen triagieren)
- New bugs: keine offenen aus den 22 Fehlern; ein Fehlalarm bestätigt
- New decisions: keine
- Open questions: unverändert (T-007, T-017)
- Next steps: T-019 priorisieren; T-007/T-017 auf laufender Instanz
- Verification: 173 Agents, 2.066/2.066 Dateien, 0 unvollständige Batches;
  Wiki-Werkzeug PASS; Markdown-Links 1.321/1.321; OpenAPI 120 Pfade,
  169 Operationen, 168 IDs, keine fehlenden Refs; `tsc --noEmit` Backend grün;
  61 Schema-/IP-Ranges-/Token-Tests grün.

## [2026-11-04] feature | Backlog abgearbeitet: Authentik, Fastly, Advanced Model, Tokens, Tabelle

- Command: „Alles bearbeiten außer das du nicht kannst“.
- Type: feature
- Areas affected: `backend/internal`, `backend/lib`, `backend/models`,
  `frontend/src/pages/Users`, `scripts/install.sh`, Wiki
- Files changed: `ip_ranges.js`, `ip-ranges.spec.js`, `token-scope.js` (neu),
  `token-scope-compat.spec.js` (neu), `token.js`, `Users/Table.tsx`,
  `install.sh`, `openappsec-advanced-model.spec.js` (neu), Dokumentationsseiten
- Wiki pages updated: tasks, questions/open-questions, reference/offene-fragen,
  reference/module/oauth2-proxy, reference/module/ip-ranges,
  architecture/overview, current-project-state, coverage, changelog, log
- New wiki pages: keine
- New TODOs: keine
- New bugs: keine
- New decisions: Akamai wird mangels stabiler öffentlicher Liste nicht geladen
- Open questions: fünf Backlog-Punkte geschlossen; T-017 für die Live-Prüfung
  des Advanced-Modells ergänzt
- Next steps: T-007 und T-017 auf einer laufenden Instanz; Routinen beim
  nächsten Auslöser
- Verification: 26 gezielte Tests in vier Dateien grün (nach Anpassung der
  Fastly-Mocks); `node --check` für alle geänderten JS-Dateien; `install.sh`
  mit `bash -n` auf LF-Kopie; Policy-YAML unverändert valide; Wiki-Werkzeug PASS.

## [2026-11-04] audit | Abschlussprüfung aller geänderten Dateien

- Command: „sind wir nun komplett fertig, checke nochmals jeden file ganz genau“.
- Type: audit
- Areas affected: `backend/schema`, Wiki (Daten, Architektur, Aufgaben, Graph)
- Files changed: `swagger.json` (sechs Tags), sechs DDNS-Pfaddateien
  (Operation-IDs), `migrations.md`, `architecture/overview.md`, `tasks.md`,
  `wiki-graph.html`, `changelog.md`, `log.md`
- Wiki pages updated: data/migrations, architecture/overview, tasks, changelog,
  log
- New wiki pages: keine
- New TODOs: keine
- New bugs: keine
- New decisions: keine
- Open questions: zwei veraltete Einträge geschlossen (SQLite, Unix-Socket)
- Next steps: T-007 auf einer laufenden Instanz; Routinen beim nächsten Auslöser
- Verification: 148 Wiki-Dateien (141 Markdown); Wiki-Werkzeug PASS; Prettier
  PASS; OpenAPI 120 Pfade, 169 Operationen, 168 eindeutige IDs, 26 Tags, keine
  fehlenden `$ref`s; 15 YAML-Dateien valide; `node --check` für alle geänderten
  JS-Dateien; `install.sh` und OpenAppSec-Policy gültig; Lockfiles mit
  `--frozen-lockfile`; 11 gezielte Tests grün; CodeQL 0 und Dependabot 0 offene
  Alarme; keine Konfliktmarker, keine Leerdateien, keine Secrets im Repository.

## [2026-11-04] security | CodeQL-Funde im Wiki-Werkzeug und Graphen behoben

- Command: CodeQL-Ansicht mit vier offenen Funden auf `develop`.
- Type: security
- Areas affected: `llm-wiki/tools/wiki-check.mjs`, `.github/codeql`
- Files changed: `wiki-check.mjs` (Scanner statt Einzel-Regex),
  `codeql-config.yml` (`paths-ignore` für den generierten Graphen)
- Wiki pages updated: tasks, security/overview, changelog, log
- New wiki pages: keine
- New TODOs: keine
- New bugs: keine
- New decisions: generierte Vendor-Artefakte werden nicht mitgescannt
- Open questions: unverändert (T-007)
- Next steps: CodeQL-Lauf auf `develop` beobachten; Alarme sollten schließen
- Verification: `node --check` und `node llm-wiki/tools/wiki-check.mjs` → PASS;
  Scanner-Verhalten für Tags, verschachtelte Klammern und mehrzeilige Kommentare
  geprüft; CodeQL-YAML mit PyYAML geparst.

## [2026-11-04] chore | Abhängigkeits-PR #159 geschlossen, #160 erstellt

- Command: „mach den alten zu und erstell ein neuen“.
- Type: chore
- Areas affected: GitHub-PR `#159`/`#160`, Workflow `npm-updates.yml`
- Files changed: keine im Repository; PR #160 ändert Abhängigkeiten,
  Lockfiles und `THIRD-PARTY-NOTICES.md`
- Wiki pages updated: current-project-state, log
- New wiki pages: keine
- New TODOs: keine
- New bugs: keine
- New decisions: keine
- Open questions: unverändert (T-007)
- Next steps: #160 reviewen und mergen; danach läuft der tägliche Updater weiter
- Verification: PR #159 mit Begründung geschlossen und Branch gelöscht;
  Workflow-Lauf `41904085825` erfolgreich, PR #160 aus `update-all-deps`
  erstellt; alle 21 Prüfungen sind grün.

## [2026-11-04] security | Dependabot-Alarm minimatch geschlossen

- Command: Fortsetzung des Internet-Audits.
- Type: security
- Areas affected: `backend/package.json`, `backend/yarn.lock`, `backend/test/ci`
- Files changed: `backend/package.json` (`archiver/**/minimatch` 11.0.4),
  `backend/yarn.lock`, `dependabot-security-resolutions.spec.js`,
  `npm-package-constraints.spec.js`
- Wiki pages updated: security/overview, tasks, current-project-state, changelog,
  log
- New wiki pages: keine
- New TODOs: keine
- New bugs: keine
- New decisions: keine
- Open questions: unverändert (T-007)
- Next steps: PR #159 prüfen/mergen; Patch-Updates dem täglichen Updater überlassen
- Verification: Advisory `minimatch >= 7.0.0, < 11.0.1`, feste Version 11.0.1;
  Lockfile auf 11.0.4; `yarn install --frozen-lockfile` besteht; 11 Tests in
  vier CI-Specs grün (Security-Resolutions, Package-Constraints,
  Archiver-ESM, OpenAppSec-Policy).

## [2026-11-04] security | Dependabot-Alarme qs und seroval geschlossen

- Command: „Aber nochmals komplett code mit internet checken ob noch was
  angepasst werden muss etc.“
- Type: security
- Areas affected: `backend/package.json`, `backend/yarn.lock`,
  `frontend/yarn.lock`, `backend/test/ci`
- Files changed: `backend/package.json` (qs-Resolution 6.16.1),
  `backend/yarn.lock`, `frontend/yarn.lock` (seroval 1.6.11),
  `dependabot-security-resolutions.spec.js` (CRLF-Normalisierung),
  `npm-package-constraints.spec.js` (erwarteter qs-Pin)
- Wiki pages updated: security/overview, reference/module/openappsec,
  reference/offene-fragen, tasks, changelog, log
- New wiki pages: keine
- New TODOs: keine
- New bugs: keine
- New decisions: keine; v1beta1 bleibt maßgeblich, v1beta2 ist laut Doku Beta
- Open questions: T-007 unverändert; PR #159 bleibt offen
- Next steps: PR #159 prüfen/mergen; direkte Patch-Updates beim nächsten
  Updater-Lauf
- Verification: `yarn install --frozen-lockfile` für Backend und Frontend;
  `vitest run` für `openappsec-local-policy`, `dependabot-security-resolutions`
  und `npm-package-constraints` (9 Tests grün); Lockfile zeigt `qs@6.16.1` und
  `seroval@1.6.11`; Dependabot-API vor der Änderung: drei offene moderate
  Alarme (qs, seroval ×2).

## [2026-11-04] chore | Wiki-Prüfung in CI und portabler OpenAppSec-Test

- Command: „nochmals komplett checken ob noch was gemacht werden muss“.
- Type: chore
- Areas affected: `.github/workflows`, `backend/test/ci`, Wiki (Coverage,
  Infrastruktur, Zustand, Aufgaben)
- Files changed: `lint-and-format.yml`, `openappsec-local-policy.spec.js`,
  `coverage.md`, `infrastructure/build-and-release.md`,
  `current-project-state.md`, `tasks.md`, `changelog.md`, `log.md`,
  `llm-wiki/README.md`
- Wiki pages updated: coverage, infrastructure/build-and-release,
  current-project-state, tasks, changelog, log
- New wiki pages: keine
- New TODOs: keine
- New bugs: keine (gefundene Lücke direkt geschlossen)
- New decisions: keine
- Open questions: unverändert; T-007 bleibt extern blockiert
- Next steps: T-007 auf einer laufenden Instanz; Routinen beim nächsten Auslöser
- Verification: `node llm-wiki/tools/wiki-check.mjs` → PASS; Regex-Match nach
  CRLF-Normalisierung geprüft (vorher auf Windows-Checkout falsch); Workflow-YAML
  mit PyYAML geparst; `node --check` für den Test; Prettier `--check` ohne
  Abweichung; CI-Lauf `41894222573` für `1b5acadd` grün, inklusive Schritt
  „Check internal LLM wiki“, Backend-Tests und Frontend-Build.

## [2026-11-04] verification | OpenAppSec-Policy gegen v1beta1 validiert

- Command: „Komplett machen“ (Rest abschließen).
- Type: verification
- Areas affected: `scripts/install.sh`, OpenAppSec-Policy, Aufgaben-Board
- Files changed: `backend/test/ci/openappsec-local-policy.spec.js` (neu),
  `tasks.md`, `current-project-state`, `questions`, `changelog`, `log`
- Wiki pages updated: tasks, current-project-state, questions, changelog, log
- New wiki pages: keine
- New TODOs: keine
- New bugs: keine
- New decisions: keine
- Open questions: OpenAppSec-Zeile auf T-007 umgestellt
- Next steps: T-007 auf einer laufenden Instanz; M-001–M-003 beim nächsten Auslöser
- Verification: Policy-YAML gegen das veröffentlichte v1beta1-Schema mit
  `jsonschema` validiert („POLICY VALID“); Referenzen
  `shieldpm-default-practice`/`shieldpm-log-trigger` vorhanden; Regressionstest
  angelegt und `node --check` OK; `install.sh` mit `bash -n` auf LF-Kopie geprüft.

## [2026-11-04] feature | T-004, T-005-Vorbereitung und M-001–M-004

- Command: „Mach den rest komplett fertig“.
- Type: feature
- Areas affected: `backend/schema`, `scripts/install.sh`, Wiki (Fragen, Glossar,
  Aufgaben, Coverage)
- Files changed: `backend/schema/swagger.json`, 22 neue Pfad-JSONs,
  `scripts/install.sh`, `reference/projekt/begriffe.md`, `reference/index.md`,
  kuratierte Seiten (api, glossary, questions, tasks, coverage, changelog, log)
- Wiki pages updated: `api/overview`, `api/schemas`, `glossary`, `questions`,
  `tasks`, `coverage`, `changelog`, `log`, `current-project-state`,
  `reference/index`, `reference/projekt/begriffe`
- New wiki pages: keine
- New TODOs: keine
- New bugs: keine
- New decisions: keine
- Open questions: Triage abgeschlossen; beantwortete Fragen ausgelagert
- Next steps: T-005 (Live-Beleg); M-001/M-002/M-003 beim nächsten Auslöser
- Verification: `node llm-wiki/tools/wiki-check.mjs` → PASS; `swagger.json`
  geparst (120 Pfade, 162 eindeutige Operation-IDs, keine fehlenden `$ref`s);
  Policy-YAML mit PyYAML geparst (Referenzen `shieldpm-default-practice` und
  `shieldpm-log-trigger`); `install.sh` mit `bash -n` auf LF-Kopie geprüft;
  Graph neu erzeugt.

## [2026-11-04] release | Wiki-Migration committet

- Command: „Mach“ (Commit-Freigabe).
- Type: release
- Areas affected: gesamtes Repository
- Files changed: Commit `443d764f` (159 Dateien: 109 Löschungen, 11 geänderte
  Dateien, `llm-wiki/` neu, Renames erkannt)
- Wiki pages updated: `current-project-state`, `coverage`, `changelog`, `log`
- New wiki pages: keine
- New TODOs: keine
- New bugs: keine
- New decisions: keine
- Open questions: keine
- Next steps: T-004, T-005; M-001 bis M-004
- Verification: `git status --short` leer; `git log -1` = `443d764f`;
  `node llm-wiki/tools/wiki-check.mjs` → PASS.

## [2026-11-04] docs | T-001 und T-002 umgesetzt

- Command: „Mach“ auf die Empfehlung, die beiden Doku-Widersprüche zu beheben.
- Type: docs
- Areas affected: `AGENTS.md`, `.cursorrules`, Widerspruchsseiten, Aufgaben
- Files changed: `AGENTS.md`, `.cursorrules`, 2 Widerspruchsseiten, `tasks.md`,
  `index`, `current-project-state`, `changelog`, `log`
- Wiki pages updated: contradictions (2 + Index), tasks, current-project-state,
  changelog, log
- New wiki pages: keine
- New TODOs: keine
- New bugs: keine
- New decisions: keine
- Open questions: keine
- Next steps: T-004, T-005; M-001 bis M-004
- Verification: `grep -i "sqlite in dev only" AGENTS.md` → keine Treffer;
  `grep -in "debounc" .cursorrules` → nur Docker-Discovery; beide
  Widerspruchsseiten auf `superseded`; `node llm-wiki/tools/wiki-check.mjs` → PASS.

## [2026-11-04] lint | Vierte Prüfrunde mit achtzehn Gutachtern

- Command: „nochmals komplett mit 18 Sub-Agenten“.
- Type: lint
- Areas affected: alle kuratierten Seiten, Tiefendoku, Prüfwerkzeug, Wiki-Graph
- Files changed: 24 kuratierte Seiten, 2 Referenzseiten, `wiki-check.mjs`,
  `reference/wiki-graph.html`, `agent.md`
- Wiki pages updated: overview, index, current-project-state, tasks, log,
  changelog, glossary, analyses/README, architecture (5), backend, api (2),
  data (2), frontend, infrastructure (3), modules, testing, contradictions (2),
  questions, decisions/adr-template
- New wiki pages: keine
- New TODOs: keine (bestehende präzisiert)
- New bugs: keine bestätigten; `/api`-Routing, Timer-Guard, Stream-Hosts,
  Model cardinalities, OpenAppSec-Verortung, Demo/Pagination, Datenpfad und
  Zählungen korrigiert
- New decisions: keine
- Open questions: Socket-Pfad, GeoIP-Reihenfolge und Release-Zyklus beantwortet
- Next steps: T-001, T-002, T-004, T-005; M-001 bis M-004
- Verification: `node llm-wiki/tools/wiki-check.mjs` → PASS (141 Markdown-Dateien,
  35 kuratiert, 103 reference, 147 Textassets, 148 Dateien); Selbsttest 25/25;
  `prettier --check` sauber; `node --check` OK; `docker.yml` YAML-gültig;
  Graph neu erzeugt (103 Knoten, 733 Kanten).
- Werkzeug: scannt jetzt auch `.txt/.yml/.sh/.mjs/.js` (außer `tools/`),
  validiert `<img src>`, unbenutzte Referenz-Links und Same-Page-Anker,
  prüft doppelte Metadaten, `.md`-unabhängige Manifeste und nur echte
  `paths:`-Einträge in `docker.yml`.

## [2026-11-04] lint | Dritte Prüfrunde mit acht Gutachtern

- Command: „nochmals komplett mit der Max anzahl an Sub-Agents“.
- Type: lint
- Areas affected: kuratierte Seiten, Tiefendoku, Prüfwerkzeug, `.github/workflows/docker.yml`
- Files changed: 20 kuratierte Seiten, 2 Referenzseiten, ein Analyse-JSON,
  `llm-wiki/tools/wiki-check.mjs`, `docker.yml`, `agent.md`, `current-project-state`
- Wiki pages updated: overview, backend, modules, testing, frontend, api (2), data (2),
  architecture (3), security, infrastructure (2), coverage, index, tasks, log,
  changelog, decisions, contradictions, questions, reference/wiki-pflege
- New wiki pages: `analyses/README.md`, `glossary.md`
- New TODOs: M-001 bis M-004 (Lint aufgeteilt)
- New bugs: keine bestätigten Fehler; falsche Modellbeziehungen, OpenAppSec-Verortung,
  Demo-/Pagination-/Schema-Aussagen, Zählungen und Beziehungen korrigiert
- New decisions: keine
- Open questions: Release-Zyklus beantwortet; übrige Fragen mit Prüfstelle
- Next steps: T-001, T-002, T-004, T-005; M-001 bis M-004
- Verification: `node llm-wiki/tools/wiki-check.mjs` → PASS (141 Markdown-Dateien,
  35 kuratiert, 103 reference, 147 Textassets, 148 Dateien inkl. Werkzeug); Werkzeug-Selbsttest mit 25 Fällen
  (private/public IPs, IPv6 ULA, E-Mail, interne Hostnamen, Build-Pfade, Secrets,
  Bearer, Credential-URL, HTML-/Referenz-Links, Anker, CRLF, Fenced-Metadaten,
  doppelter Status, Manifest-Präfix und -Ghost, Wikilink im Kommentar, Fence-Link,
  Dateiname) → alle erwartungsgemäß; `node --check` OK.
- Sicherheit: interne Sandbox-Pfade (Arbeitsbereich und Home-Verzeichnis der
  Prüfumgebung) aus dem Audit-JSON 2026-10 entfernt; Manifest nennt jetzt den
  Git-Blob.
- Behoben: tote `docker.yml`-Pfadfilter entfernt (T-003) und Prüfung 12 im Werkzeug
  ergänzt.

## [2026-11-04] lint | Zweite Prüfrunde: fünf Gutachter, Werkzeug gehärtet

- Command: „nochmals von mehreren Subagents prüfen lassen“.
- Type: lint
- Areas affected: kuratierte Seiten, Prüfwerkzeug, `agent.md`, Referenzebene
- Files changed: 18 kuratierte Seiten, `agent.md`, `llm-wiki/tools/wiki-check.mjs`,
  `llm-wiki/README.md`, drei Referenzseiten
- Wiki pages updated: modules, api/endpoints, security, infrastructure/runtime,
  testing, architecture (overview, nginx-engine, request-lifecycle), backend,
  frontend, data (overview), coverage, overview, questions, tasks, index, log,
  changelog, decisions/README, adr-template
- New wiki pages: keine
- New TODOs: keine (bestehende T-001 bis T-005 präzisiert)
- New bugs: keine bestätigten Fehler; falsche Modulbeschreibungen, Zählungen und
  Zeilenverweise korrigiert
- New decisions: keine
- Open questions: bereichsübergreifend zusammengeführt und mit Prüfstelle versehen;
  Python-CI-Frage beantwortet
- Next steps: T-001 bis T-005, M-001
- Verification: `node llm-wiki/tools/wiki-check.mjs` → PASS (139 Dateien);
  Werkzeug-Selbsttest mit 13 injizierten Fehlern (darunter private IP, E-Mail,
  Wikilink, Dateiname, Secret, Case-Mismatch, fehlende Kernseite, Raw-Waisen,
  gefencetes `## Zweck`) → alle erwartet erkannt; Geheimwert wird nicht ausgegeben;
  `node --check` für das Werkzeug OK.
- Hinweis: Referenzseiten behalten ihre übernommene Vorlage; das ist jetzt in
  Schema und ADR ausdrücklich festgehalten.

## [2026-11-04] lint | Fünf unabhängige Prüfungen, Befunde korrigiert

- Command: „nochmals von mehreren Subagents prüfen lassen“.
- Type: lint
- Areas affected: `llm-wiki/wiki` (kuratiert und reference), `llm-wiki/raw`,
  Prüfwerkzeug
- Files changed: 20 kuratierte Seiten, 6 reference-Seiten,
  `llm-wiki/tools/wiki-check.mjs` (neu), `llm-wiki/raw/README.md` (neu),
  `llm-wiki/raw/legacy-agent-md-2026-11-04.md` (neu), `AGENTS.md` (letzte Zeile)
- Wiki pages updated: architecture (overview, request-lifecycle, background-jobs,
  nginx-engine), api (overview, endpoints), data (overview, migrations),
  backend, frontend, testing, coverage, overview, current-project-state,
  contradictions (2 + Index), decisions (2), tasks, questions, index, log
- New wiki pages: `llm-wiki/tools/wiki-check.mjs`,
  `llm-wiki/raw/README.md`, `llm-wiki/raw/legacy-agent-md-2026-11-04.md`
- New TODOs: keine
- New bugs: keine bestätigten Fehler; falsche Aussagen und Zählungen korrigiert
- New decisions: keine; ADR präzisiert (reference als Quellschicht, raw-Inhalt)
- Open questions: keine neuen
- Next steps: T-001 bis T-005, M-001
- Verification: `node llm-wiki/tools/wiki-check.mjs` → PASS; Zählungen neu erhoben
  (53 internal, 34 routes, 33 modelldateien, 58 lib-Dateien, 91 Migrations, 286
  Testdateien davon 278 Tests, 219 Frontend-Tests, 13 Workflows, 14 Python-Tests,
  799 Frontend-Dateien, 3 Schema-Top-Level) und Zeilenverweise am Code nachgeprüft;
  `git status --short` unverändert im erwarteten Rahmen.
- Hinweis: Prüfwerkzeug und `raw/` entstanden in dieser Runde; die Verifikationen
  der früheren Einträge nutzten ein temporäres Skript und sind mit dem heutigen
  Werkzeug reproduzierbar.

## [2026-11-04] verification | PROMPT-Abgleich, Altpfad entfernt, Abdeckung dokumentiert

- Command: „das alte Wiki entfernen und nochmals komplett gegen PROMPT.md prüfen“.
- Type: verification
- Areas affected: `docs/wiki-intern` (bestätigt entfernt), `llm-wiki`, `tasks`
- Files changed: `llm-wiki/wiki/coverage.md` (neu), `llm-wiki/wiki/index.md`,
  `llm-wiki/README.md`, `llm-wiki/wiki/tasks.md`
- Wiki pages updated: `index`, `tasks`, Schema
- New wiki pages: [Abdeckung und Inventar](./coverage.md)
- New TODOs: keine; zwei „Hack“-Kommentare als Backlog-Kandidaten aufgenommen
- New bugs: keine
- New decisions: keine
- Open questions: keine neuen
- Next steps: T-001 bis T-005, M-001
- Verification: Prüfskript (damals temporär, nicht im Repo abgelegt; reproduzierbar
  mit `llm-wiki/tools/wiki-check.mjs`) → PASS (139 Markdown-Dateien:
  33 kuratiert, 103 reference, 1 Schema-README, 2 raw); `prettier --check` auf den
  kuratierten Seiten sauber;
  `python -c yaml.safe_load` für den Spellcheck-Workflow OK;
  `docs/wiki-intern` nicht mehr vorhanden; vollständiger TODO/FIXME/HACK-Scan
  durchgeführt.
- Hinweis: `llm-wiki/wiki/reference/` wurde bewusst nicht umformatiert; sie zählt
  bei der Duplikatprüfung als Quellschicht.

## [2026-11-04] docs | Altes Wiki nach `llm-wiki` migriert und Verweise umgestellt

- Command: Nutzerwunsch „das Neue in AGENTS/GEMINI etc. aufnehmen und das Alte
  ersetzen“.
- Type: docs
- Areas affected: `docs/wiki-intern`, `llm-wiki`, `AGENTS.md`, `GEMINI.md`,
  `.cursorrules`, `agent.md`, `README.md`, `docs/wiki/Development.md`,
  `scripts/wiki-graph.py`, `scripts/sync-verified-dependency-docs.js`,
  `backend/test/ci/sync-verified-dependency-docs.spec.js`, Spellcheck-Workflow
- Files changed: `docs/wiki-intern/**` (verschoben), `llm-wiki/**`,
  `AGENTS.md`, `GEMINI.md`, `.cursorrules`, `agent.md`, `README.md`,
  `docs/wiki/Development.md`, `scripts/wiki-graph.py`,
  `scripts/sync-verified-dependency-docs.js`,
  `backend/test/ci/sync-verified-dependency-docs.spec.js`,
  `.github/workflows/spellcheck.yml`
- Wiki pages updated: `README.md`, `index`, `overview`, `current-project-state`,
  `tasks`, `decisions/*`, `reference/index`, `reference/wiki-pflege`
- New wiki pages: `llm-wiki/wiki/reference/**` (109 Dateien übernommen); das
  Raw-Archiv entstand erst in der Lint-Runde danach
- New TODOs: keine
- New bugs: keine
- New decisions: aktualisierte [Wiki-Struktur](./decisions/2026-11-04-wiki-struktur.md)
- Open questions: keine neuen
- Next steps: T-001 bis T-003; `python3 scripts/wiki-graph.py` neu laufen lassen
- Verification: Prüfskript (damals temporär, nicht im Repo abgelegt; reproduzierbar
  mit `llm-wiki/tools/wiki-check.mjs`) über `llm-wiki/**` (Links,
  Index, Struktur, Secrets, Redaktion) ohne Befund; `git status --short` zeigt nur
  die erwarteten Pfade.

## [2026-11-04] bootstrap | LLM-Wiki initialisiert

- Command: Nutzerauftrag „Mach das llm-wiki-init-PROMPT.md“; Intake nachgeholt
  (Projekt ShieldPM, Zweck aus README, Sichtbarkeit public, Sprache Deutsch,
  Umfang full filtered).
- Type: bootstrap
- Areas affected: gesamtes Repository, insbesondere `README.md`, `GEMINI.md`,
  `.cursorrules`, `backend/`, `frontend/`, `rootfs/`, `scripts/`, `docs/wiki-intern/`
- Files changed: `llm-wiki/**`, `AGENTS.md` (nur der markierte Block)
- Wiki pages updated: alle Seiten unter `llm-wiki/wiki/`
- New wiki pages: `index`, `overview`, `current-project-state`, `tasks`, `log`,
  `changelog`; `architecture/{overview,request-lifecycle,nginx-engine,host-lifecycle,background-jobs}`;
  `backend/overview`; `frontend/overview`; `api/{overview,endpoints,schemas}`;
  `data/{overview,migrations}`; `infrastructure/{runtime,build-and-release,configuration}`;
  `security/overview`; `testing/overview`; `modules/overview`;
  `decisions/{README,adr-template,2026-11-04-wiki-struktur,2026-10-27-entfernung-der-wasm-laufzeit}`;
  `questions/open-questions`; `contradictions/{README,2026-11-04-sqlite-in-produktion,2026-11-04-nginx-reload-debounce}`
- New TODOs: T-001, T-002, T-003, T-004, T-005, M-001
- New bugs: keine bestätigten Fehler; zwei Dokumentationswidersprüche und zwei
  tote CI-Pfadfilter festgehalten
- New decisions: [Wiki-Struktur](./decisions/2026-11-04-wiki-struktur.md),
  [Wasm-Entfernung](./decisions/2026-10-27-entfernung-der-wasm-laufzeit.md)
- Open questions: siehe [offene Fragen](./questions/open-questions.md)
- Next steps: T-001 bis T-003 entscheiden und umsetzen; M-001 nach etwa 20 Seiten
- Verification: Prüfskript (damals temporär, nicht im Repo abgelegt; reproduzierbar
  mit `llm-wiki/tools/wiki-check.mjs`) für Links, Index, Struktur,
  Secrets und Redaktion ohne Befund; `prettier --check` sauber; `git status --short`
  zeigt ausschließlich `llm-wiki/` und `AGENTS.md`.
- Hinweis Sichtbarkeit: `public` verlangt Redaktion. Die Seiten nennen keine
  internen IPs, Hostnamen, Domains oder Personendaten; Beispielwerte aus
  `compose.yaml`/`.env.example` wurden nicht übernommen.
