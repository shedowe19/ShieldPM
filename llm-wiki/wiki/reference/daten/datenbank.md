# Datenbank

## Zweck

Dokumentation der Datenbank-Konfiguration und -Verwaltung.

## Unterstützte Datenbanken

| Engine          | Paket                | Einsatz                      |
| --------------- | -------------------- | ---------------------------- |
| SQLite          | `better-sqlite3` v13 | Entwicklung, einfache Setups |
| MySQL / MariaDB | `mysql2` v3          | Produktion                   |
| PostgreSQL      | `pg` v8              | Produktion                   |

## Konfiguration

Dateien: `backend/lib/config.js` und `backend/db.js`. `backend/knexfile.js` stellt die Knex-Konfiguration zum Erstellen von Migrationsdateien bereit.

Die Datenbank-Auswahl erfolgt über Umgebungsvariablen:

Eine persistierte Konfiguration mit `database` unter `${DATA_PATH:-/data}/shieldpm/default.json` hat Vorrang vor diesen Variablen. Kann die vorhandene Datei nicht gelesen oder als JSON geparst werden, bricht der Start ab. Lesbares JSON ohne `database` fällt auf die Umgebungsvariablen beziehungsweise SQLite zurück; unvollständige Werte unter `database` können später beim Verbindungsaufbau scheitern.

- **SQLite** (Standard): Keine Konfiguration nötig, Datei unter `${DATA_PATH:-/data}/shieldpm/database.sqlite`
- **MySQL**: `DB_MYSQL_HOST`, `DB_MYSQL_PORT`, `DB_MYSQL_USER`, `DB_MYSQL_PASSWORD`, `DB_MYSQL_NAME`
- **PostgreSQL**: `DB_POSTGRES_HOST`, `DB_POSTGRES_PORT`, `DB_POSTGRES_USER`, `DB_POSTGRES_PASSWORD`, `DB_POSTGRES_NAME`

`DB_SQLITE_FILE` ist veraltet und wird von der Startvalidierung abgelehnt. Bei der Datenbankauswahl im nativen Installer bleiben vorhandene Alteinträge deshalb für alle Provider auskommentiert, auch beim Wechsel zurück auf SQLite. Der gespeicherte Kommentar wird erhalten; der SQLite-Pfad wird dadurch nicht geändert. `scripts/tests/test_fourth_infrastructure.py` prüft Providerwechsel mit aktiven und auskommentierten Alteinträgen durch die echte Startvalidierung.

## Initialisierung

Datei: `backend/db.js`

Die Datenbank wird beim Anwendungsstart initialisiert. Migrationen laufen automatisch.

## SQLite-Verbindungsparameter

Datei: `backend/lib/sqlite-pragmas.js`

Jede better-sqlite3-Verbindung setzt `journal_mode=WAL`, `synchronous=NORMAL`
und `wal_autocheckpoint=1000`. Der Pool bleibt bewusst bei einer Verbindung
(`min=1`, `max=1`): better-sqlite3 arbeitet synchron, weitere Verbindungen
erzeugen nur Schreibkonflikte. `busy_timeout=5000` bleibt der Treiber-Default
und wird nicht verändert. Die Parameter werden auch auf eine aus einem Backup
wiederhergestellte `default.json` angewandt.

Schlägt WAL auf einem nicht dafür geeigneten Dateisystem fehl, startet die
Anwendung mit dem bisherigen Rollback-Journal und `synchronous=FULL` weiter und
protokolliert eine Warnung. `synchronous=NORMAL` verliert bei einem Stromausfall
theoretisch die letzten Transaktionen; für die lokale `/data`-Ablage ist das der
dokumentierte Kompromiss.

Backups und Restore verwenden die SQLite-Online-Backup-API. Damit sind
committete Frames aus `database.sqlite-wal` im Snapshot enthalten; die rohen
Begleitdateien `-wal`/`-shm` werden weder archiviert noch als Instanzdateien
mitgezählt. `backend/test/lib/instance-backup.spec.js` prüft einen Roundtrip mit
ungelesenen WAL-Frames.

## Audit-Retention

`backend/internal/audit-log.js` speichert `created_on` auf SQLite als lokalen
String `YYYY-MM-DD HH:mm:ss`. Die stündliche Retention vergleicht deshalb gegen
einen in JavaScript berechneten lokalen String-Cutoff statt gegen
`julianday(created_on)`: Nur so nutzt `idx_audit_log_created_on` eine
Bereichssuche statt eines vollen Index-Scans. Gelöscht wird in 5.000er-Batches
mit einem `setImmediate`-Yield zwischen den Batches, damit eine große
Jahresbereinigung den synchronen SQLite-Event-Loop nicht am Stück blockiert.
MySQL/PostgreSQL behalten ihre Intervall-Prädikate und dieselbe Batch-Schleife.

## Setup

Datei: `backend/setup.js`

Erstellt beim ersten Start:

- Optionaler Admin-Benutzer aus `INITIAL_ADMIN_EMAIL` und `INITIAL_ADMIN_PASSWORD`; ansonsten Ersteinrichtung in der Oberfläche
- Default-Einstellungen
- Certbot-Verzeichnisse und -Plugins werden vorbereitet; beim Start können Hostkonfigurationen neu erzeugt werden. Das TLS-Standardzertifikat wird im Startskript für Nginx ausgewählt.

## Wechsel von SQLite zu MySQL oder PostgreSQL

Datei: `backend/lib/db-migrate.js`

Beim Start mit einer noch unbenutzten Server-Datenbank wird eine vorhandene SQLite-Datei unter `${DATA_PATH:-/data}/shieldpm/database.sqlite` erkannt. Vor dem Wechsel muss dieselbe ShieldPM-Version einmal mit SQLite gestartet worden sein: Tabellen, Spalten und ausgeführte Migrationen müssen zum Zielschema passen. Bei abweichendem Schema bricht der Import mit einer entsprechenden Fehlermeldung ab.

Der Import entdeckt alle Anwendungstabellen aus dem Datenbankschema. Damit werden auch Access-List-Passwörter, normalisierte Domains, Sitzungen, 2FA-Methoden und Backup-Codes, Tunnel, DDNS, Notizen und Analytics übertragen. Die Migrationstabellen selbst bleiben unter Kontrolle von Knex.

- Quelldaten werden aus einem konsistenten SQLite-Lesesnapshot in begrenzten Batches gelesen; große Integer bleiben als Dezimalzeichenketten präzise.
- Alle importierten Zeilen und Einstellungen werden in einer Zieltransaktion geschrieben; bei MySQL/MariaDB werden hierfür InnoDB-Tabellen vorausgesetzt. Vorhandene Daten außerhalb der durch Migrationen vorbelegten Einstellungen führen zum Abbruch.
- Fremdschlüssel bleiben aktiviert. Eltern werden vor Kindern importiert; gegenseitige Sitzungsverweise werden nach dem Einfügen aller Sitzungen wiederhergestellt.
- SQLite-Zeitstempel und PostgreSQL-Booleans werden anhand der Zielspaltentypen konvertiert. PostgreSQL-Sequenzen werden auf die importierten IDs gesetzt. Enthält die Quelle tatsächlich einen Integer-Primärschlüssel `0`, muss MySQL den SQL-Modus `NO_AUTO_VALUE_ON_ZERO` verwenden; sonst wird der Import abgebrochen, statt eine andere ID zu erzeugen.
- Vorbelegte Einstellungen werden mit den Quellwerten zusammengeführt. Bei Fehlern werden die importierten Daten zurückgerollt; das durch Knex vorbereitete Zielschema kann bestehen bleiben.
- Die SQLite-Datei und ihre WAL-Begleitdateien bleiben auch nach Erfolg unverändert als Rückfallmöglichkeit erhalten. Ein erneuter Start mit bereits vorhandenen Zielbenutzern importiert nicht erneut.

Während des Datenbankwechsels darf keine weitere ShieldPM-Instanz in die Quelldatenbank schreiben. Ein früherer unvollständiger Import mit bereits vorhandenen Zielbenutzern wird nicht automatisch überschrieben.

## SQLite-Wartung

Datei: `backend/sqlite-vaccum.js`

Führt `VACUUM` auf der vorhandenen SQLite-Datenbank unter `${DATA_PATH:-/data}/shieldpm/database.sqlite` aus. Eine fehlende Datei wird nicht stillschweigend als leere Datenbank angelegt. Diese vollständige Umschreibung ist bewusst **keine** Startoperation: `start.sh` führt nur den normalen Startpfad aus. Wartung wird explizit und in einem geplanten Wartungsfenster ausgelöst.

```bash
/usr/local/bin/shieldpm-vacuum
```

## Wichtige Hinweise

- SQLite ist die Standard-Engine; MySQL/MariaDB und PostgreSQL werden ebenfalls unterstützt.
- Die vollständige Migrationskette wird mit SQLite, der eingebetteten PostgreSQL-Engine PGlite und einer frischen MariaDB-11.8.3-Datenbank ausgeführt. Der CI-Job `mariadb-migration` lässt jede Datei aus `backend/migrations/` über den produktiven Knex-Runner laufen, verifiziert die komplette Migrationsregistrierung und prüft anschließend einen wiederholten leeren Lauf. Zusätzlich bleibt der Zstd-Unterbrechungs-Recovery-Fall auf MariaDB abgedeckt.
- Boolean-Felder werden sowohl aus SQLite-/MySQL-Integerwerten als auch aus nativen PostgreSQL-Booleans korrekt gelesen.

## Verwandte Seiten

- [Datenmodell](./datenmodell.md)
- [Migrationen](./migrationen.md)
- [Umgebungsvariablen](../konfiguration/umgebungsvariablen.md)
