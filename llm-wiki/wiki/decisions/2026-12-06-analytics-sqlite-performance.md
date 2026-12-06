# ADR: Analytics- und SQLite-Performance (P-02, P-03, P-05, P-06, P-09, P-10)

Status: active
Last verified: 2026-12-06
Confidence: high

## Zweck

Diese Entscheidung begründet die sechs Performance-Änderungen aus Paket 5 und
hält ihre Trade-offs fest, damit spätere Anpassungen den 120-s-Cache, die
Chart-Auflösung und die SQLite-Parameter nicht versehentlich zurückdrehen.

## Kontext

Der Performance-Audit vom 2026-12-06 fand sechs Analytics-/SQLite-Hebel:

- P-02: Die Summary führt pro Poll fünf Full-Table-Group-Bys über
  `analytics_logs` aus; der Cache wird nach jedem 10-Sekunden-Ingestion-Flush
  geleert.
- P-03: Die 24-h-Serie liefert 1.440 Minutenpunkte und wird alle 10 s neu
  gerendert.
- P-05: SQLite läuft ohne WAL mit `synchronous=FULL`; der Pool ist bereits 1/1
  und `busy_timeout` bereits 5000 ms.
- P-06: `host_domain.proxy_host_id` hat keinen Index.
- P-09: Die Audit-Retention nutzt `julianday(created_on)` und ein ungebatchtes
  DELETE.
- P-10: Der globale `/api/analytics/series`-Pfad lädt alle Minutenzeilen und
  gruppiert in JavaScript.

## Entscheidung

1. **P-02:** Top-Listen und letzte Requests erhalten einen eigenen Cache mit
   120 s TTL und In-Flight-Coalescing. Der Ingestion-Flush leert ihn nicht
   mehr. KPI-Summen bleiben pro Anfrage frisch. `detail_window` dokumentiert
   `cache_ttl_seconds`, `cached_at` und `expires_at`.
2. **P-03:** 24 h werden serverseitig auf 5-Minuten-Buckets (288 Punkte)
   verdichtet; 1 h bleibt minütlich, 7 d stündlich und 30 d täglich. Das
   Frontend gruppiert defensiv erneut.
3. **P-05:** Jede better-sqlite3-Verbindung setzt `journal_mode=WAL`,
   `synchronous=NORMAL` und `wal_autocheckpoint=1000`. Pool 1/1 und
   `busy_timeout` bleiben unverändert. Backups nutzen die Online-Backup-API und
   erfassen damit committete WAL-Frames.
4. **P-06:** Eine idempotente Migration legt
   `idx_host_domain_proxy_host_id` an.
5. **P-09:** Die SQLite-Retention vergleicht gegen einen lokalen String-Cutoff
   und löscht in 5.000er-Batches mit Event-Loop-Yield.
6. **P-10:** Die globale Serie wird in SQL pro Zeitstempel gruppiert und auf
   maximal 31 Tage begrenzt.

Keine Rollup-Tabelle für Top-Dimensionen: Der 120-s-Cache beseitigt den
wiederholten Scan, ohne Schreiblast, Migration und Invalidierungslogik einer
Dimensions-Rollup-Tabelle zu bezahlen.

## Konsequenzen

- Top-Listen dürfen bis zu 120 s alt sein; die Antwort nennt die Grenze
  explizit. KPI-Zahlen bleiben aktuell.
- Ein Cold-Start oder eine abgelaufene TTL kostet weiterhin einen vollen
  Detail-Scan (~2 s bei 1 Mio. Zeilen/Host). Das ist der bewusste Preis dafür,
  keinen weiteren Schreibpfad einzuführen.
- `synchronous=NORMAL` kann bei Stromausfall die letzten Transaktionen
  verlieren; die lokale `/data`-Ablage und die Admin-/Analytics-Daten machen
  diesen Kompromiss vertretbar. Auf Dateisystemen ohne WAL fällt die Anwendung
  mit Warnung auf das Rollback-Journal zurück.
- Die Audit-Bereinigung ist insgesamt etwas langsamer als ein einzelnes
  DELETE, blockiert den Event-Loop aber nur noch in kleinen Batches.
- Der 31-Tage-Deckel ist ein API-Vertrag für `/api/analytics/series`; die
  UI-Routen unterstützen weiterhin 30 d.

## Belege

- Branch `fix/analytics-sqlite` auf `fd93c537`; sechs Commits.
- Messungen: `ANALYTICS-SQLITE.md` im Arbeitsverzeichnis dieser Sitzung.
- Tests: `analytics-summary-cache.spec.js`,
  `analytics-summary-windows.spec.js`, `nginx-analytics-series.spec.js`,
  `analytics-series.spec.js`, `analytics-response.spec.js`,
  `sqlite-pragmas.spec.js`, `host-domain-proxy-host-index.spec.js`,
  `audit-log-retention-batching.spec.js`, `audit-log-retention.spec.js`,
  `instance-backup.spec.js`; volle Backend-Suite 3127/58 und Frontend-Suite
  ohne die vorbestehende Audit-Label-Datei 987/987, Typecheck und Build grün.

## Verwandte Seiten

- [Analytics](../reference/module/analytics.md)
- [Datenbank](../reference/daten/datenbank.md)
- [Migrationen](../reference/daten/migrationen.md)
- [Projektzustand](../current-project-state.md)
- [ADR-Index](./README.md)
