# Entscheidungen (ADR-Index)

Status: active
Last verified: 2026-12-06
Confidence: high

## Zweck

Sammelstelle für Architektur- und Projektentscheidungen. Jede größere Entscheidung
bekommt eine eigene Datei `YYYY-MM-DD-kurzer-titel.md`; kleinere Entscheidungen
stehen auf der jeweiligen Bereichsseite und werden hier verlinkt.

## Entscheidungen

| Datum      | Entscheidung                                                                                                       | Status   |
| ---------- | ------------------------------------------------------------------------------------------------------------------ | -------- |
| 2026-12-06 | [Inkrementelle Backend-Strictness und God-Modul-Grenzen](./2026-12-06-incremental-strictness-module-boundaries.md) | accepted |
| 2026-12-06 | [Deterministische Backend-Tests in CI](./2026-12-06-ci-test-stability.md)                                          | accepted |
| 2026-12-06 | [Getrennte API-Limiter und Polling-Takt](./2026-12-06-api-limiter-polling.md)                                      | accepted |
| 2026-12-06 | [Supply-Chain-Pinning und Secret-Hygiene in API-Antworten](./2026-12-06-supply-chain-secret-hygiene.md)            | accepted |
| 2026-12-06 | [CI- und Qualitäts-Gates vollständig und reproduzierbar](./2026-12-06-ci-quality-hardening.md)                     | accepted |
| 2026-12-06 | [Lokalisierte API-Fehler, Locale-Fallback und Dashboard-Zustände](./2026-12-06-i18n-fallback-dashboard-states.md)  | accepted |
| 2026-12-06 | [WCAG-2.2-AA-Release-Gate](./2026-12-06-wcag-a11y-release-gate.md)                                                 | accepted |
| 2026-12-06 | [Build-, Access-List- und Migrations-Performance](./2026-12-06-build-accesslist-migrations-performance.md)         | accepted |
| 2026-12-06 | [Historische Migrations-Zeitstempel einfrieren](./2026-12-06-migrations-zeitstempel-allowlist.md)                  | accepted |
| 2026-12-06 | [Analytics- und SQLite-Performance](./2026-12-06-analytics-sqlite-performance.md)                                  | accepted |
| 2026-12-06 | [SSH-Host-Key-Pinning für Terminal-Ziele](./2026-12-06-terminal-hostkey-pinning.md)                                | accepted |
| 2026-12-06 | [Feldweise Verschlüsselung sensibler JSON-/Meta-Werte](./2026-12-06-verschluesselung-json-secrets.md)              | accepted |
| 2026-12-06 | [Ein Vertrag für `adv_limit_req_unit`](./2026-12-06-ai-rate-limit-contract.md)                                     | accepted |
| 2026-12-06 | [Strikte Maintenance-Felder und Multipart-Limits](./2026-12-06-security-hotfix-a.md)                               | accepted |
| 2026-12-06 | [Private-Upstream-Grenze für Delegierte](./2026-12-06-private-upstream-grenze.md)                                  | accepted |
| 2026-11-04 | [Wiki-Struktur: ein Wiki-Root mit Tiefendoku](./2026-11-04-wiki-struktur.md)                                       | accepted |
| 2026-10-27 | [Entfernung der Wasm/WASI-Ausführung](./2026-10-27-entfernung-der-wasm-laufzeit.md)                                | accepted |

## Wie eine Entscheidung entsteht

Eine Entscheidung wird nur dokumentiert, wenn es echte Belege gibt: einen
Migrationspfad, einen Commit, einen Abschnitt in `GEMINI.md` oder eine
ausdrückliche Nutzeranweisung. Vermutungen gehören unter „Offene Fragen“.

## Vorlage

[ADR-Vorlage](./adr-template.md)

## Verwandte Seiten

- [Index](../index.md)
- [Überblick](../overview.md)
- [Architektur](../architecture/overview.md)
- [Entscheidungen (Tiefe)](../reference/architektur/entscheidungen.md)
