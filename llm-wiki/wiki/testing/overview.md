# Tests

Status: active
Last verified: 2026-11-04
Confidence: high

## Zweck

Diese Seite beschreibt, wie ShieldPM geprüft wird, welche Testarten existieren und
welche Befehle vor einer Änderung laufen sollten.

## Testarten

| Art                      | Werkzeug                 | Umfang                                                                               |
| ------------------------ | ------------------------ | ------------------------------------------------------------------------------------ |
| Backend-Unit/Integration | Vitest                   | 352 Testdateien (`.spec.js`/`.test.js`) unter `backend/test/`                        |
| Frontend-Unit            | Vitest + Testing Library | 230 Testdateien (227 unter `frontend/src/`, 3 im Wurzelordner)                       |
| Browser-Smoke            | Playwright               | `frontend/e2e/app-smoke.spec.ts`, `a11y-gate.spec.ts`, `firewall-block-page.spec.ts` |
| Infrastruktur            | Python `unittest`        | 14 Dateien unter `scripts/tests/`                                                    |
| Scanner                  | TScanner                 | `node scripts/ci/tscanner.mjs`                                                       |
| Abhängigkeiten           | Shell/Node               | `scripts/ci/verify-dependencies.sh`                                                  |

Verteilung Backend: `internal` 192, `lib` 64, `routes` 32, `migrations` 23,
`schema` 5, `ci` 29, `integration` 2, `benchmarks` 2, `helpers` 1 und
`config.test.js` und `app-json-spaces.spec.js` im Wurzelordner — zusammen 352.

## Befehle

```bash
# Backend
cd backend && yarn test --run
cd backend && yarn typecheck:strict   # Strict-Subset (strict:true, checkJs)

# Frontend
cd frontend && yarn test --run
cd frontend && yarn build          # tsc + vite build
# Bundle-Budget separat (CI):
# node frontend/scripts/ci/check-bundle-budget.cjs --dist frontend/dist --budget frontend/performance-budget.json

# Browser
cd frontend && yarn test:e2e
cd frontend && yarn test:e2e:a11y    # vollständiger Axe-Dokumentlauf

# Scanner
yarn --cwd .tscanner install --frozen-lockfile --ignore-scripts --production=false
node scripts/ci/tscanner.mjs

# Abhängigkeiten
bash scripts/ci/verify-dependencies.sh
```

Quellen: `README.md:112-123`, `frontend/package.json:19-26`, `GEMINI.md:136-148`.

## Coverage-Gates

- **Backend:** global 80/73/79/78 (Lines/Branches/Functions/Statements) plus
  Verzeichnis-Schwellen für `internal/` (79/71/82/77), `lib/` (90/80/91/86),
  `models/` (75/69/75/75) und `routes/` (61/59/46/61).
- **Frontend:** global 75/69/64/74 plus `src/pages/**` (79/71/71/78),
  `src/modals/**` (77/73/77/75) und `src/pages/Dashboard/**` (95/84/88/94).
- `reportOnFailure: true` schreibt den Bericht auch bei gerissener Schwelle.
- Ausschlüsse bleiben auf Testdateien, `src/test/**` und die Typdeklaration
  beschränkt; neue Ausschlüsse sind keine Coverage-Verbesserung.
- Die Dashboard-Seite selbst liegt bei 100 % Lines; die Widget-Tests decken
  Laden, Fehler, Leerzustand, Löschen und Abbrechen ab.

## Backend-Strict-Subset

`backend/tsconfig.strict.json` prüft `lib/encryption.js`,
`lib/encrypted-json.js`, `lib/host-input.js`, `lib/host-traffic-policy.js`,
`lib/terminal-host-key.js` und `lib/upload-limits.js` mit `strict: true`;
über Importe kommen `lib/config.js`, `lib/error.js`, `lib/host-response.js`,
`lib/retired-host-metadata.js` und `logger.js` hinzu. Der Quality-Job ruft
`yarn typecheck:strict` nach dem globalen Typecheck und vor der Backend-Suite
auf. Die globale `backend/tsconfig.json` bleibt `strict: false`; `routes/` und
`migrations/` sind weiterhin nicht im normalen Typecheck. Der Vertragstest
`test/ci/strict-type-subset.spec.js` hält Modulliste, Skript, CI-Schritt und
die Abwesenheit von `@ts-ignore`/`@ts-expect-error` fest. Messung am
2026-12-06: Subset 223 → 0 Fehler, globaler Strict-Scope 3.450 (mit
`routes/`/`migrations/` 4.883). Details und die nächste Stufe stehen in
`QUALITY-INCREMENTAL.md`.

## Migrations-Zeitstempel-Guard

`backend/test/ci/migration-timestamps.spec.js` prüft das Namensschema
`YYYYMMDDHHMMSS_beschreibung.js`, eindeutige vollständige Dateinamen und die
lexikografische Reihenfolge innerhalb gleicher Zeitstempel. Die fünf
historischen Duplikate (elf Dateien) sind in
`backend/test/ci/fixtures/legacy-migration-timestamps.json` mit Begründung
eingefroren; jede neue Doppelung oder Umbenennung lässt den Test rot werden.
Der Quality-Job ruft den Guard als eigenen Schritt vor der Backend-Suite auf.
Hintergrund und Begründung: [Migrationen](../data/migrations.md).

## CI-Parallelität und Timeouts

`backend/vitest.config.js` setzt `hookTimeout: 30_000`, `testTimeout: 15_000`
und `maxWorkers: 4`. Der Quality-Job ruft weiterhin
`yarn test --run --coverage` ohne zusätzliches CLI-Flag auf; die Begrenzung
gilt damit auf jedem Runner und lokal identisch. Die drei PGlite-Hooks, die
unter Last zuerst die alten 10-Sekunden-Grenzen rissen
(`access-list-activation`, `host-revisions`, `sixth-nginx-current-state`),
tragen zusätzlich ein explizites 30-Sekunden-Limit. Coverage-Schwellen,
Skip-Listen und Testauswahl bleiben unverändert.

Der exakte CI-Befehl lief am 2026-12-06 auf dem Stabilitätsbranch dreimal
hintereinander mit jeweils 3.010 bestandenen und 58 übersprungenen Tests grün;
die Wandzeiten betrugen 56,5 s, 56,1 s und 57,1 s. Zusätzlich lief derselbe
Befehl dreimal unter `taskset -c 0-3` (vier vCPU) mit 57,7 s, 57,9 s und
57,6 s ebenfalls grün. Das simuliert die Runner-Größe, ersetzt aber keinen
echten GitHub-Lauf. Die Integrationssuite prüft den kombinierten Stand
separat.

## Biome als Vollgate

Beide Pakete laufen mit `biome check --error-on-warnings .`; es gibt keinen
Diff-Filter mehr. Die Konfigurationen nutzen Schema 2.6.8 und
`preset: recommended`. Drei Testdateien definieren ihre Komponenten auf
Modulebene, damit `noComponentHookFactories` nicht unterdrückt werden muss.

## Integrationslauf 2026-12-06

Der Branch `roadmap/integration` lief mit derselben Konfiguration: 350
Backend-Testdateien (338 bestanden, 12 übersprungen), 3.164 bestandene und 59
übersprungene Tests. Der exakte CI-Befehl mit Coverage bestand dreimal
(48,57 s, 48,53 s, 48,30 s) mit 79,72 % Statements, 74,58 % Branches, 80,65 %
Functions und 81,25 % Lines. Die Frontend-Suite meldete 230 Dateien und 1.098
Tests; Coverage 75,18/70,12/65,29/76,40 (S/B/F/L). E2E 14/14 und das
A11y-Gate 5/5 waren grün.

## Finalisierungslauf 2026-12-06

Der Branch `roadmap/final` (Kopf: QUAL-03) lief mit derselben Konfiguration:
352 Backend-Testdateien (340 bestanden, 12 übersprungen), **3.173 bestandene
und 59 übersprungene Tests**. Der exakte CI-Befehl mit Coverage bestand
dreimal mit 79,73 % Statements, 74,55 % Branches, 80,69 % Functions und
81,26 % Lines; die Schwellen 78/73/79/80 sind eingehalten. Die
Frontend-Suite meldete 230 Dateien und 1.098 Tests mit
75,18/70,12/65,29/76,40 (S/B/F/L). E2E 14/14, das A11y-Gate 5/5,
Bundle-Budget 119.898/1.209.152/16.837 B, Python 191 Tests, Dockerlint,
Audit 0/0, Locale, Version und Wiki waren grün.

## Was die Tests besonders abdecken

- **Datenbankdialekte:** MariaDB- und PostgreSQL-Sonderfälle
  (`mariadb-*.spec.js`, `gitops-postgres-sequences.spec.js`).
- **Migrationen:** vollständiges Schema und Datenerhalt
  (`migrations/full-schema.spec.js`, `data-preservation.spec.js`).
- **Berechtigungen:** eigene Tests je Modul, z. B.
  `routes/upload-relay-permissions.spec.js`, `two-fa-authorization.spec.js`.
- **Nginx-Rendering:** Regressions- und Bulk-Validierung
  (`nginx-render-regressions.spec.js`, `nginx-bulk-validation.spec.js`).
- **CI-Verträge:** Workflow- und Toolchain-Prüfungen unter `test/ci/`.
- **Frontend-Barrel/Imports:** z. B. `Router.component-barrel.test.ts`,
  `components/app-shell-component-imports.test.ts`.

## Regeln

- Externe Dienste (Docker, Nginx, Tor, Telegram) werden in Tests gemockt, nie echt
  angesprochen (`.cursorrules:206`).
- Ein Test, der eine globale Funktion ersetzt, stellt sie wieder her.
- Zeitabhängige Tests nutzen eine kontrollierte Uhr, nicht echte Wartezeiten.
- Scanner-Befunde sind keine Warnungen: neue Fehler blockieren. Die Baseline
  enthält keine Ausnahmen für bestehende Fehler (`GEMINI.md:160-166`).

## Risiken und Stolperfallen

- **Node-Version:** Gefordert ist Node 26. Ein Lauf auf einer älteren Version kann
  an Syntax oder Paket-Exports scheitern.
- **Fehlende Installation:** Ohne `node_modules` in `backend/` und `frontend/`
  laufen die Befehle nicht; das Repository liefert keine Abhängigkeiten mit.
- **MariaDB-Tests** brauchen einen erreichbaren Server
  (`SHIELDPM_TEST_MARIADB=1`); **PostgreSQL-Tests** laufen in-process über PGlite
  und sind offline (`backend/test/helpers/postgres.js`).
- **Playwright** braucht installierte Browser.

## Python-Tests in CI

Der Shellcheck-Workflow führt alle Python-Tests aus:
`python3 -m unittest discover -s scripts/tests -v`
(`.github/workflows/shellcheck.yml:25`). Die frühere offene Frage ist damit
beantwortet.

## Offene Fragen

- Keine offenen Fragen auf dieser Seite; übergreifende Punkte stehen in
  [Offene Fragen](../questions/open-questions.md).

## Verwandte Seiten

- [Build und Release](../infrastructure/build-and-release.md)
- [Backend](../backend/overview.md)
- [Frontend](../frontend/overview.md)
- [Tests (Tiefe)](../reference/entwicklung/tests.md)
- [TScanner (öffentlich)](../../../docs/wiki/TScanner.md)
