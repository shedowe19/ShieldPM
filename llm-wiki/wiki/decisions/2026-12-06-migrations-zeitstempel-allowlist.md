# ADR: Historische Migrations-Zeitstempel einfrieren statt umbenennen

Status: active
Last verified: 2026-12-06
Confidence: high

## Zweck

Diese Entscheidung legt fest, wie mit fünf historischen doppelten
Knex-Migrations-Zeitstempeln umgegangen wird, ohne bestehende
Migrationshistorien zu brechen.

## Kontext

`backend/migrations/` enthält 101 Migrationen. Fünf Zeitstempel tragen
historisch zwei bzw. drei Dateien: `20251231000000`, `20260119000000`,
`20260121000000`, `20260123000000` und `20260127000000` (elf Dateien). Knex
speichert in der Tabelle `migrations` den vollständigen Dateinamen, nicht nur
den Zeitstempel. Ein Probelauf mit einer umbenannten Migration brach mit
`The migration directory is corrupt, the following files are missing: …` ab;
ein Umbenennen würde also jede bestehende Installation beim nächsten Start
blockieren oder die Migration erneut ausführen. Die betroffenen Paare legen
unabhängige Tabellen und Spalten an, ihre relative Reihenfolge ist daher
inhaltlich bedeutungslos.

## Entscheidung

1. **Dateien bleiben unverändert.** Keine Umbenennung, keine Löschung, keine
   neue Migration zum „Aufräumen“ der Historien.
2. **Allowlist mit Begründung.** Die elf Dateien und ihre fünf Zeitstempel
   stehen in `backend/test/ci/fixtures/legacy-migration-timestamps.json`.
3. **Guard statt Konvention.** `backend/test/ci/migration-timestamps.spec.js`
   prüft das Namensschema, eindeutige vollständige Dateinamen, die exakte
   Allowlist und die lexikografische Reihenfolge. Jede neue Doppelung oder
   Änderung an den historischen Namen wird rot.
4. **Eigener CI-Schritt.** Der Quality-Job führt den Guard vor der
   Backend-Suite aus.
5. **Neue Migrationen brauchen einen eindeutigen Zeitstempel.** Die Allowlist
   wird nicht erweitert; sie ist ein historisches Artefakt, keine Ausnahme
   für neue Dateien.

## Konsequenzen

- Bestehende Installationen behalten ihre Migrationshistorie; Upgrades bleiben
  unverändert möglich.
- Die Duplikate bleiben sichtbar dokumentiert, statt still umbenannt zu werden.
- Ein neuer doppelter Zeitstempel bricht die CI früh und mit einer klaren
  Fehlermeldung.
- Die Allowlist kann nur durch eine bewusste Codeänderung wachsen; das ist
  beabsichtigt und im Review sichtbar.

## Belege

- Knex `FsMigrations.getMigrationName` liefert den vollständigen Dateinamen;
  die Tabelle `migrations` speichert ihn.
- Umbenennungs-Probe: `evidence-final-migration-rename-probe.log` im
  Arbeitsverzeichnis.
- Guard-Probe mit zusätzlicher Datei: `evidence-final-migration-guard-probe.log`.
- Branch `roadmap/final`; Test
  `backend/test/ci/migration-timestamps.spec.js` (5/5).

## Verwandte Seiten

- [Migrationen](../data/migrations.md)
- [Tests](../testing/overview.md)
- [Entscheidungen](./README.md)
- [Projektzustand](../current-project-state.md)
