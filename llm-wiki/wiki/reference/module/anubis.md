# Anubis (PoW-Gate)

## Zweck

Bot-Schutz durch Proof-of-Work (PoW) Herausforderungen.

## Kontext

Anubis agiert als Gatekeeper vor bestimmten Proxy-Routen und fordert von Clients das Lösen einer rechenintensiven Aufgabe, bevor die Anfrage an das Backend weitergeleitet wird. Dies schützt vor DDoS und automatisiertem Scraping.

## Wichtige Dateien

- `backend/internal/anubis.js` (5 KB) — Business-Logik
- `rootfs/usr/local/bin/launch.sh` — Conditional Startup von Anubis
- `backend/templates/_proxy_logic.conf` — Proxy-Konfiguration für Anubis

## Verhalten

- Wenn aktiviert (Umgebungsvariable `ANUBIS_ENABLED`), leitet Nginx (Frontend) Anfragen an den Anubis-Service weiter.
- Anubis validiert den Client. Wenn die Validierung fehlschlägt, wird eine PoW-Challenge gesendet.
- Bei erfolgreicher Lösung leitet Anubis die Anfrage an das Nginx-Backend weiter ("Sandwich"-Architektur).
- Die Frontend- und Upstream-Unix-Sockets liegen unter `/run/shieldpm/anubis.sock` bzw. `/run/shieldpm/anubis-upstream.sock` (`launch.sh`, `proxy_host.conf`). Der Start setzt sowohl `ANUBIS_ENABLED=true` (Standard bei vorhandenem Binary) als auch ein ausführbares Anubis-Binary voraus.
- `internal/anubis.js` übernimmt Regeln aktivierter, nicht gelöschter Hosts mit `anubis_enabled=1` und bindet sie über `X-ShieldPM-Host` an ihre Domains. Ohne Regeln erzeugt es lediglich den eng passenden `shieldpm-placeholder` für `AnubisPlaceholderBot`; ein automatisch angelegtes Crawler-Blockierprofil existiert nicht.
- Version 1.27.0 und die SHA-256-Digests für `amd64`/`arm64` stehen zentral in `rootfs/usr/local/bin/third-party-binaries.sh`; Dockerfile und nativer Installer prüfen sie vor dem Entpacken. Upstream veröffentlicht `.asc`-Signaturen, aber keinen dokumentierten öffentlichen Schlüssel; der SHA-256-Pin ist daher verbindlich.
- Die Policy-Datei `/data/anubis/policy.yaml` wird nach einer zweisekündigen Entprellung neu geschrieben und der Prozess per `SIGHUP` benachrichtigt. Manuelle Änderungen sind dadurch nicht dauerhaft.

## Abhängigkeiten

- Externer Anubis-Service

## Offene Fragen

Siehe zentrale Sammelseite [Offene Fragen](../offene-fragen.md).

## Domainbindung der Regeln

Die Policy-Erzeugung liest Domains aus `host_domains`. Wildcard-Domains werden in gültige reguläre Ausdrücke übersetzt. Benutzerdefinierte Headerregeln können den intern gesetzten `X-ShieldPM-Host`-Filter nicht überschreiben; dadurch bleiben Regeln an ihren Host gebunden.

## Verwandte Seiten

- [Architektur-Überblick](../architektur/ueberblick.md)
- [Proxy-Host](./proxy-host.md)
- [Access-Lists](./access-lists.md)
- [OAuth2-Proxy (SSO)](./oauth2-proxy.md)
- [Modulübersicht](./README.md)

## Übereinstimmung mit Nginx-Hostnamen

Die Domainbindung nutzt kleingeschriebene ASCII-IDNs wie Nginx. Wildcards erfassen auch mehrere Subdomain-Ebenen. Headerfilter werden sowohl unter dem Schemafeld `headers` als auch unter den bisherigen `headers_regex`-/`headersRegex`-Namen übernommen; ein Filter kann die interne Hostbindung weiterhin nicht ersetzen. `anubis-policy.spec.js` prüft die tatsächlich erzeugte YAML-Policy.

Eine Generationsnummer verwirft verspätete Datenbankantworten älterer Policy-Aufträge. Dadurch kann ein bereits überholter Hostzustand die neuere Policy nicht nachträglich überschreiben.
