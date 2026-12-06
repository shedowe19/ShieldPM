# ADR: Private-Upstream-Grenze für delegierte Nutzer

Status: active
Last verified: 2026-12-06
Confidence: high

## Zweck

Legt fest, wie ShieldPM öffentliche von internen Upstream-Zielen unterscheidet und
warum DNS-Auflösung beim Schreiben statt im Nginx-Request erfolgt.

## Titel

`2026-12-06 private-upstream-grenze`

## Status

Seitenstatus: `active`
ADR-Zustand: accepted (Branch `fix/security-hotfix-b`, nicht gemergt)

## Kontext

Der unabhängige Audit SEC-02 zeigt, dass `net.isIP()` die Legacy-Formen `127.1`,
`0177.0.0.1` und `0x7f.0.0.1` nicht erkennt, `getaddrinfo` sie aber als Loopback
auflöst. Zusätzlich akzeptierte die FQDN-Prüfung Namen, die per DNS auf
`127.0.0.1` zeigen. Delegierte Konten haben standardmäßig `streams: manage` und
`proxy_hosts: manage`.

## Entscheidung

Für Nicht-Admins werden Hostnamen nach der Syntaxprüfung mit
`dns.lookup({all:true})` aufgelöst; jede Antwort muss eine öffentliche
Unicast-Adresse sein. Legacy-IPv4-Formen werden vorher abgelehnt. Die Auflösung
erfolgt beim Schreiben, nicht beim Nginx-Rendern. Die geprüfte Adresse wird
nicht in die Konfiguration gepinnt, weil Host-Header, SNI und mehrere A/AAAA-
Antworten erhalten bleiben müssen. Ein späterer DNS-Wechsel ist ein
dokumentiertes Restrisiko und wird bei der nächsten Routing-Änderung erneut
geprüft. Administratoren behalten private Ziele; IPv6-Literale bleiben
unverändert streng.

## Alternativen

- **DNS-Pinning in die Nginx-Konfiguration:** verworfen, weil es Host-Header,
  TLS-SNI, Load-Balancer-Rotation und IPv6-Mehrfachantworten bricht.
- **Nur Syntax prüfen:** verworfen, weil DNS-Rebinding und `nip.io` sonst
  weiterhin Loopback erreichen.
- **Resolver im Nginx-Request:** verworfen, weil es einen parallelen
  Resolver-Pfad und zusätzliche Laufzeitabhängigkeiten einführt.

## Konsequenzen

- Schreibvorgänge können bei DNS-Ausfall fehlschlagen (fail-closed).
- Eine DNS-Änderung nach dem Speichern wird nicht sofort erkannt; ein
  Revalidierungsjob oder Pinning wäre eine spätere Härtung.
- Pools und Maintenance-Felder folgen derselben Grenze über die jeweiligen
  Branch-A-Validatoren.

## Offene Fragen

- TODO: Revalidierung bei bloßem Enable/Disable oder ein periodischer
  Revalidierungsjob für bestehende Hosts.

## Verwandte Seiten

- [Entscheidungen](./README.md)
- [Sicherheit](../security/overview.md)
- [Proxy-Host](../reference/module/proxy-host.md)
- [Stream](../reference/module/stream.md)
- [Index](../index.md)
