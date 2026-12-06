# ADR: Strikte Maintenance-Zeitfelder und begrenzte Multipart-Formulare

Status: active
Last verified: 2026-12-06
Confidence: high

## Zweck

Dokumentiert die Eingabegrenzen des Security-Hotfix A für Maintenance-Felder,
Upstream-Pools und Multipart-Uploads.

## Titel

`2026-12-06 security-hotfix-a`

## Status

Seitenstatus: `active`
ADR-Zustand: accepted (Branch `fix/security-hotfix-a`, nicht gemergt)

## Kontext

`maintenance_end` landete ungeprüft in einer einfach gequoteten
Nginx-`sub_filter`-Direktive und in einem HTML-Attribut. Zertifikats- und
Avatar-Uploads hatten nur eine Dateigrößen-, aber keine Datei-/Feld-/Part-Grenze;
`/certificates/validate` war nur per JWT geschützt. Upstream-Pools übernahmen
Ziele ohne Zugriffskontext.

## Entscheidung

Maintenance-Zeitfelder akzeptieren ausschließlich `null`, SQL-Datetime
(`YYYY-MM-DD HH:mm:ss`) oder ISO-8601 mit optionalen Sekundenbruchteilen und
Zeitzone. Die Templates kodieren die Werte als HTML-Zeichenreferenzen, sodass
sie weder die Nginx-Zeichenkette noch das HTML-Attribut verlassen. Multipart-
Formulare erhalten feste Grenzen für Dateigröße, Dateianzahl, Felder, Parts und
Feldgröße; ein zusätzlicher Parser-Slot oberhalb des Business-Limits lässt die
Route eine Überschreitung als 400 erkennen. Berechtigungen werden vor dem
Parsen des Bodys geprüft. Pool-Ziele, Host-Header und SNI laufen durch dieselbe
Private-/Reserved-Prüfung wie `forward_host`; die Status- und manuellen
Monitor-Probes validieren vor dem TCP-Connect erneut.

## Alternativen

- **Nur escapen, nicht validieren:** verworfen; Escaping allein lässt beliebige
  Datetime-Strings und HTML-Inhalte zu und erschwert Fehlersuche.
- **`files: 1` für Zertifikate:** verworfen; der legitime UI-Flow sendet
  Zertifikat, Key und Intermediate. Busboy würde Überschüsse still verwerfen.
- **`useTempFiles`:** verworfen für diesen Hotfix; die festen Limits begrenzen
  den Speicher und vermeiden eine neue Cleanup-Lücke. Streaming bleibt eine
  spätere Option.
- **Pool-Ziele nur syntaxprüfen:** verworfen; der Zugriffskontext muss vor dem
  Speichern und vor Probes wirken.

## Konsequenzen

- Bestehende SQL- und ISO-Datetimes funktionieren weiter.
- Ein Zertifikats-Request mit mehr als drei Dateien oder ein Avatar-Request mit
  mehr als einer Datei endet mit 400 statt mit stillem Kürzen.
- Die Zertifikats-/Avatar-Payloads bleiben speicherbasiert, aber bounded.
- Die DNS-Auflösung von Pool-Zielen liefert Branch B; Branch A blockiert
  literale private/reservierte Ziele bereits.

## Offene Fragen

- TODO: Streaming-/Temp-Datei-Variante mit explizitem Cleanup prüfen, falls die
  Uploadgrößen später steigen.
- TODO: Per-User-Rate-Limit für Uploads ergänzen.

## Verwandte Seiten

- [Entscheidungen](./README.md)
- [Sicherheit](../security/overview.md)
- [Proxy-Host](../reference/module/proxy-host.md)
- [Zertifikate](../reference/module/zertifikate.md)
- [Index](../index.md)
