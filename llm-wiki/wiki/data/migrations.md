# Datenbank und Migrationen

Status: active
Last verified: 2026-12-06
Confidence: high

## Zweck

Diese Seite beschreibt, welche Datenbanken unterstützt werden, wie die Verbindung
konfiguriert wird und wie Migrationen geschrieben und geprüft werden.

## Unterstützte Datenbanken

| Umgebung      | Engine   | Treiber          |
| ------------- | -------- | ---------------- |
| Standard      | SQLite   | `better-sqlite3` |
| MySQL/MariaDB | `mysql2` | `mysql2`         |
| PostgreSQL    | `pg`     | `pg`             |

Die Engine wird in `backend/lib/config.js` gewählt: zuerst
`/data/shieldpm/default.json`, dann Umgebungsvariablen (`DB_MYSQL_*`,
`DB_POSTGRES_*`), sonst SQLite (`backend/lib/config.js:16-113`). Die Knex-Instanz
entsteht in `backend/db.js`.

## Migrationen

- 101 Dateien unter `backend/migrations/`, benannt
  `YYYYMMDDHHMMSS_beschreibung.js`; der Zeitstempel wird als UTC angenommen.
- ESM mit benannten Exporten `up` und `down`; Vorlage:
  `backend/lib/migrate_template.js`.
- Tabelle `migrations` verwaltet den Stand.
- Beim Start laufen sie automatisch (`backend/index.js:45-46` über
  `backend/migrate.js`).
- Zusätzlich existiert ein Pfad zur Migration von SQLite in eine andere Datenbank
  (`backend/lib/db-migrate.js`).

Beispielgerüst:

```javascript
import { migrate as logger } from "../logger.js";

const migrateName = "add_my_feature";

const up = (knex) => {
  logger.info(`[${migrateName}] Migrating Up...`);
  return knex.schema.createTable("my_feature", (table) => {
    table.increments("id").primary();
    table.string("created_on").notNullable().defaultTo(knex.fn.now());
    table.string("modified_on").notNullable().defaultTo(knex.fn.now());
  });
};

const down = (knex) => {
  logger.info(`[${migrateName}] Migrating Down...`);
  return knex.schema.dropTable("my_feature");
};

export { up, down };
```

## Prüfung

- `backend/test/ci/migration-timestamps.spec.js` erzwingt eindeutige
  Zeitstempel und friert die historischen Duplikate ein (siehe unten).
- `backend/test/migrations/full-schema.spec.js` baut das vollständige Schema.
- `backend/test/migrations/mariadb-full-schema.spec.js` prüft MariaDB-spezifische
  Fälle.
- `backend/test/migrations/data-preservation.spec.js` stellt sicher, dass
  Migrationen bestehende Daten behalten.
- Einzelne Migrationen haben eigene Regressionstests (z. B.
  `retired-host-runtime.spec.js`, `maintenance-pending.spec.js`).

## Historische doppelte Zeitstempel (QUAL-03)

Fünf Zeitstempel tragen historisch zwei bzw. drei Migrationsdateien. Knex
speichert in der Tabelle `migrations` den **vollständigen Dateinamen**, nicht
nur den Zeitstempel. Ein Umbenennen würde bestehende Installationen daher
entweder mit `The migration directory is corrupt, the following files are
missing: …` abbrechen lassen oder die Migration erneut ausführen. Ein
einmaliger Knex-Probelauf mit einer umbenannten Migration hat genau diesen
Abbruch reproduziert. Die Dateien bleiben deshalb unverändert; die Duplikate
sind in `backend/test/ci/fixtures/legacy-migration-timestamps.json` mit
Begründung eingefroren.

| Zeitstempel      | Dateien                                                         | Berührte Objekte                      |
| ---------------- | --------------------------------------------------------------- | ------------------------------------- |
| `20251231000000` | `analytics.js`, `analytics_logs.js`                             | `analytic_count`, `analytics_logs`    |
| `20260119000000` | `add_git_sync.js`, `add_php_ini_override.js`, `add_php_mode.js` | unabhängige `proxy_host`-Spalten      |
| `20260121000000` | `add_ddns.js`, `add_service_icon.js`                            | `ddns_provider`, `proxy_host`-Spalten |
| `20260123000000` | `add_user_permission_analytics.js`, `terminal_on_proxy_host.js` | `user_permission`, `proxy_host`       |
| `20260127000000` | `add_chat_integration.js`, `add_user_avatar.js`                 | `chat_integration`, `user`            |

Weil die Paare unabhängige Tabellen und Spalten anlegen, ist die Reihenfolge
innerhalb eines Zeitstempels ohne Bedeutung. Knex sortiert die vollständigen
Dateinamen lexikografisch, das ist deterministisch. Der Guard blockiert jede
neue Doppelung und jede Änderung an der Allowlist; neue Migrationen brauchen
einen eindeutigen Zeitstempel. Der Quality-Job führt den Guard als eigenen
Schritt vor der Backend-Suite aus. Details stehen im Abschlussbericht
`ROADMAP-FINAL.md` und in der [Testübersicht](../testing/overview.md).

## Jüngste Performance-Migrationen

- `20261206091000_add_host_domain_proxy_host_index` legt einen idempotenten
  Index auf `host_domain(proxy_host_id)` an. Auf 500.000 Domainzeilen sank eine
  `WHERE proxy_host_id IN (100 IDs)`-Abfrage von 29,1 ms (`SCAN`) auf
  4,0–4,6 ms (`SEARCH ... USING INDEX`).
- `20261206092000_add_access_list_id_indexes` legt idempotent Indizes auf
  `access_list_auth(access_list_id)`, `access_list_client(access_list_id)` und
  `proxy_host(access_list_id)` an. Sie tragen die Zählabfragen der paginierten
  Access-List-Übersicht; der Regressionstest prüft `EXPLAIN QUERY PLAN` und den
  Rollback.
- `20260116000000_hash_access_list_passwords` liest Passwörter in 200er-Blöcken,
  hasht Klartext über einen auf acht Worker begrenzten Pool weiterhin mit
  bcrypt-Kostenfaktor 13 und protokolliert den Fortschritt. Ein Fixture mit 500
  Klartextpasswörtern sank von 196.097 ms auf 26.849 ms; ein zweiter Lauf ist
  idempotent und hasht nichts erneut. `SHIELDPM_BCRYPT_WORKERS` begrenzt die
  Parallelität optional weiter.
- `20261017190200_add_host_domain_claims` fügt Claims und Owner in 200er-Chunks
  mit `ON CONFLICT DO NOTHING` ein, protokolliert alle 2.000 Zeilen und ist
  wiederholbar. Ein Fixture mit 10.000 Domains sank von 447 ms auf 94 ms.
- Die SQLite-Verbindung setzt seit demselben Paket WAL und
  `synchronous=NORMAL`; das ist keine Migration, sondern Laufzeitkonfiguration
  in `lib/sqlite-pragmas.js`. Details unter
  [Datenbank (Tiefe)](../reference/daten/datenbank.md#sqlite-verbindungsparameter).

## Risiken und Stolperfallen

- **Kein Rückweg:** `down` wird im Betrieb nicht automatisch ausgeführt. Eine
  destruktive `up`-Migration ist praktisch endgültig; vorher Backup.
- **SQLite-Dialekt:** `ALTER TABLE` ist eingeschränkt; manche Migrationen bauen
  Tabellen neu. Das muss die Daten erhalten.
- **MariaDB-Konflikte:** Monitor- und Host-Rollback-Pfade wiederholen exakt
  Snapshot-, Deadlock- und Lock-Timeout-Fehler bis zu dreimal.
- **Zeitstempel:** SQLite und MySQL liefern unterschiedliche Typen; Tests decken
  das ab (`audit-log-sqlite-dates.spec.js`, `certificate-datetime.spec.js`).
- **PostgreSQL-Sequenzen:** GitOps-Import muss Sequenzen nachziehen
  (`gitops-postgres-sequences.spec.js`).

## Offene Fragen

- Keine offenen Fragen auf dieser Seite. Der frühere Widerspruch „SQLite nur in
  Entwicklung“ ist mit `T-001` aufgelöst: `AGENTS.md` und `.cursorrules`
  beschreiben SQLite als unterstützte Produktionsoption
  ([Widerspruch](../contradictions/2026-11-04-sqlite-in-produktion.md)).

## Verwandte Seiten

- [Datenmodell](./overview.md)
- [Konfiguration](../infrastructure/configuration.md)
- [Migrationen (Tiefe)](../reference/daten/migrationen.md)
- [Datenbank (Tiefe)](../reference/daten/datenbank.md)
