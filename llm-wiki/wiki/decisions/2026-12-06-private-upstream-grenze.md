# ADR: Private-Upstream-Grenze für delegierte Nutzer

Status: active
Last verified: 2026-12-06
Confidence: high

## Zweck

Legt fest, wie ShieldPM öffentliche von internen Upstream-Zielen unterscheidet
und wie DNS-Rebinding nach dem Speichern verhindert wird.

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
`proxy_hosts: manage`. Eine reine Prüfung beim Schreiben reicht nicht: Ein
späterer DNS-Wechsel kann bei einem Reload eines anderen Hosts erneut aufgelöst
werden.

## Entscheidung

Für Nicht-Admins werden Hostnamen beim Rendern erneut mit
`dns.lookup({all:true})` aufgelöst und jede Antwort gegen Loopback, Private,
Link-Local, Reserved, CGNAT, Multicast und Metadata geprüft. Die erste
validierte öffentliche Adresse wird in die gerenderte Konfiguration gepinnt;
der ursprüngliche Hostname bleibt für `Host` und TLS-SNI erhalten
(`proxy_ssl_server_name`/`proxy_ssl_name`). Pools, Custom-Locations und Streams
folgen derselben Regel. Administratoren behalten unveränderte Hostnamen und
private Ziele.

Beim Start werden alle aktivierten, nicht-administrativen Proxy- und
Stream-Hosts einmal neu gerendert, damit auch vor dem Fix geschriebene
Hostname-Configs gepinnt werden. Schlägt die Auflösung fehl oder liefert sie
eine interne Adresse, wird die betroffene Konfiguration quarantänisiert
(`.conf.err`), ein Audit-Event `upstream_boundary_rejected` geschrieben und der
Host bleibt bis zur nächsten erfolgreichen Aktivierung ohne Listener
(fail-closed).

## Alternativen

- **Nur beim Schreiben prüfen:** verworfen; DNS-Rebinding über einen Reload
  eines anderen Hosts bleibt möglich.
- **Revalidierung aller Hosts vor jedem Reload ohne Pinning:** verworfen; sie
  schützt nicht gegen die Race zwischen Auflösung und Nginx-Reload und kann bei
  DNS-Ausfall alle Hosts gleichzeitig ausfallen lassen.
- **Pinning ohne Host-/SNI-Erhalt:** verworfen; HTTPS-Upstreams würden am
  Zertifikatsnamen scheitern.
- **Resolver im Nginx-Request:** verworfen; zusätzlicher Resolver-Pfad und
  Laufzeitabhängigkeit.

## Konsequenzen

- Ein DNS-Wechsel zu einer internen Adresse kann nach dem ersten Pin keinen
  privaten Upstream mehr rendern; ein erneutes Rendern schlägt fail-closed fehl.
- Nicht-administrative Hosts mit mehreren A/AAAA-Antworten nutzen die erste
  validierte Adresse. DNS-Rotation wird erst bei einem erneuten Rendern
  (Host-Änderung oder Neustart) übernommen. Das ist der bewusste Trade-off
  zugunsten einer deterministischen, nicht rebindbaren Konfiguration.
- Ein DNS-Ausfall beim Rendern entfernt den Listener des betroffenen Hosts; die
  Verfügbarkeit ist gegenüber der Sicherheit nachrangig.
- Administratoren und IPv6-Literale bleiben unverändert; mehrdeutige
  IPv4-Schreibweisen werden auch für Admins abgelehnt.

## Offene Fragen

- TODO: Optionaler periodischer Repin-Job, damit delegierte Hosts DNS-Rotation
  ohne Neustart oder Host-Änderung übernehmen.
- TODO: Mehrere validierte Adressen als gewichtete Upstream-Gruppe rendern,
  ohne die Host-/SNI-Semantik zu ändern.

## Verwandte Seiten

- [Entscheidungen](./README.md)
- [Sicherheit](../security/overview.md)
- [Proxy-Host](../reference/module/proxy-host.md)
- [Stream](../reference/module/stream.md)
- [Index](../index.md)
