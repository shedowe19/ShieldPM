# Secrets & Sicherheit

## Zweck

Dokumentation geheimer Werte und Sicherheitsmechanismen.

> **Niemals echte Secrets, Tokens oder Passwörter dokumentieren.**

## Geheime Variablen

| Variable                 | Beschreibung                                                                                                    |
| ------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `CSRF_SECRET`            | Stabiler CSRF-Token-Secret (mindestens 32 zufällige Zeichen empfohlen); ohne Wert je Prozessstart neu generiert |
| `DB_MYSQL_PASSWORD`      | MySQL-Passwort                                                                                                  |
| `DB_POSTGRES_PASSWORD`   | PostgreSQL-Passwort                                                                                             |
| `ACME_EAB_HMAC_KEY`      | ACME HMAC-Key                                                                                                   |
| `INITIAL_ADMIN_PASSWORD` | Initiales Admin-Passwort                                                                                        |

## Datenbankverschlüsselung

Sensible Felder werden mit AES-256-GCM als `v2:<key-id>:<iv>:<ciphertext>:<tag>`
gespeichert. Das gilt auch für einzelne Felder in JSON-/Meta-Spalten:

| Bereich       | Feld(er)                                                                                                              |
| ------------- | --------------------------------------------------------------------------------------------------------------------- |
| DDNS-Provider | `config.token`, `config.url`; `zone_id` und andere nicht-geheime Felder bleiben Klartext                              |
| Access-List   | `meta.oauth2_client_secret`, `meta.oauth2_cookie_secret`, `meta.oidc_client_secret` sowie die camelCase-Aliase         |
| Zertifikat    | `meta.dns_provider_credentials`, `meta.certificate_key` sowie die camelCase-Aliase                                     |
| Bereits vorher | Git-/Terminal-Zugangsdaten, Tunnel-Token, Tor-/WireGuard-Keys, Notification-Secrets, TOTP-/Duo-/OIDC-Client-Secrets |

`backend/lib/encrypted-json.js` verschlüsselt nur die genannten Pfade, ist
idempotent (aktiver Ciphertext bleibt unverändert) und akzeptiert Klartext nur
lesend für Bestandsdaten. Beim nächsten Schreiben wird Klartext verschlüsselt.
Ein manipulierter oder mit unbekanntem Schlüssel erzeugter Umschlag führt zu
einem klaren Fehler; Ciphertext wird nie als Secret weitergereicht.

Bestandsdaten werden ohne Schlüsselwechsel mit dem Backfill-Modus migriert:

```bash
node backend/scripts/rotate-encryption-key.js --backfill --dry-run
node backend/scripts/rotate-encryption-key.js --backfill --yes
```

Der Lauf ist idempotent, arbeitet in Batches und aktualisiert nur die betroffenen
JSON-Spalten. Die Schlüsselrotation nutzt weiterhin
`SHIELDPM_ENCRYPTION_KEY_PREVIOUS`; der bestehende Befehl erfasst die neuen Felder
mit. Nach erfolgreicher Rotation kann der Previous-Key entfernt werden.

## Interne Secrets

| Datei                      | Beschreibung                                                                                   |
| -------------------------- | ---------------------------------------------------------------------------------------------- |
| `/data/shieldpm/keys.json` | JWT-Signaturschlüssel und persistenter `encryptionKey` für AES-GCM und serverseitige HMAC-Tags |
| `/data/tls/*`              | SSL-Zertifikate und private Schlüssel                                                          |

Die Schlüsseldatei wird mit Modus `0600` geladen und über vollständig geschriebene temporäre Dateien aktualisiert. Fehlgeschlagene Schreibvorgänge beim Ergänzen des Verschlüsselungsschlüssels erhalten die bisherigen Signaturschlüssel. Konkurrierende erstmalige Ersteller übernehmen die bereits veröffentlichte Datei, statt sie zu überschreiben. Details: [Instanzkonfiguration](./config-dateien.md#persistente-instanzkonfiguration).

## Sicherheitsmechanismen

- Passwort-Hashing: `bcryptjs`
- JWT: `jsonwebtoken`
- CSRF: `csrf-csrf`
- Rate-Limiting: `express-rate-limit`
- Security-Header: `helmet`
- 2FA: TOTP, WebAuthn, Duo

## Autorisierung und Authentifizierungszustand

- Signaturprüfung allein genügt nicht: Der Access-Layer prüft den aktuellen Kontostatus und die Token-Scopes bereits beim Laden.
- Rollenänderungen sind von gewöhnlichen Profiländerungen getrennt berechtigt. Eine ausstehende zweite Faktorprüfung kann ihre eigene 2FA-Verwaltung nicht aufrufen.
- Refresh-Replay-Sperren müssen vor dem ausgehenden Fehler dauerhaft gespeichert sein. Passkey-/Duo-Challenges und Backup-Codes sind nur einmal verwendbar.
- Access-List-Audit-Einträge entfernen die dort bekannten SSO-Secrets; Passwort-Hinweise verraten keine Passwortbestandteile.
- TOTP-Codes werden je Methode und Zeitschritt atomar einmalig verbraucht. Logout widerruft auch die Nachfolger eines bereits rotierten Refresh-Tokens.
- AES-GCM-Umschläge akzeptieren ausschließlich das von der Anwendung erzeugte Hexformat mit 96-Bit-IV und 128-Bit-Tag; ungültige Suffixe werden nicht stillschweigend abgeschnitten.

Details: [Benutzer & Auth](../module/benutzer-auth.md), [2FA-Service](../module/2fa-service.md), [Session-Verwaltung](../module/auth-session-service.md), [Access-Lists](../module/access-lists.md).

## API-Limits und Demo-Modus

Die globalen API-Limiter trennen lesende und schreibende Anfragen: Reads
(`GET`/`HEAD`/`OPTIONS`) dürfen 5.000 Anfragen je IP in 15 Minuten, Writes
(`POST`/`PUT`/`PATCH`/`DELETE` und sonstige Methoden) 400. Beide gelten für die
tatsächlichen Backendpfade wie `/users` und `/tokens`; der vorgeschaltete Nginx
entfernt den äußeren `/api`-Präfix. Der separate Login-Limiter in
`backend/routes/tokens.js` bleibt unverändert und enger. Ohne die Trennung
konnte ein offener Analytics-Tab mit reinen GET-Polls das gemeinsame Budget
aufbrauchen und auch den Login blockieren.

Der Demo-Modus sperrt alle schreibenden Benutzeraktionen einschließlich 2FA, Avatar und kodierter ID-Pfade sowie `PUT`-Änderungen globaler Einstellungen. Bei gesperrten internen Weiterleitungszielen werden auch Groß-/Kleinschreibung, abschließender DNS-Punkt und geklammerte IPv6-Adressen berücksichtigt. REST und KI prüfen bei Streams das tatsächliche Feld `forwarding_host`. Diese Prüfung ersetzt keine Netzwerktrennung des Demo-Systems und keine DNS-Auflösungskontrolle.

Regressionstests: `backend/test/routes/api-rate-limit.spec.js` prüft die
getrennten Buckets über ein vollständiges 15-Minuten-Analytics-Pollingmuster,
einen erreichbaren Login und einen weiterhin greifenden Write-Flood-Schutz;
`backend/test/app-json-spaces.spec.js` prüft kompaktes Produktions-JSON;
`backend/test/lib/demo-mode.spec.js` prüft die tatsächlich verwendeten Methoden
und Pfadvarianten.

## Verwandte Seiten

- [Umgebungsvariablen](./umgebungsvariablen.md)
- [Instanzkonfiguration](./config-dateien.md)
