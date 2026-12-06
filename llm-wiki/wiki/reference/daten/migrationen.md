# Migrationen

## Zweck

Dokumentation des Migrations-Systems und aller vorhandenen Migrationen.

## Kontext

Migrationen liegen unter `backend/migrations/` und verwenden Knex.js. Alle Dateien sind ESM-Module.

## Namenskonvention

```
YYYYMMDDHHMMSS_beschreibung.js
```

Beispiel: `20260407000000_add_wireguard_tunnel.js`

## Migration erstellen (Vorlage)

```javascript
import { migrate as logger } from "../logger.js";

const migrateName = "eindeutiger_name";

const up = (knex) => {
  logger.info(`[${migrateName}] Migrating Up...`);
  return knex.schema
    .createTable("tabellenname", (table) => {
      table.increments("id").primary();
      table.string("created_on").notNullable().defaultTo(knex.fn.now());
      table.string("modified_on").notNullable().defaultTo(knex.fn.now());
      // Weitere Spalten
    })
    .then(() => {
      logger.info(`[${migrateName}] Tabelle erstellt`);
    });
};

const down = (knex) => {
  logger.info(`[${migrateName}] Migrating Down...`);
  return knex.schema.dropTable("tabellenname").then(() => {
    logger.info(`[${migrateName}] Tabelle gelöscht`);
  });
};

export { up, down };
```

## Migrations-Chronologie (Auswahl)

### Basis (2018-2021)

- `20180618015850_initial` — Grundtabellen (proxy_host, redirection_host, dead_host, stream, certificate, access_list, user, auth, audit_log, setting)
- `20180929054513_websockets` — WebSocket-Support
- `20181019052346_forward_host` — Forward-Host-Feld
- `20181113041458_http2_support` — HTTP/2-Toggle
- `20181213013211_forward_scheme` — Forward-Scheme
- `20190104035154_disabled` — Disabled-Flag
- `20190215115310_customlocations` — Custom-Locations
- `20190218060101_hsts` — HSTS-Support
- `20190227065017_settings` — Einstellungstabelle
- `20200410143839_access_list_client` — IP-basierte Access-Lists
- `20201014143841_pass_auth` — Auth-Passthrough
- `20210210154702_redirection_scheme` — Redirect-Schema
- `20210423103500_stream_domain` — Stream-Domain-Feld

### Modernisierung (2024-2025)

- Streams SSL, Port-Strings, Proxy-Protocol, Bandwidth-Limits, Forward-Query, Maintenance-Pages, Rate-Limiting, Buffering, Analytics

### ShieldPM Features (2026)

- `20260103000000_add_access_list_mtls` — mTLS-Support
- `20260107000000_add_maintenance_schedule` — Geplante Wartungsfenster
- `20260108000000_add_cloudflared_tunnel` — Cloudflare Tunnels
- `20260109000000_add_ai_config` — AI-Agent Konfiguration
- `20260118000000_add_gitops_config` — GitOps
- `20260121000000_add_ddns` — DDNS-Support
- `20260122100000_add_tor_onion` — Tor Onion Services
- `20260122200000_add_terminal_host` — Web-Terminal
- `20260127000000_add_chat_integration` — ChatOps (Telegram)
- `20260129000000_add_anubis` — Anubis PoW-Gate
- `20260222000000_normalize_domain_names` — Domain-Name-Normalisierung
- `20260316122700_add_auth_sessions` — Session-Verwaltung
- `20260319000001_add_user_2fa` — Zwei-Faktor-Authentifizierung
- `20260407000000_add_wireguard_tunnel` — WireGuard Tunnels
- `20260409000000_add_turbo_loader` — Turbo-Loader
- `20260712000000_fix_analytic_count_aggregation_key` — versionierter, nicht-nullbarer Aggregationsschlüssel für robuste Analytics-Upserts auf SQLite, MySQL und PostgreSQL

- `20260907000000_fix_analytics_log_created_at` — numerischer Standardwert für `analytics_logs.created_at`; gültige alte SQLite-Zeitstempeltexte werden in Unix-Millisekunden umgerechnet. Neue Logeinträge setzen den tatsächlichen Erfassungszeitpunkt im Dienst. Die ursprüngliche Tabellenmigration verwendet ebenfalls den kompatiblen numerischen Standardwert, damit PostgreSQL-Neuinstallationen funktionieren.
- `20260918000000_add_proxy_host_zstd_compression` — ergänzt die pro Proxy-Host gespeicherte Zstd-Option. Das Up prüft vor dem DDL, ob die Spalte bereits aus einem zuvor abgebrochenen Versuch vorhanden ist. Der Knex-Runner kann diesen Zustand daher registrieren, ohne die Spalte erneut anzulegen.
- `20260919000000_add_proxy_host_upload_relay` — ergänzt die persistente, standardmäßig deaktivierte Upload-Relay-Konfiguration pro Proxy-Host: öffentlicher Pfad, privater Zielpfad, Chunk- und Gesamtgrößenlimit sowie Ablaufzeit unvollständiger Uploads. Das Up prüft die Spalten einzeln, damit ein unterbrochener DDL-Lauf sicher wieder aufgenommen werden kann.
- `20260923000000_add_proxy_host_monitor` — legt die Monitor-Konfiguration und den Verlauf von Upstream-Prüfungen pro Proxy-Host an.
- `20260923000001_add_proxy_host_monitor_tls_options` — ergänzt die optionalen Felder `upstream_ca` (PEM-Zertifikatskette) und `upstream_server_name` (DNS-Name) an vorhandenen Monitor-Konfigurationen. Bestehende Zeilen erhalten `NULL`; die einzeln geprüften Spalten erlauben den erneuten Lauf nach einer unterbrochenen Schemaänderung.
- `20260924000000_add_proxy_host_monitor_skip_certificate_verification` — ergänzt die ausdrücklich aktivierbare Option für TLS-Probes mit deaktivierter Zertifikatsprüfung; die Standardeinstellung bleibt Zertifikatsprüfung.
- `20261206091000_add_host_domain_proxy_host_index` — ergänzt `idx_host_domain_proxy_host_id`. SQLite und PostgreSQL indizieren Fremdschlüssel nicht automatisch; der Index beschleunigt Host-Liste, Host-Auswahl und den Analytics-Domain-Refresh. Die Migration prüft Tabellen- und Indexexistenz und ist wiederholbar.

## Datenintegrität bei Migrationen

Die Schemaänderungen werden innerhalb der Knex-Callbacks vollständig registriert; nachgelagerte Datenänderungen werden erst nach Abschluss der Schemaänderung ausgeführt und vollständig abgewartet. Einzelne historische Callbacks sind als `async` deklariert, registrieren ihre Schemaoperationen aber vor dem ersten `await`; neue Callbacks sollen synchron bleiben. Bereits vorhandene Rate-Limit-Spalten werden vor DDL geprüft, weil ein abgefangener Duplicate-Column-Fehler die PostgreSQL-Transaktion trotzdem abbrechen würde. JSON-Metadaten werden sowohl als Zeichenkette als auch als natives Treiberobjekt verarbeitet; der AI-Prompt-Reset erhält alle übrigen Konfigurationswerte.

Beim Rollback der Domainnormalisierung werden die aktuellen Domainrelationen in die Legacy-Spalte zurückgeschrieben. Damit bleiben zwischenzeitliche Neuanlagen und Umbenennungen erhalten. Der mTLS-Rollback schreibt die aktuellen Werte zurück in `meta`; der Rate-Limit-Rollback entfernt alle drei zugehörigen Spalten.

Die Access-List-Passwortmigration erkennt vollständige bcrypt- und APR1-Hashes. Diese bleiben unverändert; Klartext wird auch dann mit bcrypt gehasht, wenn er mit `$2` beginnt.

Die Terminalmigration bewahrt den ursprünglichen Namen, Typ und die Metadaten. Ihr Rollback übernimmt aktuelle Zugangsdaten in `terminal_host`, verwendet für verschlüsselte Passwörter und SSH-Schlüssel Textspalten und entfernt erfolgreich zurückkopierte Terminal-Proxyzeilen. Dadurch entstehen bei einem anschließenden Upgrade keine doppelten aktiven Hosts mit verlorenen Zugangsdaten. Gewöhnliche HTTP-Proxyzeilen bleiben erhalten. Verweisen noch Tor-Dienste, Analytics oder Domainrelationen auf einen betroffenen Terminalhost, bricht der Rollback vor Schemaänderungen ab, um referenzierte Daten zu erhalten. `backend/test/migrations/third-database-credentials.spec.js` prüft diese Up-/Down-/Up-Abläufe einschließlich langer Schlüssel und Tor-Referenzen mit SQLite und PGlite.

Die Tests `backend/test/migrations/full-schema.spec.js` und `data-preservation.spec.js` führen diese Abläufe mit SQLite und der echten PostgreSQL-Engine in PGlite aus. Der separate CI-Job `mariadb-migration` startet MariaDB 11.8.3 und führt die vollständige Suite `mariadb-*.spec.js` aus. `mariadb-full-schema.spec.js` erstellt eine frische isolierte Datenbank und lässt über den produktiven `runMigrations()`-Runner jede vorhandene Migrationsdatei von Anfang bis Ende laufen; die registrierten Dateinamen müssen danach exakt dem Migrationsverzeichnis entsprechen. Ein zweiter Runner-Lauf darf keine Migration mehr anwenden. `mariadb-interrupted-zstd-runner.spec.js` ergänzt den Unterbrechungsfall einer bereits vorhandenen Spalte ohne Eintrag in `migrations`. Dabei werden nur die externen Nginx-Aktionen gemockt. Änderungen historischer Migrationen wirken auf noch nicht ausgeführte Upgrades und auf Rollbacks; bereits durch frühere Versionen verlorene Werte lassen sich daraus nicht automatisch rekonstruieren.

## Wechsel der Datenbank-Engine

Der SQLite-Import in `backend/lib/db-migrate.js` ist vom Knex-Schema-Upgrade getrennt. Er setzt gleiche ausgeführte Migrationen auf Quelle und Ziel voraus und importiert Anwendungsdaten atomar. Ablauf, Schutz vor Teilimporten und erhaltene Quelldateien sind unter [Datenbank](./datenbank.md#wechsel-von-sqlite-zu-mysql-oder-postgresql) dokumentiert.

## Verwandte Seiten

- [Datenmodell](./datenmodell.md)
- [Datenbank](./datenbank.md)

## Proxy-Plattform und Betrieb vom 17. Oktober 2026

| Migration                                 | Zweck                                                                                                     |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `20261017190100_seed_proxy_waf_ruleset`   | Bisher effektive WAF-Auswahl unabhängig vom neuen Cache speichern.                                        |
| `20261017190200_add_host_domain_claims`   | Gemeinsames transaktionales Domainregister mit SHA-256-Schlüsseln und erhaltener Legacy-Mehrfachbelegung. |
| `20261017190201_index_session_references` | Referenzindizes für begrenzte sichere Session-Bereinigung.                                                |
| `20261017190300_incident_center`          | Störungen, Zeitaggregate, Alarmfenster, verschlüsselte Kanäle und dauerhafte Zustellungsaufträge.         |
| `20261017190500_host_revisions`           | Verschlüsselte angenommene Host-Konfigurationen mit begrenzter Versionierung.                             |
| `20261017190600_host_workspace`           | Historische Kompatibilitätsmigration; die Oberfläche und API des Host-Arbeitsbereichs wurden entfernt.    |

Die bereits veröffentlichte Migration `20261017190600_host_workspace.js` bleibt unverändert vorhanden,
damit bestehende Installationen ihre registrierte Migrationshistorie weiterhin validieren und neue
Installationen dieselbe Kette ausführen können. Die Tabellen `host_workspace_item` und `proxy_host_tag`
werden von der Anwendung nicht mehr verwendet. Bereits gespeicherte Ansichten, Profile und Tags bleiben
erhalten; das Update führt keine löschende Bereinigungsmigration aus. Die bisher im Arbeitsbereich
untergebrachte reine Host-Auswahlliste bleibt als unabhängiger, autorisierter Leseweg unter
`GET /api/nginx/proxy-hosts/options` für Analytics verfügbar.

Instanzbackups verwenden einen privaten dateibasierten Katalog unter `DATA_PATH/instance-backups` und benötigen keine zusätzliche Anwendungsdatenbanktabelle. Einzelheiten stehen im [Umsetzungsnachweis](../entwicklung/feature-implementation-2026-10-17.md).
