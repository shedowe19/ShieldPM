# Stream

## Zweck

Verwaltung von TCP- und UDP-Streams (Layer-4-Forwarding). Ermöglicht das Weiterleiten beliebiger Ports unabhängig vom HTTP-Protokoll.

## Kontext

Streams werden für Dienste verwendet, die nicht über HTTP laufen, z. B. SSH, MQTT, SMTP, DNS, Game-Server, oder beliebige TCP/UDP-Anwendungen. Nginx wird hierfür im Stream-Modus betrieben (siehe `nginx -V` mit `--with-stream`).

## Wichtige Dateien

- `backend/internal/stream.js` — Business-Logik
- `backend/models/stream.js` — Objection.js-Modell
- `backend/templates/stream.conf` — Liquid-Template für TCP-/UDP-`server`-Blöcke im umgebenden Nginx-`stream`-Kontext
- `backend/routes/nginx/streams.js` — REST-API-Routen unter `/api/nginx/streams`
- `backend/lib/access/streams-*.json` — RBAC-Regeln
- `frontend/src/pages/Nginx/Streams/` — UI-Tabelle
- `frontend/src/modals/StreamModal.tsx` — Bearbeitungs-Modal
- `frontend/src/api/backend/createStream.ts`, `deleteStream.ts` — API-Hooks

## Verhalten

1. Benutzer definiert einen Stream mit eingehendem Port (TCP/UDP), Forward-Host, Forward-Port und Protokoll.
2. Optional: TLS-Terminierung für TCP mit Zertifikat und Weitergabe des PROXY-Protokolls (API-Konfiguration).
3. `internal/stream.js` lässt über die Nginx-Engine eine `.conf`-Datei unter `/data/nginx/stream/` erzeugen, die Nginx im Stream-Kontext lädt.
4. Nginx reload erfolgt nach erfolgreicher Konfigurationsprüfung.

## Felder (relevant)

- `incoming_port`, `forwarding_host`, `forwarding_port`
- `tcp_forwarding`, `udp_forwarding` — Protokoll-Flags
- `enabled`, `meta` (Custom-Optionen)
- Optional: `certificate_id` für TLS-Termination

## Zertifikate und Teilupdates

- POST und PUT akzeptieren `domain_names` ausschließlich für die Beantragung eines neuen Zertifikats (`certificate_id: "new"`). Dafür ist mindestens eine Domain erforderlich. Streams speichern dieses Feld nicht in der Datenbank.
- Bei Teilupdates nutzt die Port-Kollisionsprüfung nicht übermittelte Ports und Protokoll-Flags aus dem vorhandenen Datensatz. Zertifikatsänderungen funktionieren dadurch ohne erneute Angabe aller Routing-Felder.
- Die Kollisionsprüfung erkennt auch überlappende Portbereiche, einschließlich ihrer Grenzen. TCP und UDP dürfen denselben Port getrennt verwenden. Eingehende Ports müssen zwischen 1 und 65535 liegen; Bereiche müssen aufsteigend sein.
- Der API-Vertrag erlaubt Portbereiche als String (`"8000-8005"`). Das aktuelle UI wandelt das Feld vor dem Senden mit `Number()` um und unterstützt damit praktisch nur einzelne Ports; Bereiche müssen derzeit über die API konfiguriert werden.
- TLS mit dem Anbieter `internal` verwendet `/data/tls/internal/npm-ID/`; eigene importierte Zertifikate verbleiben unter `/data/tls/custom/npm-ID/`.
- Rohe IPv6-Upstreamadressen erhalten beim Rendern die erforderlichen eckigen Klammern. Bereits geklammerte IPv6-Adressen, IPv4 und Domains bleiben unverändert; der gespeicherte Eingabewert wird nicht geändert. Das gilt für TCP und UDP.
- `forwarding_host` durchläuft für Nicht-Admins dieselbe Private-Upstream-Grenze wie HTTP-Hosts: Legacy-IPv4-Formen werden abgelehnt, DNS-Antworten einzeln geprüft. Ein delegierter Stream auf `127.0.0.1:5432` ist nicht mehr speicherbar; Administratoren behalten die Ausnahme für interne TCP-Ziele.
- Regressionen: `backend/test/internal/host-update-regressions.spec.js` und `backend/test/internal/nginx-render-regressions.spec.js`.
- Der Docker-Smoke validiert akzeptierte Stream-API-Eingaben und prüft sechs tatsächliche TCP-/UDP-Echoverbindungen über das Image-Template. Die IPv4-Kontrollen sowie rohe und geklammerte IPv4-mapped-IPv6-Adressen müssen alle Nutzbytes unverändert übertragen.

## Abhängigkeiten

- `internal/nginx.js` — Config-Generierung und Reload
- `internal/certificate.js` — optionales TLS-Zertifikat
- `internal/audit-log.js` — Protokollierung
- `internal/gitops.js` — automatische Synchronisierung

## Offene Fragen

Siehe zentrale Sammelseite [Offene Fragen](../offene-fragen.md).

## Erstellungsstatus und Konfigurationssperre

Die Erstellungsantwort enthält den aktuellen Nginx-Status. Neue Zertifikatsdomains verwenden das getrennte Request-Schema für Zertifikate; DNS-Credentials werden ausschließlich im Zertifikatskontext aufbewahrt. Löschen und Deaktivieren sind mit der Konfigurationsgenerierung serialisiert.

## Verwandte Seiten

- [Nginx-Engine](./nginx-engine.md)
- [Proxy-Host](./proxy-host.md)
- [Modulübersicht](./README.md)
- [Datenmodell](../daten/datenmodell.md)
