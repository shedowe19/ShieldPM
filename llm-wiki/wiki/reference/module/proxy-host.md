# Proxy-Host

## Zweck

Verwaltung von Reverse-Proxy-Hosts — das Kernfeature von ShieldPM.

## Kontext

Proxy-Hosts leiten eingehende HTTP/HTTPS-Anfragen an Upstream-Server weiter. Sie sind das am häufigsten verwendete Feature.

## Wichtige Dateien

- `backend/internal/proxy-host.js` — Business-Logik
- `backend/models/proxy_host.js` — Objection.js-Modell
- `backend/templates/proxy_host.conf` — Nginx-Template
- `backend/templates/_proxy_logic.conf` — Gemeinsame Proxy-Logik
- `backend/routes/nginx/proxy_hosts.js` — API-Routen
- `frontend/src/modals/ProxyHostForwardingFields.tsx` — Formularbereich für Schema, Zielhost, Zielport und Index-Datei
- `frontend/src/modals/ProxyHostPhpSettings.tsx` — Formularbereich für PHP-Hosting bei `path`-Forwarding

## Verhalten

1. Benutzer erstellt Host über UI oder API
2. `internal/proxy-host.js` prüft Berechtigungen und validiert
3. Model speichert in DB (inkl. `host_domains`-Relation)
4. `nginx.js` rendert Template und schreibt `.conf`
5. Nginx wird neu geladen

Manuelle Updates schreiben ausschließlich die angefragten Hostfelder und die ausdrücklich normalisierten
Domainrelationen. Geladene Besitzer-, Zertifikats- und Access-List-Graphen sowie Erstellungs-/Änderungszeitstempel
gehören nicht in diesen Schreibgraph. Der vollständige vorherige Zustand bleibt getrennt als verschlüsselter
Versions-/Rollback-Snapshot erhalten. Nach dem Warten auf die Konfigurationssperre werden nur die benötigten
aktuellen SSL-/HSTS-Felder ergänzt; ausgelassene Felder und Geheimnisse werden nicht aus einem älteren
Lesesnapshot zurückgeschrieben. `mariadb-proxy-host-update.spec.js` prüft den tatsächlichen Service auf einem
strikten Server einschließlich unveränderter gemeinsam genutzter Zertifikate und Access Lists.

Die Bearbeitungsdialoge für Proxy-, Redirect-, 404-Hosts und Streams fragen beim Öffnen die aktuelle Host-ID
erneut ab, auch wenn React Query noch einen Cacheeintrag besitzt. Erst die erfolgreiche Antwort initialisiert
das Formular. Scheitert dieser Abruf, zeigt der Dialog den Fehler und erlaubt kein Speichern alter Cachewerte.
Danach bleibt der ursprüngliche Formularstand bei Hintergrundabfragen erhalten, damit ein geöffneter Entwurf
nicht überschrieben wird. Das verhindert keine konkurrierenden Änderungen nach dem Öffnen.
`frontend/src/modals/HostModal.fresh-data.test.tsx` prüft diese Übergänge mit den tatsächlichen Query-Hooks
und Formik-Dialogen; die API-Antworten werden dabei simuliert.

## Sicherheitsgrenzen für Host-Eingaben

- `maintenance_start` und `maintenance_end` akzeptieren nur `null` sowie SQL-Datetime
  (`YYYY-MM-DD HH:mm:ss`) oder ISO-8601 mit optionalen Sekundenbruchteilen und Zeitzone. Der
  gemeinsame Validator prüft Länge und Kalenderdatum und lehnt Steuerzeichen, Quotes, Semikolon,
  Raute und Backslash ab. Die Templates kodieren beide Werte zusätzlich als HTML-Zeichenreferenzen,
  bevor sie in das einfach gequotete `sub_filter`-Argument gelangen. GitOps- und
  Revisionsschreibpfade nutzen denselben Validator.
- Upstream-Pools prüfen jedes Ziel, `host_header` und `tls_server_name` mit derselben
  Private-/Reserved-Grenze wie `forward_host`. Nicht-Admins dürfen nur öffentliche Ziele speichern;
  Admins behalten private Ziele. Die Pool-Statusabfrage und ein manueller Monitor-Check validieren
  vor jedem TCP-Connect erneut, damit ein delegierter Nutzer keinen Port-Scan auslösen kann.
- `adv_limit_req_unit` akzeptiert serverseitig nur `s`, `m` oder `null`; derselbe
  Vertrag gilt für API-Schema, AI-Tool-Schema, GitOps-Import und Revision-Restore. Die
  Templates serialisieren Einheit und numerische Rate/Burst als Lua-Daten (`luaString`,
  `plus: 0`), sodass auch eine alte oder out-of-band geschriebene Row keinen Lua-Code
  einschleusen kann.
- Regressionen: `backend/test/lib/maintenance-validation.spec.js`,
  `backend/test/internal/upstream-pool-access.spec.js`,
  `backend/test/routes/multipart-upload-limits.spec.js`,
  `backend/test/internal/host-template-injection.spec.js` und
  `backend/test/internal/ai-tool-security.spec.js`.

## Private-Upstream-Grenze für Delegierte

- `validateUpstreamHost` löst öffentliche Hostnamen für Nicht-Admins mit `dns.lookup({all:true})`
  auf und prüft jede Antwort gegen Loopback, Private, Link-Local, Reserved, CGNAT, Multicast und
  Metadata. Schlägt die Auflösung fehl oder ist eine Antwort intern, wird der Schreibvorgang
  abgelehnt. Beim Rendern wird die erste validierte öffentliche Adresse in `proxy_pass` gepinnt;
  `Host` und TLS-SNI bleiben der ursprüngliche Name. Ein späterer DNS-Wechsel kann dadurch nicht
  auf ein privates Ziel zeigen. Beim Start werden bestehende delegierte Configs einmal neu
  gerendert; scheitert die Prüfung, wird die Config quarantänisiert und ein Audit-Event
  geschrieben.
- Legacy-IPv4-Formen wie `127.1`, `0177.0.0.1`, `0x7f.0.0.1` und rein numerische Ganzzahlen
  werden vor der Namensprüfung abgelehnt, weil `getaddrinfo` sie weiterhin als Loopback auflöst.
- Dieselbe Grenze gilt für `forward_host`, Custom-Locations und Streams. Administratoren behalten
  private Ziele; IPv6-Literale werden nicht gelockert.
- Regressionen: `backend/test/lib/upstream-ssrf.spec.js`,
  `backend/test/lib/host-input.spec.js`.

## Konfigurationsvorschau vor dem Speichern

Das Erstellen und Bearbeiten bietet über `ProxyHostConfigPreview.tsx` eine Vorschau der aktuellen Formulardaten.
`POST /api/nginx/proxy-hosts/preview` akzeptiert den normalen Create-Payload;
`POST /api/nginx/proxy-hosts/:host_id/preview` den normalen Update-Payload. Beide Routen benötigen
Proxy-Host-Verwaltungsrechte, die Update-Route prüft zusätzlich die Berechtigung und Sichtbarkeit der
konkreten Host-ID. Domains sowie neue Zertifikats-/Access-List-Referenzen werden wie beim Speichern geprüft.
Für Firewall-Listen benötigt die Vorschau zusätzlich Leserechte auf sämtliche Zuordnungen aus gespeichertem
Host und Entwurf, auch wenn die Firewall deaktiviert ist oder eine Zuordnung im Entwurf entfernt wird.

`internal/proxy-host-preview.js` lädt die Render-Relationen des berechtigten Hosts, verwendet
`nginx.renderConfig()` und liest für Änderungen ausschließlich dessen aktive numerische `.conf` (ohne
Symlinks zu folgen). Der Diff vergleicht Zeilen nach Entfernen von Einrückung und Leerzeilen, damit
`nginxbeautifier` keine scheinbaren Direktivenänderungen verursacht. Die Vorschau gibt
den gerenderten Entwurf **vor** der kosmetischen Formatierung zurück. OIDC-Client-Secrets,
Terminal-Handoff-Token und bekannte geheime Direktiven werden in Ausgabe und Diff maskiert.

Die automatisch generierten Firewall-CIDR-Tabellen werden in Entwurf und aktivem Vergleich durch Anzahl und
SHA-256-Prüfsumme ersetzt. Die Prüfsumme berücksichtigt die geordneten kompilierten Adress-/Regelreferenzen;
Einrückung und CRLF ändern sie nicht. Der Entwurf rendert diese Tabellen bereits kompakt, die aktive Datei
wird in 64-KiB-Blöcken gelesen. Es gelten 512 MiB für die Rohdatei und 2 MiB für die kompakte Ausgabe.
Die Einschränkung `firewall-rule-summaries` erklärt diese Darstellung in der Oberfläche. Die übrige
Konfiguration bleibt sichtbar; die produktive Generierung enthält weiterhin alle Firewall-Regeln.
Details stehen unter [IP-Firewall](./ip-firewall.md#konfigurationsvorschau).

Der Aufruf schreibt weder Host-Datenbankeinträge noch Konfigurationsdateien, legt keine Zertifikate an,
ruft keinen Nginx-Test oder Reload auf und ist **kein** Syntax- oder Laufzeittest. Erst der reguläre
Speichervorgang prüft die Gesamtkonfiguration mit `nginx -tq` und aktiviert sie. Ein neuer Host erhält
in der Vorschau die Platzhalter-ID `0`; ID-abhängige Direktiven ändern sich nach der tatsächlichen
ID-Vergabe. Wenn ein neues Zertifikat angefordert wurde (`certificate_id: "new"`), fehlt dessen
noch nicht erstellter TLS-Block im Entwurf. Der UI-Hinweis erklärt beide Einschränkungen.

## Zstd-Komprimierung pro Proxy-Host

`zstd_enabled` ist eine persistierte, standardmäßig deaktivierte Boolean-Option je Proxy-Host. Das Template schreibt
in jedem generierten Serverblock — einschließlich des internen Anubis-Upstreams — explizit `zstd off;` und
`zstd_static off;`, solange die Option deaktiviert ist;
damit überschreibt der Host eine globale Zstd-Voreinstellung. Bei bewusstem Opt-in rendert es `zstd on;` und
`zstd_static on;`. Dies isoliert fehlerhafte Zstd-Modulbuilds auf geprüfte Hosts, während gzip und Brotli unverändert
verfügbar bleiben.

Die Option ist über die Create-/Update-OpenAPI-Verträge und den Schalter **Zstd-Komprimierung** in den Proxy-Host-
Optionen verfügbar. `backend/test/internal/zstd-proxy-host-compression.spec.js` prüft beide Renderpfade sowie die API-
Verträge; die Frontend-Formtests prüfen Default und Roundtrip. GitOps erhält den Wert über seine explizite
Proxy-Host-Import-Whitelist.

## Resumable Upload Relay

Das optionale `upload_relay_enabled` aktiviert je Host transparentes Upload-Passthrough. Der Nginx-Renderer verwendet den vorhandenen privaten HTTP(S)-Upstream und erhält Request-URI, Methode und Upload-Header; ein getrennt konfigurierter Zielpfad ist nicht nötig. Der generische `upload_relay_path` (Standard `/_shieldpm-upload`) wird an denselben URI des Upstreams weitergereicht, sodass ein tus-fähiger Dienst seine eigenen Sessions und Ziele verwaltet. Nextcloud-WebDAV-Uploads unter `/remote.php/dav/uploads/` erkennt ShieldPM automatisch; `Destination` bleibt erhalten. In diesen speziellen Upload-Locations werden Request- und Response-Buffering deaktiviert sowie `client_max_body_size` und die beiden ModSecurity-Request-Body-Limits angehoben: beim generischen Pfad auf die konfigurierbare Chunk-Größe (5 bis 90 MiB), bei Nextcloud fest auf 100 MiB. Die übrigen WAF-Regeln bleiben aktiv; andere Host-Pfade behalten ihre bisherigen Limits. Bei Anubis-Hosts passieren die öffentlichen Upload-Requests weiterhin Anubis und gehen erst danach zum privaten Upstream. Eine bestehende Access List bleibt wirksam, ist aber optional; bei `pass_auth: false` wird Basic-Authorization auch in speziellen Upload-Locations nicht weitergereicht. Die Migration führt ältere lokale tus-Kompatibilitätsfelder weiter, aber sie sind nicht Teil des normalen UI-Workflows.

Die routenspezifischen Upload-Location-Blöcke bleiben von ShieldPMs Admin-CSRF-Prüfung getrennt, weil sie ausschließlich als Nginx-Passthrough zwischen öffentlichem Proxy Host und dessen privatem Upstream arbeiten. Normale Proxy-Host-Verwaltungswrites bleiben CSRF-geschützt. Details zu Transparenz, Protokollgrenzen und Nextcloud-WebDAV stehen unter [Upload-Relay](./upload-relay.md).

## Proxy-Host-Diagnose

Die [Proxy-Host-Diagnose](../features/proxy-host-diagnostics.md) kann aus der Liste für einen sichtbaren Host gestartet werden. Ihre Netzwerkprüfungen lesen die gespeicherte Konfiguration ohne Änderung der Host-Einstellungen.

## Tabellenansicht und Spaltenauswahl

Die Proxy-Host-Tabelle bietet rechts oberhalb der Liste eine Spaltenauswahl. `TableWrapper.tsx` stellt den Schalter
bereit; `Table.tsx` zeigt je nach Auswahl die neun Datenspalten Symbol, Eigentümer, Quelle, Ziel, SSL, Zugriff,
Status, Dienstprüfung und Latenz. Jede ist einzeln ausblendbar, standardmäßig sind alle sichtbar. Die Auswahl wird
im Browser über `localStorage` für erneutes Laden gespeichert. Das Zeilen-Aktionsmenü bleibt unabhängig von der
Auswahl erreichbar. Die Spaltenauswahl verändert keine API-Daten, Host-Konfiguration oder Monitor-Ausführung.

Sind Dienstprüfung und Latenz gleichzeitig ausgeblendet, übergibt die Tabelle keine Host-IDs an die Statusabfrage.
Dadurch pausieren deren 30-Sekunden-Abfragen. Sobald wieder eine der beiden Spalten sichtbar ist, lädt React Query
aktuelle Werte auch innerhalb des sonst üblichen Cache-Zeitfensters. Der Abbruch einer nicht mehr beobachteten
Abfrage reicht bis zum HTTP-Request; ein anderer sichtbarer Verbraucher derselben Statusabfrage bleibt aktiv.
Der Überwachungsdialog und die Hintergrundprüfungen des Backends laufen unabhängig davon weiter.

`frontend/src/lib/serviceIcons.ts` ordnet bekannte Hostnamen und Forward-Ports lokal einem Icon aus dem
Homarr-Dashboard-Icons-CDN zu; zuerst wird ein passender Hostname **mit** Port versucht, dann ein reiner
Port-Treffer. Die Formularoptionen `iconType` (`auto`, `custom`, `none`) und `iconUrl` steuern die Darstellung über
`ServiceIcon.tsx`. Eine eigene URL wird nur bei `custom` verwendet; ohne Treffer erscheint das Fallback-Symbol.
Die Icon-Spalte lässt sich unabhängig von den übrigen Datenspalten ausblenden.

## Listen-Paginierung

`GET /api/nginx/proxy-hosts` bleibt ohne Paginierungsparameter abwärtskompatibel und liefert weiterhin das bestehende
Array, etwa für die Analytics-Hostauswahl. Die Proxy-Host-Tabelle verwendet dagegen `page` (einsbasiert) und `limit`;
`limit` ist auf 1 bis 100 begrenzt und hat im paginierten Vertrag den Standard 100. Die Antwort lautet dann:

- `items`: höchstens `limit` Proxy-Hosts
- `pagination.page`, `pagination.limit`, `pagination.totalItems`, `pagination.totalPages`

Die Berechtigungs- und Owner-Einschränkung sowie die Suche werden vor Count und Seitenauswahl angewandt. `query` sucht
teilweise und mit literaler Behandlung von `%`, `_` und `!` in Domainnamen und Upstream-Host; bei einer ausschließlich
numerischen Suche wird der Upstream-Port exakt berücksichtigt. Die Tabelle verwendet `getProxyHostsPage()` und
`useProxyHostsPage()` mit einer React-Query-Cache-ID, die
Seite, Limit, Suche und Expansions enthält. Nach dem Löschen invalidiert der bestehende Präfix `proxy-hosts` alle Seiten;
ist dadurch eine spätere Seite leer, wechselt die Oberfläche zur vorherigen gültigen Seite zurück.

## Custom Locations

Das Feld `locations` (gleichnamiges DB-Feld, JSON-Array) erlaubt zusätzliche Nginx-`location`-Blöcke pro Host. Jeder Eintrag enthält `path`, `forward_scheme`, `forward_host`, `forward_port`, optional `forward_path` und `advanced_config`.

Mechanik in `nginx.js` → `renderLocations(host)`:

1. Iteration über `host.locations`.
2. Für jede Location wird eine Kopie mit den Host-Eigenschaften (`access_list_id`, `certificate_id`, `ssl_forced`, `caching_enabled`, `block_exploits`, `allow_websocket_upgrade`, `http2_support`, `hsts_enabled`, `hsts_subdomains`, `access_list`, `certificate`) gemischt.
3. Enthält `forward_host` einen Slash und beginnt nicht mit `/` oder `unix`, wird nach dem ersten Segment getrennt: erster Teil → `forward_host`, Rest → `forward_path`.
4. Das Liquid-Template `backend/templates/_proxy_host_custom_location.conf` wird pro Location gerendert.
5. Alle gerenderten Strings werden konkateniert und als String an das Haupt-Template `proxy_host.conf` übergeben.
6. Vor dem Ersetzen des Arrays durch den gerenderten String wird eine Custom-Location mit `path === "/"` erkannt. Sie deaktiviert die Standard-`/`-Location (`use_default_location = false`).
7. Custom-Locations mit abschließendem Slash erhalten den Redirect ohne Slash; statische Ziele mit abschließendem Slash verwenden `alias`.

## Interne Daten und API-Antworten

- Der Objection-Hook `$afterFind()` bildet die geladenen `host_domains` auf `domain_names` ab und normalisiert Wartungszeitpunkte. Der frühere Name `$afterGet()` wurde von Objection nicht aufgerufen. Ein echter SQLite-Graph-Fetch in `tor-host-reassignment.spec.js` prüft die Domainabbildung auch bei JSON-Antworten.
- Konfigurationsgenerierung und interne Aktualisierung behalten den tatsächlichen Pfad verwalteter Websites. Öffentliche Antworten zeigen für `/data/websites/...` weiterhin `(managed)`; beim Zurücksenden dieses Platzhalters bleibt der bestehende Pfad erhalten.
- `backend/lib/host-response.js` entfernt Git-/Terminal-Zugangsdaten und Geheimnisse expandierter OAuth-/OIDC-Zugriffslisten aus Antworten und Proxy-Host-Auditdaten. Die Konfigurationsgenerierung erhält intern die erforderlichen Originaldaten.
- Leere Terminal-Passwort-/Private-Key-Felder bei Updates behalten vorhandene Zugangsdaten. Neue Git-Zugangsdaten werden bereits beim Erstellen verschlüsselt.
- Aktivieren lädt auch `access_list.clients` und `access_list.items`, damit bestehende Regeln erhalten bleiben.
- `backend/test/internal/host-update-regressions.spec.js` prüft diese Abläufe mit gemockten Datenbank- und Nginx-Aufrufen.

## Atomare Speicherung der Domains

Erstellung und Aktualisierung schreiben den Proxy-Host und seine normalisierten Domainzeilen gemeinsam in einer Datenbanktransaktion. Objections `insertGraphAndFetch()` und `upsertGraphAndFetch()` bestehen aus mehreren SQL-Anweisungen und starten selbst keine Transaktion. Scheitert eine Domain-Einfügung, bleibt daher weder ein unvollständiger neuer Host zurück noch verliert ein vorhandener Host seine bisherigen Domains. Nginx-Generierung und Audit folgen erst nach dem Commit.

`backend/test/internal/fifth-proxy-graph-transactions.spec.js` prüft beide Fehlerpfade mit den echten Modellen, SQLite und einem ablehnenden Datenbanktrigger sowie erfolgreiche Erstellung und Änderung.

## Abhängigkeiten

- [Proxy-Host-Überwachung](./proxy-host-monitor.md) — optionaler aktiver Upstream-Check, Zustand und Verlauf
- `internal/nginx.js` — Config-Generierung und Reload
- `internal/certificate.js` — SSL-Zertifikat-Zuordnung
- `internal/access-list.js` — Zugriffslisten
- `internal/audit-log.js` — Protokollierung
- `models/proxy_host.js` — Datenbank-Modell
- `models/host_domain.js` — Domain-Zuordnung

## Offene Fragen

Siehe zentrale Sammelseite [Offene Fragen](../offene-fragen.md).

## Verwandte Seiten

- [Nginx-Engine](./nginx-engine.md)
- [Redirection-Host](./redirection-host.md)
- [Dead-Host](./dead-host.md)
- [Stream](./stream.md)
- [Host (gemeinsame Logik)](./host.md)
- [Zertifikate](./zertifikate.md)
- [Access-Lists](./access-lists.md)
- [Git-Deploy](./git-deploy.md)
- [Modulübersicht](./README.md)
- [Datenmodell](../daten/datenmodell.md)

## Ergänzungen der zweiten Codeprüfung

Beim Löschen und Deaktivieren von Proxy-, Redirect-, 404-Hosts und Streams laufen Datenbankflag, Config-Entfernung und Reload in der Nginx-Warteschlange. Die Aktivierung stellt Datenbankzustand und Dateien bei einem fehlgeschlagenen Reload gemeinsam wieder her. Für Proxy-Host-Änderung, Aktivierung und Deaktivierung bleiben keine Datenbanktransaktionen während der langsamen Nginx-Prüfung offen. Ein Fehler beim Schreiben, Entfernen oder Reload setzt das Flag zurück und stellt eine zuvor vorhandene Konfiguration wieder her; anschließend wird diese erneut geladen. Audit-Einträge, GitOps und das Beenden des Proxy-Pollings folgen erst nach erfolgreichem Abschluss. Eine alte Sicherung wird nicht als aktive Konfiguration wiederbelebt, wenn vor der Änderung keine Config-Datei existierte. Bereits wartende Konfigurationsgenerierungen können dadurch nicht nachträglich die gerade entfernte Datei wiederherstellen.

`backend/test/internal/host-removal-rollback.spec.js` prüft alle acht Lösch-/Deaktivierungspfade mit SQLite und temporären Konfigurationsdateien, einschließlich Schreib-, Datei- und Reloadfehlern. Nginx-Prozessaufrufe werden dabei simuliert.

DNS-Zugangsdaten verbleiben ausschließlich im Zertifikatskontext. Für verwaltete Git-Websites sperrt die generierte Nginx-Konfiguration Symlinks und für statische Hosts den Zugriff auf Git-Metadaten. Details zu mTLS, OIDC und Limits stehen unter [Nginx-Templates](./nginx-templates.md).

Neue Zertifikats- und Access-List-Zuordnungen unterliegen den eigenständigen Berechtigungs- und Eigentümerprüfungen der [Host-Hilfslogik](./host.md).

## Revisionen und vollständige Aktivierung

Erstellung, Änderung und Aktivierung von Proxy-Hosts laufen mit dem Schreiben des Host-Zustands, der Nginx-Prüfung und der Revisionsaufzeichnung unter derselben Konfigurationssperre. Zertifikatsausstellung und andere externe Vorprüfungen erfolgen davor. Ein fehlgeschlagener Nginx-Test oder ein von `configureHost` zurückgemeldeter Offline-Zustand führt zum Wiederherstellen der vorherigen Host-Felder, Domains, Referenzen und aktiven Dateien. Ein fehlgeschlagen angelegter Host wird nicht als aktiver Host behalten.

Die vertrauenswürdige Kompensation erhält auf MySQL/MariaDB auch `git_last_sync` und die ursprünglichen
Wartungstermine. Alle fünf DATETIME-Spalten werden mit der vorhandenen Treiberzeitzone wiederhergestellt;
die normale Formatierung für Formulare verändert diese gespeicherten Zustände nicht. Echte MariaDB-Tests
prüfen einen bereits gespeicherten Kandidaten, dessen Nginx-Aktivierung abgelehnt wird, samt unveränderten
Host-Feldern, Domains, Konfigurationsbytes und Dateirechten. Details stehen bei den
[Host-Revisionen](../features/host-revisionen.md).

Die Datenbankkompensation wiederholt vorübergehende MySQL-/MariaDB-Snapshot- und Sperrkonflikte höchstens
dreimal in frischen Transaktionen. Sie wiederholt weder Nginx-Aktivierung noch Dateiwiederherstellung oder
Audit-Ereignisse. Schlägt auch das Zurücksetzen fehl, bleiben ursprünglicher Fehler und Rollback-Fehler privat
erhalten. Eine kurze `[Host rollback]`-Logzeile nennt sichere Fehlerkennungen vor jeder langen SQL-Ausgabe;
der Fehler meldet in diesem Fall keine erfolgreiche Wiederherstellung. Das gilt für Änderung, Löschen,
Aktivieren, Deaktivieren und das Aktivieren einer früheren Revision.

Bei einer Domainänderung reserviert die Claim-Registry sowohl die bisherigen als auch die gewünschten Namen, bis die vollständige Aktivierung angenommen ist. Andere Prozesse können daher während einer abgelehnten Änderung die für das Rollback benötigten alten Domains nicht übernehmen. Erst nach Aktivierung und Revisionsspeicherung werden überholte Claims freigegeben.

Die erste Änderung eines bestehenden gültigen Hosts zeichnet dessen Ausgangszustand auf. Weitere erfolgreiche Änderungen sowie Aktivierung, Deaktivierung und Wiederherstellung erzeugen die [Host-Revisionen](../features/host-revisionen.md). Identische Zustände werden nicht doppelt gespeichert. Wiederherstellungen prüfen gespeicherte Pool- und Cache-Regeln erneut. Metadaten entfernter Ausführungsfunktionen werden auch aus historischen Snapshots nicht wieder aktiviert.

`reconcileRestoredHost` gleicht erst nach angenommener Aktivierung die Hintergrunddienste ab: Änderungen des direkten Upstreams oder Upstream-Pools setzen den Monitor zurück, Git-Deploy-Polling wird aktualisiert und OAuth2-Zuordnungen werden neu bewertet. API-Regressionsfälle in `proxy-host-activation.spec.js` prüfen SQLite und PostgreSQL/PGlite über tatsächliche HTTP-Aufrufe: fehlgeschlagene Änderungen bewahren die vorherigen Filter, Domains, DB-Einstellungen und Listener; fehlgeschlagenes Aktivieren oder Deaktivieren bewahrt den vorherigen Aktivierungszustand.
