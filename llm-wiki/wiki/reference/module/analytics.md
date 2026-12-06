# Analytics

## Zweck

Traffic-Analyse und regelmäßig aktualisierte Statistiken für Proxy-Hosts.

## Kontext

Bietet detaillierte Einblicke in den Datenverkehr mit Statuscode-Verteilung, Weltkarte und Zeitreihen.

## Wichtige Dateien

- `backend/internal/analytics.js` (36 KB) — Ingestion, Tailer, Flush und Retention-Orchestrierung
- `backend/internal/analytics-summary.js` (8,9 KB) — Summary-/Top-List-Detailcache, KPI-Summen und Antwortform
- `backend/internal/analytics-rollup.js` — idempotenter Stunden-Rollup, Start plus Intervall
- `backend/lib/analytics-rollup.js` — Bucket-Grenzen, Rollup-Planung und Retention-Cutoff
- `backend/lib/analytics-query.js` — Aufteilung langer Zeiträume auf Stunden- und Minutenaggregate, SQL-Gruppierung der globalen Serie
- `backend/lib/analytics-response.js` — API-Form und Downsampling auf Minuten-, 5-Minuten-, Stunden- und Tagesbuckets
- `backend/lib/analytics-retention.js` — validierte Retention-Konfiguration und spätes Rollup-Fenster
- `backend/models/analytics_hourly.js` — Modell der Stundenaggregate
- `backend/migrations/20261123000002_add_analytics_hourly_rollup.js` — Schema und `time`-Index
- `backend/lib/proxy-host-domain-events.js` — Benachrichtigung nach persistierten Host-/Domainänderungen
- `backend/models/analytic_count.js` (1 KB) — Zähler-Modell
- `backend/models/analytics_logs.js` (1 KB) — Log-Modell
- `backend/routes/analytics.js` (8 KB) — API-Routen
- `backend/routes/nginx/analytics.js` (3 KB) — Nginx-Analytics-Routen
- `frontend/src/pages/Analytics/` — UI-Seite
- `frontend/src/pages/Analytics/index.tsx` — URL-gesteuerte Auswahl von Host und Zeitraum
- `frontend/src/pages/Analytics/AnalyticsFilters.tsx` — Host- und Zeitraumfilter der Seitenkopfzeile
- `frontend/src/pages/Analytics/useAnalyticsData.ts` — Summary-/Zeitreihenabfrage mit Sichtbarkeits-, Online- und Backoff-Policy
- `frontend/src/pages/Analytics/analytics-series.ts` — defensives Downsampling der Chart-Serie (24h: 5 Minuten, 7d: Stunde)
- `frontend/src/pages/Analytics/useAnalyticsLiveMetrics.ts` — Live-Netzwerk- und Datenbankstatus mit Sichtbarkeits-, Online- und Backoff-Policy
- `frontend/src/pages/Analytics/AnalyticsMap.tsx` — viewport-gesteuerter Lazy-Loader für die Weltkarte
- `frontend/src/pages/Analytics/AnalyticsMapContent.tsx` — ausgelagerte Kartenvisualisierung
- `frontend/src/components/Analytics/` — Analytics-Visualisierungen

## Verhalten

- Sammelt Traffic-Daten pro Host (Requests, Status-Codes)
- Speichert aggregierte Zähler in `analytic_count`. Die Live-Upserts verwenden den nicht-nullbaren, versionierten Konfliktschlüssel aus `aggregation_key`, `aggregation_timestamp` und `aggregation_generation`; nicht zuordenbare Requests erhalten `proxy_host_id = NULL` und den Schlüssel `global`. Dieser Schlüssel bezeichnet nur nicht zugeordnete Requests, nicht eine zusätzliche Kopie aller Host-Zähler.
- Ein separater Rollup-Job (`internal/analytics-rollup.js`) verdichtet abgeschlossene Stunden aus `analytics_logs` in `analytics_hourly`. Er läuft beim Start und alle fünf Minuten, verarbeitet die letzte abgeschlossene Stunde erst nach einer Karenz und schreibt mit Set-Semantik: Für jede Stunde ersetzt er die Zähler, statt sie zu addieren. Ein committetes Wasserzeichen in `analytics_rollup_state` hält den letzten verarbeiteten Bucket fest; Wiederholungen, Neustarts und verspätete Zeilen ergeben deshalb dieselben Summen. Ein kleines spätes Fenster wird nur dann neu berechnet, wenn seit dem letzten Lauf tatsächlich Detailzeilen eingetroffen sind. Rohzeilen mit einer nicht mehr existierenden Host-ID werden dem globalen Bucket zugeordnet, statt die ganze Stunde am Fremdschlüssel scheitern zu lassen.
- Die 1h- und 24h-Abfragen bleiben auf `analytic_count`; 1h liefert Minutenpunkte, 24h wird in 5-Minuten-Buckets (288 Punkte) ausgeliefert. 7d/30d sowie langreichweitige globale KPI-Abfragen lesen `analytics_hourly`; die angeschnittene erste und letzte Stunde sowie der Rand bis zur letzten stabilen Rollup-Stunde kommen weiterhin aus `analytic_count`. Dadurch bleiben die API-Verträge und die Gesamtsummen erhalten, während die Zeilenlast für lange Zeiträume deutlich sinkt.
- Top-Listen und die letzten 20 Requests haben einen eigenen, vom Ingestion-Flush entkoppelten Cache mit 120 s TTL und In-Flight-Coalescing. Die sechs gruppierten Detail-Scans, der Cache, die KPI-Summen und die Antwortform liegen seit QUAL-02 in `internal/analytics-summary.js`; `AnalyticsService` hält die bisherigen Cache-Aliase, sodass Schlüssel, TTL und API-Vertrag unverändert bleiben. Ein Flush alle 10 s leert ihn nicht mehr; KPI-Summen werden weiterhin pro Anfrage aus den Aggregaten gelesen. `detail_window` nennt `cache_ttl_seconds`, `cached_at` und `expires_at`, sodass die maximale Datenalterung im API-Vertrag sichtbar ist.
- `GET /api/analytics/series` gruppiert auch den Minutenpfad in SQL (`loadAnalyticsSeries`) und lehnt Zeiträume über 31 Tage mit HTTP 400 ab. Vorher lud der Pfad alle Host-Minutenzeilen (bei 500 Hosts 720.000 Zeilen für 24 h) und gruppierte sie im Node-Event-Loop.
- Bestehende Analytics-Zeilen bleiben bei der Migration in einer eigenen `legacy:<id>`-Generation erhalten. Dadurch kollidieren sie nicht mit den fortlaufenden Live-Upserts und ihre Zähler werden nicht bei der Schemaumstellung verändert.
- `app.js` bleibt für Analytics nebenwirkungsfrei. Beide Backend-Einstiegspunkte führen zuerst die Datenbankmigrationen aus, initialisieren den Analytics-Tailer erst danach und starten anschließend den Stunden-Rollup, damit Live-Flushing niemals auf ein vor-migriertes `analytic_count`- oder `analytics_hourly`-Schema schreibt. Der Rollup blockiert den Start nicht: Sein erster Lauf läuft im Hintergrund, und bis zum ersten committeten Wasserzeichen fallen Langzeitabfragen auf die Minutenaggregate zurück. Die Initialisierung ist idempotent: ein Startup-Retry erzeugt keine weiteren Tailer oder Intervalle; nach einem tatsächlichen Initialisierungsfehler bleibt ein späterer Retry möglich. Beim Herunterfahren wird der Rollup nach dem Analytics-Flush gestoppt und ein laufender Lauf abgewartet.
- Optionales GoAccess (`GOA=true`) für separate Reports auf `GOA_PORT` (Standard `91`); ohne Aktivierung läuft nur das eingebaute Dashboard
- Mit `GEOIP_AUTO_UPDATE=true` bereitet der gemeinsame Docker-/Native-Boot-Updater Country, City und ASN unter `/data/nginx` vor der Umgebungsvalidierung und allen Diensten vor. Er prüft bei jedem Start die neueste GeoLite.mmdb-Veröffentlichung ohne MaxMind-Zugangsdaten. Das Laden des Nginx-Moduls bleibt separat an `NGINX_LOAD_GEOIP2_MODULE=true` gebunden; Offline- oder eigene MaxMind-Quellen verwenden `GEOIP_AUTO_UPDATE=false`. Fehler- und Cacheverhalten stehen unter [Deployment](../entwicklung/deployment.md).
- Beim Start erkennt GoAccess die GeoLite2-Datenbanken für City, Country und ASN einzeln: Eine nicht leere Datei unter `/data/goaccess/geoip` hat Vorrang; andernfalls verwendet es dieselbe Datei unter `/data/nginx`, die der Boot-Updater oder eine ausdrücklich konfigurierte eigene Quelle bereitstellt. Eine explizite `--geoip-database`-Angabe in `GOACLA` bleibt unverändert. Nginx verwendet weiterhin `/data/nginx`.
- Die [IP-Firewall](./ip-firewall.md#asn-quelle-und-host-regeln) verwendet optional dieselbe Datei `/data/nginx/GeoLite2-ASN.mmdb` für ASN-Regeln und öffentliche Netzwerkinformationen. Die gemeinsamen Startskripte richten dafür die reservierten Nginx-Variablen `$spm_geoip2_asn` und `$spm_geoip2_asn_org` mit `source=$remote_addr` ein. Die bestehende Country-/City-Konfiguration und die GoAccess-Dateiauswahl bleiben erhalten; es gibt weder einen separaten Firewall-Geodatenabruf noch eine neue ASN-Analytics-Tabelle oder -Ansicht.
- Der Platzhalter der Hostauswahl verwendet die zentrale Locale-Schicht und ist in allen 13 unterstützten Sprachen übersetzt.
- Die gemeinsame Hostauswahl lädt über `GET /api/nginx/proxy-hosts/options` ausschließlich autorisierte,
  nicht gelöschte Host-IDs und Domains. Der unabhängige Leseweg verwendet `proxy_hosts:list`, wahrt die
  Besitzersichtbarkeit und lädt keine Proxy-Metadaten oder Zugangsdaten. `useHostOptions` teilt die Anfrage
  zwischen Verbrauchern und bricht sie ab, sobald der letzte Verbraucher geschlossen wird.
- Die Spaltenüberschriften der Tabelle „Letzte Anfragen“ werden ebenfalls über die zentrale Locale-Schicht in allen 13 unterstützten Sprachen ausgegeben.
- Die aktuelle Host- und Zeitraum-Auswahl steht als `host` und `range` in der Analytics-URL. Aufgerufene Links stellen damit
  denselben Untersuchungszeitraum wieder her; Änderungen der vorhandenen Filter ersetzen den URL-Eintrag, statt bei jeder
  Auswahl einen neuen Browserverlaufseintrag zu erzeugen. Nur die vier unterstützten Zeiträume (`1h`, `24h`, `7d`, `30d`)
  und in der Hostliste sichtbare Hosts werden übernommen. Fehlende oder ungültige Werte werden auf den ersten sichtbaren Host
  und 24 Stunden vereinheitlicht; die vorhandenen serverseitigen Zugriffsprüfungen der Analytics-Endpunkte bleiben maßgeblich.
- Jede neuere Analytics-Aktualisierung verdrängt noch laufende Abfragen, sodass Wechsel von Host, Zeitraum oder Sichtbarkeit keine aktuellen Kennzahlen oder Zeitreihen mit langsamen Altantworten überschreiben können.
- Die Seitenkopfzeile bietet für den aktuell ausgewählten Host und Zeitraum einen lokalisierten Download der bereits geladenen Zeitreihe als CSV. Der Browser erzeugt die Datei ohne zusätzlichen API-Aufruf; sie enthält Zeitstempel, Requests, übertragene Bytes und die 2xx- bis 5xx-Zähler. CSV-Zellen werden auch nach führenden Leerzeichen gegen formelartige Anfangszeichen geschützt, damit selbst fehlerhafte oder manipulierte Zeitstempel beim Öffnen in Tabellenprogrammen nicht als Formel ausgewertet werden. Die Funktion verwendet ausschließlich die bereits serverseitig zugriffsgeprüften Daten der aktuellen Auswahl.
- Das Dashboard zeigt für Benutzer mit `analytics:view` oder `analytics:manage` eine auswählbare Rangliste der fünf Proxy-Hosts mit den meisten Requests, übertragenen Bytes, 4xx- beziehungsweise 5xx-Antworten oder der höchsten durchschnittlichen Antwortzeit der letzten 24 Stunden. Es lädt zunächst ausschließlich die Requests-Rangliste und fragt die weiteren vier Sortierungen erst nach einer Tab-Auswahl ab. Die Bandbreitenrangliste formatiert die übertragenen Bytes lokalisiert mit passenden Einheiten; die Latenzrangliste zeigt die aus den Detail-Logs aggregierte Antwortzeit in Millisekunden. Die serverseitige Richtlinie `analytics:list` akzeptiert dieselben View-/Manage-Berechtigungen; `GET /api/analytics/top-hosts` berücksichtigt ausschließlich nicht gelöschte, hostgebundene Daten und liefert bei jeder Sortierung Request-, Byte-, 4xx- sowie 5xx-Zähler. Standardmäßig ordnet der Endpunkt nach Requests; `sort=bytes`, `sort=client_errors`, `sort=server_errors` und `sort=response_time` wählen ausschließlich die fest definierte Bandbreiten-, 4xx-, 5xx- beziehungsweise Durchschnittslatenz-Ordnung. Für die Latenzrangliste werden nur positive `duration`-Werte der Detail-Logs einbezogen und die vorhandenen Zähler der ausgewählten Hosts weitergegeben. Die 4xx-Rangliste macht fehlgeschlagene oder zurückgewiesene Client-Anfragen unmittelbar sichtbar; jeder Host verlinkt direkt auf seine vorhandene 24-Stunden-Analytics-Ansicht.
- `useAnalyticsData` kapselt diese Summary-/Zeitreihenabfrage einschließlich der Zeitformatierung für Charts. `useAnalyticsLiveMetrics` kapselt die unabhängigen Live-Abfragen für Netzwerkdurchsatz und Datenbankkennzahlen; die Seite behält nur Auswahl und Layout.
- Bei ausgeblendeter Browser-Registerkarte oder Offline-Status pausiert die Seite ihre Analytics- und Live-Statusabfragen. Laufende Abfragen werden dabei für veraltet erklärt, damit sie den unmittelbaren Refresh beim erneuten Sichtbarwerden oder nach einer Wiederverbindung nicht blockieren oder überschreiben können.
- Auch verspätete Fehler einer veralteten Summary-/Zeitreihenabfrage werden vollständig verworfen: Sie verändern weder den Backoff noch den Zeitgeber des aktuellen Refreshs. Damit bleibt nach erfolgreicher Reaktivierung der 30-Sekunden-Takt erhalten; während eines noch laufenden Refreshs entsteht kein konkurrierender Poll.
- Die manuelle Analytics-Abfrage nutzt dafür dieselbe zentrale Sichtbarkeits- und Online-Prüfung wie die TanStack-Query-Polling-Hooks. Dadurch bleibt die Berechtigung zum nächsten Poll in allen Pfaden konsistent. Nach einem Fehler plant die Summary-/Zeitreihenabfrage ihren nächsten Lauf mit exponentiellem Backoff über `getPollingInterval`; ein erfolgreicher Lauf setzt das Grundintervall zurück.
- Datenbank-Statistiken werden über `getDbStats` und damit den zentralen API-Client geladen. Sie folgen dadurch der gemeinsamen Cookie-/CSRF-Übergabe und der einheitlichen 401-Behandlung.
- Der Live-Netzwerkstatus wird über `getAnalyticsStatus` im zentralen API-Client geladen und läuft im Fünf-Sekunden-Takt. Datenbankstatistiken werden ebenfalls eigenständig geplant: Sie werden beim ersten zulässigen Abruf sowie nach Sichtbarwerden oder Wiederverbindung sofort geladen und anschließend nur alle 30 Sekunden aktualisiert. Beide Abfragen erhalten damit die gemeinsame Cookie-/CSRF-Übergabe sowie die einheitliche 401-Behandlung.
- Netzwerkstatus und Datenbankstatistiken haben getrennte In-Flight-Sperren, Zeitgeber und exponentielle Backoffs. Ein langsamer Datenbankabruf verzögert daher weder den Netzwerkdurchsatz noch dessen nächsten Fünf-Sekunden-Takt. Beim Ausblenden oder Offline-Gehen werden beide Zeitgeber entfernt und laufende Antworten als veraltet markiert; nach Reaktivierung starten beide Kennzahlen wieder unmittelbar.
- Die Weltkarte bleibt beim Aufruf der Analytics-Route zunächst als lokalisierter Ladezustand sichtbar und lädt ihre
  Visualisierungsabhängigkeiten erst, wenn ihr Bereich bis auf 200 Pixel an den Viewport heranreicht. Damit bleibt die
  Kartenfunktion beim Scrollen verfügbar, ohne den anfänglichen Analytics-Chunk zu belasten. `AnalyticsMapContent.tsx`
  erzeugt die SVG-Pfade direkt mit `d3-geo` und `topojson-client` aus der lokal gebündelten
  `world-atlas/countries-110m.json`; es gibt weder einen React-18-gebundenen Kartenwrapper noch einen externen
  Geometrie-Download zur Laufzeit. Scrollrad und Doppelklick zoomen um den Pointer, Ziehen verschiebt die Karte; der
  Zoom bleibt zwischen 1 und 8. Schlägt ihre Visualisierung fehl, begrenzt eine lokale `RouteErrorBoundary` den Fehler
  auf den reservierten Kartenbereich; die übrige Analytics-Seite bleibt bedienbar.
- Die Recharts-Zeit- und Statuscode-Charts folgen demselben viewport-gesteuerten Muster: `AnalyticsCharts.tsx` hält
  zunächst einen Ladezustand vor und lädt `AnalyticsChartContent.tsx` erst kurz vor dem Sichtbarwerden. Dadurch bleibt
  die Chart-Funktion beim Scrollen vollständig erhalten, ohne den anfänglichen Analytics-Chunk mit Recharts zu belasten.
  Schlägt der Lazy-Import fehl, begrenzt eine lokale `RouteErrorBoundary` den Fehler auf den Chart-Bereich und bietet
  einen lokalisierten Seiten-Reload als Wiederherstellungsaktion an.
- `AnalyticsTopCountries.tsx` kapselt die zuvor in `index.tsx` eingebettete Länderliste. Die Liste behält ihre auf zehn
  Einträge begrenzte Reihenfolge, die relative Balkenbreite und den lokalisierten Leerzustand bei; der Seitencontainer
  behält Auswahl, Datenabruf und Formularzustand.

Hostbezogene Abfragen prüfen zuerst die aktuelle serverseitige `analytics:list`-Berechtigung. Ohne globale Analytics-Berechtigung muss `proxy_hosts:get` erfolgreich sein und der Host dem aktuellen Benutzer gehören, sofern dieser kein aktuell berechtigter Administrator ist. Eine alte Admin-Rolle aus dem JWT ersetzt keine aktuelle Berechtigungsprüfung. Unerwartete Datenbank- oder Berechtigungsfehler lösen keinen schwächeren Fallback aus.

## Abhängigkeiten

- `recharts` — Chart-Bibliothek im Frontend
- `d3-geo` — Equal-Earth-Projektion, Länderpfade und Zentroiden der Weltkarte
- `topojson-client` — Umwandlung der gebündelten Länder-Topologie in GeoJSON-Features
- `world-atlas` — lokal mitgelieferte 110m-Länder-Topologie für die Weltkarte
- GoAccess (optional, externe Binary)

## Offene Fragen

Siehe zentrale Sammelseite [Offene Fragen](../offene-fragen.md).

## Robuste Erfassung und Speicherung

Die Domainzuordnung lädt `host_domains` und normalisiert Groß-/Kleinschreibung sowie den Port im HTTP-Host-Fallback. Ungültige JSON-Werte und ungültige Zeitstempel verändern keine Zähler. Detailzeilen erhalten `created_at` als Unix-Millisekunden. Der Tailer liest `/data/nginx/json_access.log`; der zehnsekündliche Flush lässt kurzzeitige Verzögerungen zwischen Request und Dashboard zu. Detailzeilen enthalten personenbezogene IP-Adressen und Pfade und sind entsprechend zu schützen.

Nach persistiertem Erstellen, Ändern oder Löschen eines Proxy-Hosts melden die Host-Verwaltung und Docker-Discovery ihre Änderung über `notifyProxyHostDomainsChanged()`. GitOps benachrichtigt einmal nach dem gesamten Proxy-Host-Import einschließlich seiner Löschungen; der `finally`-Pfad berücksichtigt auch erfolgreiche Teiländerungen bei einem fehlgeschlagenen Import. Dadurch entsteht nicht für jede importierte Zeile ein vollständiger Domainabruf. Der laufende Analytics-Dienst lädt daraufhin die aktuelle Domainzuordnung, statt allein auf den periodischen Abruf zu warten. Gleichzeitige Benachrichtigungen teilen sich eine laufende Abfrage. Eine Revision verhindert, dass eine während des Lesens überholte Zuordnung veröffentlicht wird; auch eine Änderung zwischen Veröffentlichung und Abschluss der gemeinsamen Promise erzwingt einen weiteren Abruf.

Der zehnminütige Refresh bleibt als ergänzende Aktualisierung erhalten und beginnt erst nach erfolgreichem Start des Tailers. Bei einem Abfragefehler bleibt die letzte Zuordnung erhalten; die nächste Benachrichtigung oder der periodische Refresh versucht es erneut. Die Benachrichtigung wartet auf die Aktualisierung, macht deren Fehler aber nicht zum Fehler einer bereits persistierten Hoständerung. Bereits erfasste Requests werden nicht rückwirkend einem neuen Host zugeordnet. Beim Stoppen entfernt der Dienst Domain-, Flush- und Retention-Intervalle sowie seine Event-Subscription. Eine Dienstgeneration verhindert, dass verspätete Domainantworten nach dem Stoppen oder Neustart den aktuellen Cache überschreiben oder während einer abgebrochenen Initialisierung Tailer und Timer neu anlegen. `analytics-domain-lifecycle.spec.js` prüft diese Übergänge und die gemeinsame Abfrage.

Alle Chunks eines Detail- oder Aggregationsbatches werden jeweils in einer Transaktion geschrieben. Bei einem Fehler in einem späteren Chunk bleiben frühere Chunks ungeschrieben; der Wiederholungsversuch zählt sie deshalb nicht doppelt. Die Tail-Ingestion nimmt höchstens 2.000 noch unverarbeitete Zeilen an und drainiert sie in festen 250er-Batches pro Event-Loop-Runde. Überlauf wird gezählt und begrenzt protokolliert, statt ungebunden `setImmediate`-Callbacks anzusammeln. Während langsamer Datenbankzugriffe bleiben die Folgepuffer auf 1.000 Detailzeilen und 500 Aggregationsschlüssel begrenzt. Detailzeilen werden standardmäßig nach 24 Stunden, Minuten- und Stundenaggregate nach 35 Tagen entfernt; `ANALYTICS_DETAILED_RETENTION_HOURS` sowie `ANALYTICS_AGGREGATION_RETENTION_DAYS` erlauben eine explizite Betriebsanpassung. Die Retention löscht Detailzeilen nur innerhalb des vom Stunden-Rollup nachweislich committeten Abdeckungsintervalls; ohne Rollup-Abdeckung bleiben sie trotz abgelaufener Frist erhalten. Die Löschung erfolgt in 1.000er-Batches über `id`, und der neue `analytics_logs_time_index` trägt sowohl Retention als auch Rollup-Scans. Die API akzeptiert nur `1h`, `24h`, `7d` und `30d`; sie liefert Minutenpunkte für 1 h, 5-Minuten-Punkte für 24 h, Stundenpunkte für sieben Tage und Tagespunkte für 30 Tage. Dadurch bleiben Antwortgrößen begrenzt und Langzeit-Charts klar lesbar. Das Frontend gruppiert dieselben Buckets defensiv erneut, damit auch eine ältere oder gecachte Antwort mit Rohminuten den Chart nicht auf 1.440 Punkte anwachsen lässt.

## Verwandte Seiten

- [Modulübersicht](./README.md)
- [Proxy-Host](./proxy-host.md)
- [GitOps](./gitops.md)
- [Umgebungsvariablen](../konfiguration/umgebungsvariablen.md)
