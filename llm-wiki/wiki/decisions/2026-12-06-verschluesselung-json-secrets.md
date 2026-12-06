# ADR: Feldweise Verschlüsselung sensibler JSON-/Meta-Werte

Status: active
Last verified: 2026-12-06
Confidence: high

## Zweck

Dokumentiert die SEC-06-Umsetzung für Encryption at Rest in DDNS-Provider-,
Access-List- und Zertifikats-Metadaten.

## Titel

`2026-12-06 verschluesselung-json-secrets`

## Status

Seitenstatus: `active`
ADR-Zustand: accepted (Branch `fix/security-secrets-at-rest`, gestapelt auf
`fix/security-hardening2-integration`, nicht gepusht/gemergt)

## Kontext

Mehrere sensible Werte lagen im Klartext in JSON-Spalten, obwohl andere
Zugangsdaten bereits über die AES-256-GCM-Envelope in `lib/encryption.js`
verschlüsselt werden:

- `ddns_provider.config.token` und `ddns_provider.config.url` (eine Custom-URL
  kann Zugangsdaten in Userinfo, Pfad oder Query enthalten),
- `access_list.meta.oauth2_client_secret`, `oauth2_cookie_secret` und
  `oidc_client_secret` (inklusive camelCase-Aliase aus älteren GitOps-Exporten),
- `certificate.meta.dns_provider_credentials` und `certificate_key` (privater
  Custom-Key; inklusive camelCase-Aliase).

Die Spalten mischen geheime und öffentliche Felder. Eine Verschlüsselung der
gesamten Spalte würde öffentliche Routingdaten für Queries und Antworten
verbergen; ein neues Kryptoverfahren wäre ein unnötiger zweiter Vertrag.

## Entscheidung

Ein gemeinsamer Helfer `backend/lib/encrypted-json.js` verschlüsselt und
entschlüsselt ausschließlich benannte Felder innerhalb eines JSON-Objekts:

- Jeder Wert ist eine bestehende `v2:<key-id>:<iv>:<ciphertext>:<tag>`-Envelope.
  Es gibt keine zweite Hülle und kein neues Verfahren.
- Der Helfer ist idempotent: aktiver Ciphertext bleibt unverändert; Legacy- oder
  Previous-Key-Ciphertext wird beim Schreiben mit dem aktiven Schlüssel neu
  verschlüsselt. Ein erneutes Speichern erzeugt kein Doppel-Encrypt.
- `null`, fehlende, leere und maskierte Werte sowie unbekannte Objektformen
  bleiben unverändert. Nicht-geheime Felder bleiben Klartext.
- Lesen akzeptiert historischen Klartext, damit Bestandsdaten nach dem Upgrade
  funktionieren; jedes Schreiben verschlüsselt die betroffenen Felder.
- Manipulierte, abgeschnittene oder mit unbekannter Key-ID versehene Umschläge
  führen zu `SECRET_DECRYPTION_FAILED` mit Feldpfad, ohne den Wert zu wiederholen.
  Ciphertext wird nie als Secret an Provider, ACME, oauth2-proxy oder Dateien
  weitergereicht.
- Die Objection-Modelle `ddns_provider`, `access_list` und `certificate`
  entschlüsseln in `$parseDatabaseJson` und verschlüsseln in
  `$formatDatabaseJson`. Damit funktionieren auch GitOps-Import, Service-Lesen,
  DDNS-API-Aufrufe, ACME-DNS-Challenges und Zertifikatsdateien ohne eigene
  Krypto-Pfade.
- `scripts/rotate-encryption-key.js` erfasst die neuen Felder. Der neue Modus
  `--backfill --dry-run|--yes` verschlüsselt historischen Klartext ohne
  Previous-Key; die normale Rotation bleibt unverändert und benötigt weiterhin
  `SHIELDPM_ENCRYPTION_KEY_PREVIOUS`. Beide Läufe arbeiten in Batches und sind
  idempotent.

## Alternativen

- **Ganze JSON-Spalte verschlüsseln:** verworfen; öffentliche Felder wären für
  Queries, GitOps und Antworten nicht mehr lesbar, und jede Änderung müsste die
  komplette Spalte neu schreiben.
- **Datenbankseitige JSON-Funktionen oder neue Migration:** verworfen; nicht
  portabel über SQLite, MySQL/MariaDB und PostgreSQL und ohne Gewinn gegenüber
  der bestehenden Anwendungskrypto.
- **Neues Schlüsselableitungs- oder Umschlagformat:** verworfen; die vorhandene
  `v2`-Envelope und die Previous-Key-Mechanik sind bereits getestet.
- **Automatische Migration beim Start:** verworfen für diesen Schritt; der
  dokumentierte, wiederholbare Backfill-Lauf bleibt kontrollierbar und blockiert
  den Start nicht bei großen Zertifikatsbeständen.

## Konsequenzen

- Neue und aktualisierte Zeilen enthalten in den genannten Feldern keinen
  Klartext mehr in der Datenbank.
- Bestandszeilen bleiben lesbar; bis zum Backfill-Lauf können sie noch Klartext
  enthalten. Der Lauf meldet verbleibende Werte.
- API-Antworten und Auditdaten bleiben maskiert (DDNS `config` ohne Token/URL,
  Access-List-Secrets entfernt, Zertifikats-Secrets entfernt bzw. als boolesche
  Marker).
- Es ist keine Schema-Migration nötig; die JSON-/Text-Speicherung bleibt für
  SQLite, MySQL/MariaDB und PostgreSQL identisch.
- Ein `/data`-Backup enthält weiterhin Ciphertext und, sofern kein
  `SHIELDPM_ENCRYPTION_KEY` außerhalb liegt, auch den Schlüssel. Der Schutz
  richtet sich gegen einen gestohlenen DB-Dump, nicht gegen ein vollständiges
  Volume-Backup.
- Neue DDNS-, Access-List- und Zertifikats-Audit-Einträge enthalten die
  Zugangsdaten nicht. Historische Audit-Zeilen aus der Zeit vor der
  Audit-Redaktion können noch alte DDNS-Konfiguration im `audit_log.meta`
  tragen; sie werden bei API-Lesen entfernt, aber in dieser Änderung nicht
  rückwirkend verschlüsselt.

## Offene Fragen

- TODO: Optionalen Start-Check ergänzen, der verbleibenden Klartext in den
  geschützten Feldern zählt und nur warnt, ohne ihn automatisch zu schreiben.
- TODO: Prüfen, ob weitere Meta-Felder künftig in dieselbe deklarative Liste
  aufgenommen werden müssen; der Helfer ist dafür wiederverwendbar.

## Verwandte Seiten

- [Entscheidungen](./README.md)
- [Sicherheit](../security/overview.md)
- [Secrets & Sicherheit](../reference/konfiguration/secrets-und-sicherheit.md)
- [DDNS-Provider](../reference/module/ddns-provider.md)
- [Access-Lists](../reference/module/access-lists.md)
- [Zertifikate](../reference/module/zertifikate.md)
- [Index](../index.md)
