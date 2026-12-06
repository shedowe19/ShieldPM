# ADR: Deterministische Backend-Tests unter CI-Parallelität

Status: active
Last verified: 2026-12-06
Confidence: high

## Zweck

Dokumentiert die Timeouts und die Parallelitätsgrenze, mit denen die
Backend-Suite im Quality-Job reproduzierbar grün läuft.

## Titel

`2026-12-06-ci-test-stability`

## Status

Seitenstatus: `active`
ADR-Zustand: accepted (Branch `fix/ci-test-stability`, nicht gemergt)

## Kontext

`backend/vitest.config.js` setzte weder `hookTimeout` noch `testTimeout` und
begrenzte `maxWorkers` nicht. Der Quality-Job rief
`yarn test --run --coverage` ohne Parallelitätsflag auf. Unter Last rissen
PGlite-`beforeAll`-Hooks nach 10 Sekunden und einzelne GitOps-Tests nach
5 Sekunden ab, obwohl dieselben Dateien fokussiert grün liefen. Drei
PGlite-Hooks waren besonders betroffen: `access-list-activation`,
`host-revisions` und `sixth-nginx-current-state`.

## Entscheidung

`backend/vitest.config.js` setzt `hookTimeout: 30_000`, `testTimeout: 15_000`
und `maxWorkers: 4`. Die drei genannten PGlite-Hooks erhalten zusätzlich ein
explizites 30-Sekunden-Limit. Der CI-Befehl bleibt unverändert; die
Konfiguration wirkt lokal und in CI gleich. Coverage-Schwellen, Skip-Listen und
Testauswahl werden nicht angepasst.

## Alternativen

- **Nur `--maxWorkers=4` im Workflow:** verworfen; lokale Läufe und andere
  Aufrufer hätten weiterhin die unbegrenzten Defaults und 5-Sekunden-Tests.
- **PGlite-Tests in eine serielle Gruppe auslagern:** verworfen für diesen
  Branch; die Trennung hätte mehr Konfigurationsfläche und längere Laufzeit
  erzeugt. Die vier-Worker-Grenze plus Hook-Timeout deckt den beobachteten
  Fehler ab.
- **Timeouts stark erhöhen (z. B. 120 Sekunden):** verworfen; das würde echte
  Hänger kaschieren. 30/15 Sekunden sind das Drei- bis Sechsfache der
  beobachteten Fälle, nicht beliebig groß.
- **Flaky Tests ausschließen oder wiederholen:** verworfen; das würde das Gate
  schwächen statt die Parallelitätsursache zu adressieren.

## Konsequenzen

- Die Datei-Parallelität ist auf vier Worker begrenzt; die Suite läuft auf
  größeren Rechnern etwas länger als mit dem bisherigen Default.
- PGlite-Initialisierung und die vollständige Migrationskette haben genug
  Zeit, ohne dass echte Deadlocks unbegrenzt hängen.
- Der CI-Befehl und alle Tests bleiben unverändert; es gibt keine Retries und
  keine neuen Skips.

## Belege

Der exakte Befehl `CI=true yarn test --run --coverage` lief am 2026-12-06
dreimal hintereinander grün: 56,5 s, 56,1 s und 57,1 s Wandzeit, jeweils
3.010 bestandene und 58 übersprungene Tests in 322 Dateien. Eine zusätzliche
Dreifachserie unter `taskset -c 0-3` (vier vCPU) bestand mit 57,7 s, 57,9 s
und 57,6 s. Die Einzelheiten stehen im [Log](../log.md) und in
[Tests](../testing/overview.md).

## Offene Fragen

- TODO: Die Werte auf einem echten 4-vCPU-GitHub-Runner beobachten. Der lokale
  Nachweis lief auf einem größeren Host mit derselben Vier-Worker-Grenze.
- TODO: Bei neuen PGlite-Dateien prüfen, ob deren Hooks explizite Timeouts
  brauchen oder der globale Hook-Timeout ausreicht.

## Verwandte Seiten

- [Entscheidungen](./README.md)
- [Tests](../testing/overview.md)
- [Tests (Tiefe)](../reference/entwicklung/tests.md)
- [Build und Release](../infrastructure/build-and-release.md)
- [Index](../index.md)
