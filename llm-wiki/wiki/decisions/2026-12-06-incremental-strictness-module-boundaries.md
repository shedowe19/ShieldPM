# ADR: Inkrementelle Backend-Strictness und God-Modul-Grenzen

Status: active
Last verified: 2026-12-06
Confidence: high

## Zweck

Diese Entscheidung legt fest, wie der Backend-Typecheck ohne Big-Bang
schrittweise strenger wird und wie das erste God-Modul verhaltensneutral
geschnitten wird.

## Kontext

Der Backend-Typecheck lief mit `strict: false`; ein voller `strict`-Lauf über
den konfigurierten Scope (`internal/`, `lib/`, `models/`) erzeugte 3.450
Fehler, mit `routes/` und `migrations/` 4.883. Gleichzeitig lagen mehrere
God-Module über 1.000 Zeilen. Ein Big-Bang-Umbau wäre nicht reviewbar und
hätte die laufende Suite gefährdet.

## Entscheidung

1. **Erste Strict-Stufe als Subset.** `backend/tsconfig.strict.json` prüft die
   sechs sicherheitsnahen Module `lib/encryption.js`, `lib/encrypted-json.js`,
   `lib/host-input.js`, `lib/host-traffic-policy.js`,
   `lib/terminal-host-key.js` und `lib/upload-limits.js` mit `strict: true`.
   Über Importe kommen `lib/config.js`, `lib/error.js`, `lib/host-response.js`,
   `lib/retired-host-metadata.js` und `logger.js` hinzu. Die globale
   `tsconfig.json` bleibt `strict: false`.
2. **Keine Suppressions.** Typen werden über JSDoc, `unknown` mit
   Laufzeitprüfung und lokale Casts an Bibliotheksgrenzen hergestellt.
   Fehlende Typen für `lodash` und `signale` liegen als minimale
   Deklaration in `backend/types/vendor-modules.d.ts`.
3. **Gate.** `yarn typecheck:strict` und ein CI-Schritt vor der Backend-Suite
   sichern das Subset. Ein Vertragstest hält Modulliste, Skript, CI-Schritt
   und Suppressions-Freiheit fest.
4. **Erste Modul-Extraktion.** Die Summary-/Top-List-Logik aus
   `internal/analytics.js` liegt in `internal/analytics-summary.js`
   (`AnalyticsSummary`, `buildAnalyticsSummary`). Der Service behält die
   Cache-Aliase, damit Tests und Diagnose denselben Zustand sehen.
5. **Rest-Roadmap statt weiterer Umbauten.** Die verbleibenden God-Module
   (`gitops`, `instance-backup`, `ai/executor`, `certificate`, Analytics-
   Ingestion) werden in einer separaten Roadmap geschnitten.

## Konsequenzen

- 223 Strict-Fehler im Subset sind beseitigt (135 in den sechs
  Primärmodulen), ohne Verhaltensänderung.
- Der globale Typecheck bleibt grün; die Suite wächst um vier
  Vertrags-Assertions und bleibt vollständig grün.
- Neue Module in der Subset-Liste müssen die Strict-Prüfung bestehen; die
  Liste ist bewusst explizit und wächst slice-weise.
- `routes/` und `migrations/` sind weiterhin nicht im normalen Typecheck.
  Das bleibt als T-026 offen und ist die Voraussetzung für die nächste Stufe.

## Belege

- Branch `fix/quality-incremental` auf `roadmap/integration` @ `3c9bd077`.
- Commits `06a35d52`/`8adf7b58` (Strict-Subset) und `766958fc`
  (Analytics-Summary).
- `backend/tsconfig.strict.json`, `backend/types/vendor-modules.d.ts`,
  `backend/test/ci/strict-type-subset.spec.js`,
  `backend/internal/analytics-summary.js`.
- `QUALITY-INCREMENTAL.md` mit Messwerten, Testläufen und Rest-Roadmap.

## Verwandte Seiten

- [Entscheidungen](./README.md)
- [Tests](../testing/overview.md)
- [Analytics](../reference/module/analytics.md)
- [Projektzustand](../current-project-state.md)
