# ADR: CI- und Qualitäts-Gates vollständig und reproduzierbar

Status: active
Last verified: 2026-12-06
Confidence: high

## Zweck

Diese Entscheidung hält die Regeln aus Paket 9 fest: Linting prüft den gesamten
Quellbaum, Versionsangaben haben eine einzige Quelle, CodeQL deckt auch Python
und Workflows ab, Hadolint ist reproduzierbar gepinnt, und Coverage-Schwellen
sind hoch genug, um Regressionen statt Durchschnittswerte zu messen.

## Kontext

- **QUAL-04:** `frontend/package.json` führte `i18next`, `react-i18next` und
  `jwt-decode`, obwohl nur `react-intl` verwendet wird; das Backend führte den
  Browser-Polyfill `path`, während drei Produktionsdateien `"path"` statt
  `"node:path"` importierten.
- **QUAL-05:** Biome meldete drei Fehler in Testdateien, die nur deshalb
  unsichtbar blieben, weil die CI ausschließlich geänderte Dateien prüfte.
  Zusätzlich waren die Config-Schemata älter als die CLI und `recommended`
  deprecated.
- **CI-01:** Beide Docker-Workflows ersetzten `"0.0.0"` in den
  `package.json`-Dateien, obwohl dort `4.5.2` steht. Der Schritt war ein stiller
  No-op; `docker.yml` hätte bei einer Reparatur sogar einen Kurz-SHA als
  Semver-Version eingetragen.
- **CI-02:** CodeQL analysierte nur JavaScript; Python-Helfer und die
  Workflow-Dateien selbst blieben ungeprüft.
- **CI-03:** Der Dockerlint-Workflow lud `releases/latest`, und das Skript
  durchsuchte auch `node_modules` nach fremden Dockerfiles.
- **TEST-01:** Das Backend-Gate erlaubte 30/30/40/40 bei Ist-Werten über
  74/80/81/80; das Frontend-Gate lag nur knapp unter dem Ist-Stand und hatte
  keine Verzeichnis-Schwellen für Seiten und Modals.

## Entscheidung

1. **Eine Versionsquelle ohne Stempel-No-op:** `.version` bleibt die
   Release-Version; `backend/package.json` und `frontend/package.json` müssen
   exakt dazu passen. `scripts/ci/check-app-version.mjs` prüft das vor dem
   Image-Build und im Quality-Job. Die wirkungslosen `sed`-Schritte entfallen;
   `backend/.git-commit` bleibt als Commit-Marker für `update-shieldpm`
   erhalten. Eine Hash-Version wird bewusst nicht in `package.json`
   geschrieben, weil `/api` und der Updater dort eine Semver-Version erwarten.
2. **Biome blockiert den gesamten Baum:** Beide Pakete laufen mit
   `biome check --error-on-warnings .`; die drei Testdateien definieren ihre
   Komponenten auf Modulebene. Die Konfigurationen werden auf Schema 2.6.8 und
   `preset: recommended` migriert. Es werden keine Regeln global abgeschaltet.
3. **CodeQL mit drei Sprachen:** Die Matrix umfasst `javascript`, `python` und
   `actions`, jeweils mit `build-mode: none`. Der Autobuild-Schritt entfällt,
   weil alle drei Sprachen interpretiert analysiert werden.
4. **Hadolint reproduzierbar pinnen:** Der Workflow lädt Version 2.15.1 über
   die feste Release-URL und verifiziert die SHA-256-Prüfsumme vor der
   Installation. Das Skript schließt `.git`, `node_modules`, `coverage` und
   `dist` aus und lintet nur Repository-Dockerfiles.
5. **Coverage misst Risiko, nicht Durchschnitt:** Das Backend-Gate steigt auf
   80/73/79/78 (Lines/Branches/Functions/Statements) plus Verzeichnis-Schwellen
   für `internal/`, `lib/`, `models/` und `routes/`. Das Frontend-Gate steigt
   auf 75/69/64/74 plus Schwellen für `src/pages/**`, `src/modals/**` und
   `src/pages/Dashboard/**`. Die Dashboard-Seite und die Notizen-Widget-Tests
   decken Greetings, Namens-Fallbacks sowie Lade-, Leer-, Lösch- und
   Abbruchzustände ab. Bestehende Ausschlüsse werden nicht erweitert.

## Alternativen

- **`sed` reparieren und den Kurz-SHA eintragen:** hätte `/api` und
  Update-Vergleiche mit einer Nicht-Semver-Version gebrochen; verworfen.
- **Biome weiter nur auf Diffs prüfen:** hätte die rote Baseline konserviert und
  spätere Änderungen an denselben Dateien unverdient scheitern lassen;
  verworfen.
- **CodeQL nur um Python erweitern:** hätte die Workflow-Dateien als eigene
  Angriffsfläche ausgelassen; verworfen.
- **Hadolint als `latest` belassen:** macht Ergebnisse von einem externen
  Release-Zeitpunkt abhängig; verworfen zugunsten von Version plus Prüfsumme.
- **Nur globale Coverage-Schwellen anheben:** große Seiten könnten weiterhin
  bei 0 % liegen, solange kleine Module die Quote tragen; verworfen zugunsten
  von Verzeichnis- und Seiten-Schwellen.

## Konsequenzen

- Neue Frontend-Abhängigkeiten müssen vor dem Hinzufügen auf tatsächliche
  Importe geprüft werden; der Lockfile folgt dem Manifest.
- Neue oder geänderte Dateien müssen den vollen Biome-Lauf bestehen, auch
  Warnungen blockieren.
- Neue Python-Helfer und Workflows werden automatisch von CodeQL erfasst.
- Ein Hadolint-Update ist ein bewusster Commit an Version und Prüfsumme.
- Neue Seiten unter `src/pages/` und `src/modals/` müssen die
  Verzeichnis-Schwellen tragen; das Dashboard-Gate schützt die zuvor
  ungetestete Seite.
- Coverage-Ausschlüsse bleiben tabu, solange sie nicht fachlich begründet und
  im selben Commit dokumentiert werden.

## Belege

- Branch `fix/ci-hardening` auf `fix/i18n-ux-docs` @ `947e5f83`; nicht gepusht,
  nicht gemergt.
- Biome: `biome check --error-on-warnings .` in Backend (674 Dateien) und
  Frontend (684 Dateien) mit Exit 0.
- Coverage: Backend 81,24/74,57/80,62/79,70 und Frontend
  76,36/70,09/65,24/75,15 (Lines/Branches/Functions/Statements) mit den neuen
  Gates; Dashboard `index.tsx` 100 % Lines.
- Workflows: `actionlint` 1.7.12 über alle Workflows ohne Befund;
  `scripts/ci/check-app-version.mjs` meldet `4.5.2` konsistent.
- Dockerlint: Hadolint 2.15.1 mit Prüfsumme, lokaler Lauf über die zwei
  Repository-Dockerfiles grün; zehn Python-Regressionen grün.
- Details und Rohwerte: `CI-HARDENING.md` im Arbeitsverzeichnis.

## Offene Fragen

- TODO: Soll das Image zusätzlich ein OCI-Label
  `org.opencontainers.image.version` tragen? Derzeit ist die Anwendungsversion
  über `/api` und die Paketmanifeste sichtbar; ein Label würde einen weiteren
  Build-Arg und eine echte Image-Prüfung benötigen.

## Verwandte Seiten

- [Entscheidungen](./README.md)
- [Build und Release](../infrastructure/build-and-release.md)
- [Tests](../testing/overview.md)
- [Build (Tiefe)](../reference/entwicklung/build.md)
- [Tests (Tiefe)](../reference/entwicklung/tests.md)
- [Index](../index.md)
