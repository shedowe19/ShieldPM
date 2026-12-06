# Tests

## Zweck

Dokumentation des Test-Setups und der Test-Strategien.

## Test-Framework

**Vitest** wird sowohl im Backend als auch im Frontend verwendet.

## Tests ausführen

```bash
# Backend
(cd backend && yarn test --run)

# Frontend
(cd frontend && yarn test --run)
```

## Frontend-Tests

- Testing Library: `@testing-library/react` + `@testing-library/dom`
- DOM-Environment: `happy-dom`
- Setup-Datei: `frontend/vitest-setup.js`

### Vorhandene Tests

- `frontend/src/components/SiteFooter.test.tsx` — SiteFooter-Komponente
- `frontend/src/locale/Utils.test.tsx` — Locale-Utilities
- `frontend/src/components/Analytics/AnalyticsChart.test.ts` — normalisiert Tooltip-Labels ausschließlich als numerische Unix-Sekunden und verwirft andere React-Labelwerte, damit Dependency-Updates mit strengeren Chart-Typen den Produktionsbuild nicht brechen.
- `frontend/src/modals/DeleteConfirmModal.test.tsx` — wartet auf alle Cache-Invalidierungen, behandelt Lösch- und
  Aktualisierungsfehler getrennt und verhindert eine erneute Löschung nach bereits erfolgreicher Bestätigung.
- `frontend/src/pages/Profile/Security.test.tsx` — prüft neben den 2FA-Lebensdauergrenzen auch verzögerte und
  fehlgeschlagene Status-Invalidierungen sowie den Erhalt bereits ausgegebener Wiederherstellungscodes.

### Mocking-Hygiene

- Modul-Mocks in Frontend-Tests stehen auf Top-Level; verschachtelte `vi.mock()`-Aufrufe werden von Vitest zwar
  hochgezogen, erzeugen aber Warnungen und werden künftig Fehler.
- Tests mit unterschiedlichen Mock-Daten verwenden ein mit `vi.hoisted()` angelegtes veränderbares Mock-Objekt und
  setzen dessen Ausgangszustand in `beforeEach`. Das vermeidet `vi.doMock()`, `vi.resetModules()` und dynamische
  Re-Imports innerhalb einzelner Tests.
- Regressionstests für entfernte statische Abhängigkeiten lesen bei großen Seiten die Quelldatei statt sie parallel
  dynamisch zu importieren. Der Produktions-Build prüft die Typen und Modulauflösung; der gezielte Quelltest verhindert
  zugleich, dass der entfernte Import wieder eingeführt wird, ohne an Vitests Fünf-Sekunden-Import-Timeout zu geraten.
- Die Unit-Grenzen in `routes/proxy-host-monitor.spec.js`, `internal/proxy-host-pagination.spec.js` und `internal/third-proxy-references.spec.js` mocken außerhalb ihres Prüfgegenstands liegende Revisions-, Traffic- beziehungsweise Domain-Claim-Services ausdrücklich. Ein Datenbank-Mock wirft bei versehentlicher Runtime-Initialisierung. Dadurch verlangen diese Fixtures weder persistente JWT-Schlüssel noch ein beschreibbares `/data`. Die unveränderten Assertions bestehen auch mit schreibgeschütztem `DATA_PATH` unter `/proc` und mit einem nicht vorhandenen Datenverzeichnis; dabei wird kein Runtime-Verzeichnis angelegt.

### Browsernahe E2E-Smokes

- Playwright-Konfiguration: `frontend/playwright.config.ts`; der Testserver läuft ausschließlich auf `127.0.0.1:4173`,
  wird nie wiederverwendet, baut das Frontend vor jedem Lauf und startet danach `vite preview`; Service Worker sind gesperrt
  und `en-US` wird für stabile Assertions erzwungen.
- Einmalig vor dem ersten Lauf den verwalteten Chromium-Browser installieren: `yarn exec playwright install chromium`.
- Ausführen: `CI=1 yarn test:e2e:ci` im Verzeichnis `frontend/`. Die Konfiguration startet die lokale Produktionsvorschau
  selbst; sie verwendet keine Produktions-Backends oder externe Ziele.
- `frontend/e2e/app-smoke.spec.ts` erlaubt nur HTTP-Requests an den lokalen Testserver, fängt jeden `/api/`-Request ab und
  bricht bei nicht explizit hinterlegten Endpunkten ab; WebSocket-Verbindungen werden unmittelbar geschlossen. Die
  zustandsbehafteten Fixture-Daten sind synthetisch (`*.e2e.test`) und sichern Anmeldung mit Fokus, den Not-Found-Fallback,
  Skip-Link und Hauptinhalt-Fokus, den Top-Proxy-Host-Link zum 24-Stunden-Analytics-Zeitraum, den Dashboard-Notiz-
  Speichervertrag sowie einen Axe-Dokumentlauf mit aktivem Farbkontrast ab.
- `frontend/e2e/a11y-gate.spec.ts` ist der WCAG-2.2-AA-Release-Gate. Er scannt `document` (inklusive Portale, Dialoge,
  Toasts, Sidebar und Header) mit `color-contrast` auf Login, Setup, Dashboard und im Proxy-Host-Dialog samt aller Tabs,
  prüft Light/Dark/Mobile, verknüpfte Formfehler und reduzierte Bewegung und blockiert `serious`/`critical`. Der Gate läuft
  ohne Retries; lokal `yarn test:e2e:a11y`.
- Die bei einem Playwright-Lauf erzeugten Artefakte unter `frontend/test-results/` sind lokal und werden nicht versioniert;
  damit bleibt der Worktree auch nach einem fehlgeschlagenen Browser-Smoke frei von Testausgaben.

## Backend-Tests

### Produktionsregressionen vom 17. Oktober

- `internal/proxy-host-monitor-retry.spec.js` prüft den vollständigen Transaktions-Rollback, begrenzte Wiederholungen,
  neue Versionen/Zieladressen, Stop, Stummschaltung und genau einmal ausgeführte Probe und Benachrichtigung.
- `internal/mariadb-monitor-concurrency.spec.js` erzeugt `ER_CHECKREAD` mit zwei echten Verbindungen,
  `REPEATABLE READ` und aktivierter Snapshot-Isolation. Der Fehler stammt vom Server, nicht aus einem Mock.
- `internal/docker-reconnect.spec.js` prüft den optionalen fehlenden Standardsocket, begrenzte Logs,
  Wiederverbindung nach späterer Bereitstellung und verspätete Fehler nach Stop.
- `internal/certificate-datetime.spec.js` und `internal/mariadb-certificate-datetime.spec.js` prüfen strikte
  DATETIME-Spalten einschließlich Offset-/Sommerzeit-Roundtrips bei unveränderter mysql2-Verbindungszeitzone.
- `internal/mariadb-proxy-host-update.spec.js` führt den echten manuellen Host-Service aus. Geladene
  Zertifikats-/Access-List-Relationen und serververwaltete Zeitstempel dürfen nicht in dessen Schreibgraph gelangen;
  der vollständige verschlüsselte Snapshot bleibt für Versionen und Rollback erhalten.
- `internal/mariadb-host-revision-full-schema.spec.js` führt sämtliche produktiven Migrationen aus und prüft
  den Snapshot-Roundtrip aller 68 Host-Spalten mit normalen und Onion-Domains. Zwei echte Verbindungen erzeugen
  einen `ER_CHECKREAD` unmittelbar vor dem Host-Patch. Ein einmaliger Konflikt muss vollständig wiederhergestellt
  werden, wiederkehrende Konflikte müssen nach drei Versuchen abbrechen, und ein echter permanenter Fehler 1054
  darf nicht wiederholt werden. Claims, Domains, Konfigurationsbytes und Dateirechte werden mitgeprüft.
- `lib/host-rollback.spec.js`, `internal/host-update-regressions.spec.js` und `internal/host-revisions.spec.js`
  prüfen die unveränderte ursprüngliche Fehlerinstanz nach erfolgreichem Rollback sowie beide privaten Ursachen
  bei gescheiterter Kompensation oder Reload. Begrenzte Diagnosen dürfen weder lange SQL-Abfragen noch Geheimnisse
  enthalten; selbst ein Fehler der Logausgabe darf die Ursachen nicht verdrängen.
- `integration/startup-nginx-recovery-runtime.spec.js` startet echtes Nginx mit leerem Hostbestand und einer
  ungültigen Konfiguration. Gültige manuelle und Docker-Hosts müssen anschließend HTTP 200 liefern; der fehlerhafte
  Host bleibt ausgeschlossen, und ein später reparierter Host wird erneut erzeugt.

Die internen `mariadb-*.spec.js` laufen gemeinsam mit den Migrationsfällen im vorhandenen MariaDB-11.8.3-CI-Service
bei `SHIELDPM_TEST_MARIADB=1`. Ohne ausdrücklich bereitgestellten Testserver werden diese Serverfälle übersprungen;
die übrigen Regressionen benötigen keine produktive Datenbank.

- Pfad: `backend/test/`
- Enthalten Unit-Tests für `backend/lib/` (z.B. helpers, user-id-from-me) und `backend/internal/` (z.B. 2fa-service, ai, auth-session-service, certificate, ddns, tokens-2fa).
- Führen Tests über Vitest aus.
- Analytics-Response-Fixtures setzen ihre Zeitzone ausdrücklich auf UTC und stellen die Umgebung danach wieder her;
  Workflow-Vergleichstests verwenden vollständige temporäre Git-Repositories mit lokalem Bare-Origin, einschließlich
  divergierter Zweige und eines gleichnamigen Tags beim Branch-Fetch.
- `backend/test/internal/ai-error-contracts.spec.js` prüft öffentliche Konfigurationsfehler, private Providerdiagnosen,
  erhaltene Fehlerursachen und die Autorisierungsgrenze vor einem Provider-Aufruf. Die AI-Tool-Regressionen prüfen
  zusätzlich, dass interne und unbekannte Fehler nur als `Internal Error` an das Modell gelangen.
- Die DDNS-, Docker-, Tor-, WireGuard- und Upload-Relay-Suites prüfen ihre strukturierten Fehlerverträge. DDNS darf
  keine beliebigen Providerantworten oder Zugangsdaten aus Transportfehlern in `last_error` übernehmen; WireGuard
  darf keine Schlüssel oder Unterprozessdiagnosen öffentlich ausgeben.
- `backend/test/routes/wireguard-error-contracts.spec.js` prüft anhand der erfassten Route-Handler, dass die fünf
  Status-, Einstellungs-, Konfigurations- und QR-Code-Fehlerpfade öffentliche, private und unbekannte Fehler
  unverändert an die zentrale Fehlerbehandlung weiterreichen. Die HTTP-Formatierung durch die echte Middleware
  ist nicht Teil dieses isolierten Router-Tests.
- Quelltextbasierte Regressionstests verwenden `backend/test/helpers/source-path.js`. Der Helper leitet das Backend-Verzeichnis über `import.meta.url` und `fileURLToPath()` ab, damit Tests in beliebigen Worktrees ohne fest verdrahtete lokale Pfade laufen.
- Tests, die ausschließlich GitOps-Patch-Payloads prüfen, stubben `internalGitOps.initRepo()` gezielt. Dadurch bleibt die Patch-Logik real getestet, ohne dass die CI-Schreibrechte für den Produktionspfad `/data/gitops` benötigt werden.
- `backend/test/ci/js-yaml-esm-compatibility.spec.js` sichert, dass die Anubis- und GitOps-Module unter Node 26 ausschließlich die benannten ESM-Exporte von `js-yaml` verwenden; `dump()` und `load()` werden dabei gegen den tatsächlich exportierten Namespace geprüft. Eine echte YAML-Datei wird zusätzlich über `@apidevtools/swagger-parser` eingelesen, um dessen transitive Parser-Kette zu prüfen. Der frühere scoped Pin auf `js-yaml` 4.3.2 entfällt, weil `@apidevtools/json-schema-ref-parser` 16 bereits `js-yaml` mit `^5.4.2` verlangt. `npm-package-constraints.spec.js` verhindert die Wiedereinführung dieses inkompatiblen Pins; die Sicherheitsuntergrenzen der tatsächlich aufgelösten Pakete prüft weiterhin `dependabot-security-resolutions.spec.js`.
- `backend/test/ci/npm-package-constraints.spec.js` prüft die vollständige Liste der gezielten Sicherheitsauflösungen in beiden Manifesten. Neue Pins müssen zusammen mit dieser Erwartung aktualisiert werden; `dependabot-security-resolutions.spec.js` prüft unabhängig die Lockfile-Untergrenzen. Die in PR #150 ergänzten Auflösungen für `proxy-addr` und `source-map-js` bleiben auf ihre jeweiligen Consumer-Pfade begrenzt. Der frühere `seroval`-Override ist entfallen, da Solid Seroval und dessen Plugins inzwischen regulär in Version 1.6.8 anfordert.
- `backend/test/lib/ftp-pac-security.spec.js` verwendet echte lokale FTP-Kontroll-/Datenverbindungen aus `backend/test/helpers/local-ftp.js`. Die Suite prüft den Wrapper `backend/lib/proxy-agent.js` bis zur geladenen FTP-PAC-Datei, dekodierte Zugangsdaten und Pfade, den `MDTM`-Verzeichnis-Fallback, Cache-/Missing-File-Verhalten sowie den eigenen Stream-Lebenszyklus. Vorläufige und abschließende Transferablehnungen, vorzeitig zerstörte Streams und fremde passive Datenhosts müssen kontrolliert scheitern und ihre Verbindungen schließen. Begrenzte Node-Unterprozesse mit `--unhandled-rejections=strict` prüfen zusätzlich manipulierte Unix-/MLSD-Listings und PASV-Antworten; HTTP- und Data-PAC bleiben in realen lokalen Aufrufen geprüft. Der direkte FTP-Handler verwendet `basic-ftp` 6.2.3; die Manifest- und Lockfile-Tests sichern die Sicherheitsuntergrenze und die auf `get-uri` begrenzte Resolution 6.2.2 ab. Kontext: [FTP-Korrektur](../architektur/externe-abhaengigkeiten.md#ftp-korrektur-in-pr-150).
- `backend/test/ci/node-26-package-default-imports.spec.js` inventarisiert alle statischen Default-Binding-Formen in produktiven Backend-Imports externer Pakete. Für jeden tatsächlichen Consumer löst ein Node-26-ESM-Subprozess den Paketpfad mit dessen Modul-URL als Parent auf und prüft den resultierenden Export-Namespace; Node-Built-ins und relative Module sind bewusst ausgenommen. Der dafür verwendete Parser `es-module-lexer` ist explizit als Backend-Dev-Dependency deklariert, damit der Test nicht implizit von Vitests transitive Abhängigkeit abhängt. Ein Paket ohne passenden `default`-Export blockiert die CI vor dem Containerstart.
- `backend/test/ci/archiver-esm-compatibility.spec.js` sichert für `archiver` 8 die benannte `ZipArchive`-API in der Zertifikats-Downloadlogik und erzeugt dafür einen echten temporären ZIP-Export.
- CI-Regressionstests unter `backend/test/ci/` prüfen Runtime-, Installations-, Workflow- und Paketverträge einschließlich Node 26, eingefrorener Yarn-Installationen, Update-Recovery, Notice-Generierung und Versionsdokumentation. Der Dependency-Updater aktualisiert Manifeste und Lockfiles, synchronisiert die installierten Tool-Versionen in der Dokumentation und führt anschließend die vollständige Test-/Build-Verifikation aus. Gezielte transitive Sicherheitsauflösungen bleiben im Lockfile erhalten. <!-- verified-vite-baseline:start -->Vite und Vitest verwenden gemeinsam Vite 8.3.8/Rolldown 1.2.19.<!-- verified-vite-baseline:end --> Ergebnisse der aktuellen Sicherheitsprüfung stehen unter [Externe Abhängigkeiten](../architektur/externe-abhaengigkeiten.md).
- `backend/test/migrations/full-schema.spec.js` baut die komplette Migrationskette in einer Transaktion auf SQLite und PostgreSQL auf. `@electric-sql/pglite` ist hierfür eine explizite Dev-Dependency: Der Adapter verwendet Knexs PostgreSQL-Dialekt und die tatsächliche eingebettete PostgreSQL-Engine. SQL-Abfragen, Bindings, Fehler und Transaktionsabbrüche werden wirklich ausgeführt; externe Nginx-Prozessaktionen sind gemockt. Netzwerkprotokoll, Serverbetrieb und Mehrverbindungsrennen werden damit nicht geprüft.
- `backend/test/migrations/data-preservation.spec.js` prüft geänderte Domain- und mTLS-Werte bei Rollback sowie vollständig abgewartete Schemaänderungen in beiden Engines. `backend/test/lib/password-reset.spec.js` und `test/internal/audit-log-sqlite-dates.spec.js` testen atomaren Notfall-Reset und UTC-Grenzen gegen echte SQLite-Dateien beziehungsweise Tabellen.
- Die MariaDB-Fälle in `backend/test/migrations/mariadb-full-schema.spec.js` und `mariadb-interrupted-zstd-runner.spec.js` laufen mit `SHIELDPM_TEST_MARIADB=1`. Der CI-Job stellt dafür einen echten MariaDB-11.8.3-Service bereit und führt alle `mariadb-*.spec.js` aus. Der Full-Schema-Test erzeugt eine isolierte leere Datenbank, wendet **jede** Datei aus `backend/migrations/` über den produktiven `runMigrations()`-Runner an, vergleicht die vollständig registrierte Migrationsliste mit dem Verzeichnisinhalt, prüft zentrale Tabellen/Spalten und startet denselben Runner erneut ohne neue Migrationen. Damit historische Regenerierungs-Migrationen keinen CI-Runtime-DB-/Schlüsselpfad berühren, führt der Test eine temporäre Kopie derselben Migrationsdateien mit ausschließlich gestubbten Logger- und Nginx-Außeneffekten aus; Abhängigkeiten und der produktive Knex-Runner bleiben real. Dazu gehört der unveränderte Hash-Helfer `lib/host-domain-claim-key.js`. Ein zusätzlicher, immer ausgeführter SQLite-Fall lässt denselben isolierten Migrationsbaum durch den produktiven Runner laufen und prüft dessen vollständige Historie. Fehlende relative ESM-Abhängigkeiten scheitern damit bereits lokal ohne MariaDB-Service. Der Recovery-Test bildet zusätzlich eine bereits vorhandene Zstd-Spalte ohne Migrationseintrag nach und prüft deren nachträgliche Knex-Registrierung.
- `backend/test/internal/analytics-ingestion-performance.spec.js` verarbeitet 1.000 synthetische Access-Log-Zeilen gegen den echten Parser und prüft die vollständig gefüllten Puffer sowie eine großzügige Laufzeitgrenze. Zusammen mit dem Frontend-Budget ist dies ein reproduzierbarer Frühindikator, kein Ersatz für Lasttests mit Produktionsverkehr.
- `backend/test/ci/frontend-bundle-budget.spec.js` prüft Erfolgs- und Fehlerpfad des Bundle-Skripts mit temporären Assets. Das Workflow-Contract-Testset stellt außerdem sicher, dass das Build-Gate und der MariaDB-Service nicht versehentlich aus der CI entfernt werden.

- `frontend/src/pages/Analytics/AnalyticsMapContent.test.tsx` rendert die lokal aus `world-atlas` gebündelte Länder-Topologie mit einem echten DE-Marker und prüft die SVG-Viewport-Transformationen für pointerzentriertes Scroll-Zoom sowie Ziehen. Damit bleibt die Analytics-Karte unabhängig von `react-simple-maps` und einem Laufzeit-CDN-Abruf.
- `test/internal/proxy-host-pagination.spec.js` sichert für 1.000 synthetische Hosts die Seitengröße, Zählmetadaten sowie die Owner- und Such-Einschränkung vor dem Paging. `proxy-hosts-route-pagination.spec.js` deckt den optionalen API-Vertrag und die Legacy-Arrayantwort ab; `ProxyHosts/TableWrapper.test.tsx` sichert die 100er-Seite, Seitennavigation und die Rückkehr von einer nach Löschen leeren Seite.

## Regressionen der Optimierungsprüfung vom 13. Oktober

- `backend/test/routes/service-credentials.spec.js` prüft tatsächliche HTTP-/JWT-/Capability-/SQLite-Pfade: redaktierte Listen, Einzelobjekte und Schreibantworten, Owner-Sichtbarkeit, verbotene Writes sowie Erhaltung aktueller Secrets bei konkurrierender Rotation.
- `nginx-bulk-validation.spec.js`, `maintenance-schedule.spec.js` und `migrations/maintenance-pending.spec.js` prüfen vollständigen Batchabschluss, Rollbackdateien und dauerhafte Wartungsaufträge einschließlich PostgreSQL, finalem Reloadfehler und gleichzeitiger neuer Planung.
- `proxy-host-monitor.spec.js` verwendet tatsächliche lokale HTTP-Upstreams für 100/120 fällige Hosts, frei werdende Workerplätze und Stopverhalten; die Grenze von fünf gleichzeitigen Probes bleibt geprüft.
- `analytics-domain-lifecycle.spec.js` prüft Domainwechsel, zusammengeführte Abfragen, das Promise-Abschlussrennen, Neustart und Timer-/Subscriptionabbau. Graphtransaktions- und GitOps-Batchtests sichern Benachrichtigungen nach Commit sowie einen Refresh für den vollständigen Import einschließlich Teilfehlern.
- Gemountete Firewall-, Cloudflare-, DDNS-/Access-List-, Tunnel-Race- und Proxy-Host-Suchtests prüfen frische Öffnungssnapshots, Secret-Erhaltung, verspätete Mutationsantworten, Suchverzögerung und tatsächlichen Fetch-Abbruch.
- `scripts/tests/test_native_maintenance.py` führt native Sperr-/Kopier-/Rollback- und Archivprüfungen in isolierten temporären Pfaden aus. `docker-latest-workflow.spec.js` prüft Smoke-Gates und führt die Push-/Digest-Promotion-Skripte mit kontrolliertem Docker aus. Die tatsächlichen Containersmokes laufen auf beiden nativen CI-Architekturen.

## Testqualität und Dependency-Kompatibilität vom 13. Oktober

Der fehlgeschlagene Dependency-Updatejob `38463175903` aktualisierte Refractor auf Version 5. Dessen öffentliche Exportmap unterstützt `refractor/core` und `refractor/<sprache>`; die bisherigen tiefen `lang/*.js`-/`lib/core.js`-Imports führten zu sechs Typfehlern und einer nicht geladenen Editor-Testsuite. Der konfigurierte Editor verwendet nun Refractor 5 mit ausgewählten öffentlichen Imports und den dazu passenden `rehype-prism-plus`-Adapter 2.0.2. Der bisherige Adapter 2.0.0 bezog Refractor-4-/HAST-2-Typen; der vollständige Build erkannte diese zweite Kompatibilitätsgrenze, die Renderingtests allein nicht erkennen. Seine tatsächlichen Renderingtests prüfen Nginx, JSON, PHP, CSS und JavaScript sowie eingebettete Sprachen, unbekannte Sprachen und als Text behandelte HTML-Konfiguration.

`bash scripts/ci/verify-dependencies.sh` führt den überprüften gemeinsamen Dependency-Vertrag aus: Backendtypen und gesamte Backendtests, Frontendlocales und gesamte Frontendtests, Produktionsbuild einschließlich Frontendtypen sowie komprimiertes Bundlebudget. Ausführbare Regressionen verwenden kontrollierte Prozessgrenzen und prüfen Arbeitsverzeichnisse, vollständige Reihenfolge und sofortiges Scheitern an jedem Gate. Der Updateworkflow bewahrt aktualisierte Manifeste, Lockfiles und NCU-Berichte auch nach einer fehlgeschlagenen Verifikation sieben Tage als Artefakt auf.

Die Testbestandsprüfung unterscheidet Strukturprüfung und vertiefte Funktionsprüfung: sämtliche Backend-/Frontend-Testdateien werden inventarisiert und auf fokussierte beziehungsweise übersprungene Fälle, fehlende Assertions und asynchrone Hygiene untersucht; zentrale Auth-, Service-, Timer-, CI- und Infrastrukturpfade werden zusätzlich gelesen und ausgeführt. Das ist keine Behauptung, dass jede Assertion manuell gelesen oder alle externen Produktivintegrationen getestet wurden.

- Zertifikats-Timertests rufen das produktive `initTimer()` auf und prüfen den tatsächlichen Callback an der Zeitgrenze; eine kopierte Intervallformel wäre kein Regressionsschutz. Umgebungsvariablen und Timer werden wiederhergestellt.
- Otplib wird mit den echten Exporten, SQLite, tatsächlicher TOTP-Einrichtung/Anmeldung und einem unabhängigen RFC-6238-Vektor geprüft. QR-Signatur, ungültige Einrichtung und einmalige Verwendung sind abgesichert.
- Benutzer-ID-Middleware und Proxy-Host-Antworttests verwenden die tatsächlichen Funktionen statt nachgebauter Logik; Datumstests verwenden feste Zeiten und genaue Kalenderergebnisse.
- Frontendfixtures setzen Mock-Implementierungen zurück, leeren QueryClients und stellen Spies wieder her. Der Refresh-Test berücksichtigt auch die verspätete Ablehnung einer früheren Sitzung. Die Browser-Smokes scheitern bei unbehandelten `pageerror`-Ereignissen.
- Infrastrukturtests prüfen alle PHP82-/83-/84-Neustartschleifen und verschachtelte CI-Shellskripte. Die virtuelle Healthcheck-Uhr entfernt Bashs special `SECONDS`-Verhalten, das zuvor reale Sekunden addieren und sporadische Fehlmeldungen auslösen konnte.
- Eine fehlende native MaxMind-Bibliothek ist in CI ein Fehler; lokale fehlende Laufzeitvoraussetzungen bleiben explizite Skips. PostgreSQL-spezifische E-Mail-Tests werden auf SQLite absichtlich übersprungen, laufen aber mit PGlite. MariaDB läuft im eigenen CI-Job.
- `scripts/tests/test_dockerlint.py` führt das tatsächliche Dockerlint-Gate mit kontrolliertem Linter aus: Erfolg, Toolabsturz ohne Regelkennung, stderr, alle Dateien nach Fehlern, ungewöhnliche Dateinamen, fehlende Dateien sowie Discovery-/Logfehler. Details im [Build-Vertrag](./build.md).

Der [isolierte Kompatibilitätslauf](https://github.com/shedowe19/ShieldPM/actions/runs/38466520461) prüft die korrigierten Quellen getrennt mit der festgehaltenen und der neuesten Dependency-Linie: beide Jobs erfolgreich, jeweils 2.161 bestandene Backendtests mit vier beabsichtigten Skips, 931 Frontendtests und sieben Browser-Smokes. Typen, Locales, Produktionsbuild und Bundlebudget sowie 73 Scanner-Integrationstests bestehen ebenfalls. Die Infrastruktur schließt lokal 164 Fälle mit 21 Umgebungsskips ab; in CI bleiben zwei erwartete Skips, die echten Containersmokes decken die entsprechenden Laufzeitpfade ab. Die nur für diesen Nachweis angelegte read-only Pipeline wird nach dem Abruf der generierten Lockfiles und Paketnachweise entfernt; die regulären PR-Checks bleiben aktiv.

## Dependency-Kompatibilität vom 27. Oktober

Der Dependency-Updatejob `40533907145` aktualisierte Objection von 3.1.5 auf 4.4.1. Zwei Testannahmen
verhinderten die anschließende Verifikation:

- `lib/host-rollback.spec.js` importierte `db-errors`, obwohl das Paket nur eine transitive Abhängigkeit von
  Objection 3 war. Objection 4 enthält die Fehlerklassen selbst. Der Test verwendet deshalb den öffentlichen
  `DBError`-Export der direkt deklarierten Abhängigkeit `objection`; die echten nativen Fehlerursachen und alle
  Prüfungen gegen die Ausgabe vertraulicher SQL-/Konfigurationswerte bleiben erhalten.
- Das reduzierte Schema in `internal/certificate-cleanup-metadata.spec.js` enthielt weder
  `proxy_host.access_list_id` noch die Tabelle `access_list`. Objection 4 weist einen fehlenden Join-Schlüssel
  beim Laden der Relation ausdrücklich zurück. Die Fixture bildet nun den produktiven Fremdschlüssel mit
  Standardwert `0` und die leere Relationstabelle ab. Die tatsächlichen Datenbankabfragen sowie die konkurrierenden
  Metadatenänderungen und der Reload-/Rollbackpfad bleiben für SQLite und PostgreSQL/PGlite aktiv.

Die Kompatibilitätsprüfung führte die unveränderten Manifest-/Lockfile-Artefakte des fehlgeschlagenen Jobs
in einem isolierten Worktree durch `bash scripts/ci/verify-dependencies.sh`. Nach dem vorbereitenden Fix auf
`develop` bestand auch der [zweite Workflow-Lauf](https://github.com/shedowe19/ShieldPM/actions/runs/40533907145/job/122302830280)
mit 2.621 Backendtests bei 56 ausdrücklich übersprungenen Umgebungsfällen und 985 Frontendtests. Backendtypen,
alle 13 Sprachkataloge, Frontendtypen, Produktionsbuild und komprimiertes Bundlebudget bestanden ebenfalls.

Der vorbereitende Fix änderte ausschließlich Tests und Dokumentation. Der anschließend automatisch erzeugte
[PR #157](https://github.com/shedowe19/ShieldPM/pull/157) übernimmt die aktualisierten Anwendungsmanifeste und
Lockfiles sowie die neu erzeugten Lizenznachweise. Dazu gehören Objection 4.4.1, Vitest 5.0.5 und Vite 8.3.5;
die Frontend-Testumgebung verwendet nun `happy-dom` 21.0.4. Der vollständige Verifikationsvertrag und seine
Umgebungsskips bleiben erhalten. Die aktuellen Paketangaben stehen in den
[externen Abhängigkeiten](../architektur/externe-abhaengigkeiten.md).

### CI-Stabilität der Unterprozess-Tests

Der [PR-Quality-Lauf vom 27. Oktober](https://github.com/shedowe19/ShieldPM/actions/runs/40538916547/job/122311637402)
erreichte bei zwei Tests die Fünf-Sekunden-Grenze; der Push-Lauf desselben Commits bestand. Die Fixtures
begrenzen deshalb ihre Vorbereitung auf den tatsächlichen Prüfgegenstand:

- `upload-relay-maintenance.spec.js` beginnt beim DELETE-Rennen mit einer gespeicherten Sitzung, die der echte
  Relay-Lesepfad validiert. Der echte DELETE und die anschließende Wartung laufen weiterhin gegen das Dateisystem;
  reine Speicherfehlerfälle benötigen keine Sitzung. Promise-Signale warten auf den Wiederherstellungsdurchlauf
  beziehungsweise die tatsächliche Fehlerprotokollierung statt auf zeitgesteuertes Polling. Alle Fälle starten
  einen echten Node-Prozess mit `--unhandled-rejections=strict` und unveränderter Prozessgrenze von fünf Sekunden.
- `certbot-plugins.spec.js` verwendet für die synthetischen Plugin-Verteilungen eine kleine PEP-405-Umgebung
  mit dem tatsächlichen Python-Interpreter, `pyvenv.cfg` und isoliertem `site-packages`. Dadurch entfällt der
  Aufruf des allgemeinen `venv`-Installers. Der Test prüft die virtuelle Umgebung und ausgeschaltete Benutzerpakete
  sowie die echte `importlib.metadata`-Erkennung und das Laden der Basis-/Ziel-Plugins mit Vorrang der Zielabhängigkeit.

Die regulären Testzeitlimits und die Produktionsimplementierungen bleiben unverändert. Die übrigen Relay-Tests
prüfen weiterhin das Anlegen und dauerhafte Schreiben von Upload-Sitzungen.

### PGlite-Hooks und Backend-Parallelität

Die Backend-Suite startet PGlite in-process und führt je Testdatei echte Migrationen aus. Ohne explizite Grenzen
galten Vitests Defaults von 10 Sekunden für Hooks und 5 Sekunden für Tests; unter der Datei-Parallelität des
Quality-Jobs rissen `access-list-activation`, `host-revisions` und `sixth-nginx-current-state` diese Grenzen.
`backend/vitest.config.js` setzt deshalb `hookTimeout: 30_000`, `testTimeout: 15_000` und `maxWorkers: 4`.
Die drei genannten PGlite-`beforeAll`-Hooks tragen zusätzlich ein explizites 30-Sekunden-Limit. Der
CI-Befehl `yarn test --run --coverage` bleibt unverändert; die Konfiguration begrenzt die Parallelität auch
auf größeren Entwicklungsrechnern. Coverage-Schwellen, Skip-Listen und Testauswahl wurden nicht angepasst.

Abnahme ist der dreimalige Lauf desselben Befehls: 3/3 grün am 2026-12-06, jeweils 3.010 bestandene und
58 übersprungene Tests. Höhere Grenzen sind ausdrücklich kein Retry-Ersatz; wiederholte Überschreitungen
erfordern eine Ursachenanalyse.

## Sicherheitsnachprüfung vom 27. Oktober 2026

Die [Paketnachprüfung](../architektur/externe-abhaengigkeiten.md#sicherheitsnachprüfung-vom-27-oktober-2026)
betrifft `follow-redirects` 1.16.2 (Sicherheitsuntergrenze 1.16.1), `fast-uri` 3.1.9 und `ip-address` 10.7.4. Die Manifestprüfung in
`backend/test/ci/npm-package-constraints.spec.js` hält die vorhandenen Consumer-Resolutions begrenzt;
`dependabot-security-resolutions.spec.js` kontrolliert unabhängig davon alle tatsächlich im Backend-Lockfile
aufgelösten Versionen der drei Pakete. Für `follow-redirects` genügt eine Aktualisierung des Lockeintrags
innerhalb des von Axios bereits erlaubten Versionsbereichs; ein zusätzlicher Manifest-Override ist nicht nötig.

`backend/test/lib/dependency-security-october.spec.js` ergänzt die bisherigen Kompatibilitätsproben in
`dependency-runtime-security.spec.js` um die neuen Sicherheitsfälle. Prüfgegenstand sind die über ihre
Consumer tatsächlich aufgelösten Pakete: vertrauliche Header bei lokalen HTTP-Redirects, die korrigierten
URI-Scheme-/Host-/Pfadfälle sowie die Ablehnung langer ungültiger IPv6-Zonenkennungen. Die Proben
verwenden lokale Fixtures beziehungsweise isolierte Unterprozesse und benötigen keine externen Zielserver.
Sie ersetzen weder die Anwendungssuiten noch den erneuten Audit des endgültigen Lockfiles.

Gezielt aus dem Backend-Verzeichnis unter Node.js 26+ ausführen:

```bash
yarn test --run test/ci/npm-package-constraints.spec.js test/ci/dependabot-security-resolutions.spec.js test/lib/dependency-runtime-security.spec.js test/lib/dependency-security-october.spec.js
```

Die drei eigenständigen Abhängigkeitsbäume werden zusätzlich jeweils mit `yarn audit --json` in `backend/`,
`frontend/` und `.tscanner/` geprüft. Audit-Zahlen sind zeitgebundene Paketnachweise; sie bestätigen keine
vollständige Sicht auf die private Dependabot-Übersicht oder die Erreichbarkeit eines Angriffs über ShieldPM.
Ergebnisse der vollständigen Verifikation gehören zum geprüften Commit; laufende oder noch nicht
ausgeführte Prüfungen gelten nicht als bestanden.

Der lokale Abschlusslauf unter Node.js 26.12.0 und Yarn 1.22.22 besteht mit **2.630 Backendtests** bei den
unveränderten **56 Umgebungsskips**, einschließlich aller neun neuen Sicherheitsregressionen. Die
Backend-Typprüfung, die Biome-Prüfung der geänderten Testdateien und die gezielten bisherigen
Dependency-Kompatibilitätsproben bestehen ebenfalls. Der Backend-Audit meldet nach der Korrektur bei
522 erfassten Abhängigkeiten in allen Schweregraden null Befunde. Die Frontend- und Scanner-Lockfiles
bleiben unverändert; ihre Audits melden ebenfalls null Befunde.

## Regressionen der messbaren Optimierungen vom 17. Oktober

- `frontend/src/pages/Nginx/ProxyHosts/Table.monitor-polling.test.tsx` verwendet die tatsächliche Tabelle, den
  QueryClient, den Status-Hook und den API-Client mit kontrolliertem Fetch. Die Tests zählen Requests bei
  ausgeblendeten beziehungsweise sichtbaren Spalten, prüfen sofortiges Auffrischen trotz frischem Cache sowie
  Abbruch, Fokus, Reconnect, Invalidierung und einen weiteren aktiven Verbraucher derselben Statusabfrage.
- `backend/test/internal/proxy-host-monitor-history.spec.js` führt die Begrenzung auf 100 Messungen und 30 Tage
  gegen SQLite und PostgreSQL/PGlite aus. Exakte Zeitgrenzen, später eingefügte abgelaufene IDs, Host-Isolation,
  zwei Bereinigungsabfragen und Transaktionsrollback bleiben unabhängig von Laufzeitmessungen geprüft.
  `proxy-host-monitor.spec.js` ergänzt fehlgeschlagene Bereinigung, konkurrierende Hosts und veraltete Probes.
- `backend/test/internal/sixth-nginx-current-state.spec.js` prüft zusätzlich vollständige Domains, Zertifikate und
  Access-Lists, die begrenzte Abfrageanzahl ohne Sammlungskreuzprodukt sowie Änderungen an einem späteren Host
  während des laufenden Sammelauftrags. Die vorhandenen Batch-, Fehler- und Rollbacktests bleiben aktiv.
- Die Opt-in-Profile für Nginx-Erzeugung und Monitorpersistenz verwenden identische synthetische Ausgangsdaten,
  Aufwärmläufe und wechselnde Reihenfolge. Sie gehören nicht zur normalen Testlaufzeit; reguläre Tests prüfen
  stattdessen deterministische Korrektheits- und Abfragegrenzen. Messbefehle, Ergebnisse und Grenzen stehen im
  [Prüfbericht vom 17. Oktober](./performance-optimierung-2026-10-17.md).

## Typprüfung des Backends

`cd backend && node node_modules/typescript/bin/tsc --noEmit` prüft die JavaScript-Module unter `internal/`, `lib/` und `models/` samt importierten Abhängigkeiten mit ihren JSDoc-Verträgen. Die CI führt diese Prüfung vor den Backend-Tests aus. Modellfelder, QueryBuilder-Rückgaben und asynchrone Serviceverträge sind dabei typisiert; die Standardbibliothek umfasst die bereits von Node 26 unterstützten ES2023-APIs. Die Frontend-Typprüfung bleibt Bestandteil des Produktionsbuilds.

## Code-Qualität

Biome wird für Linting und Formatting eingesetzt:

```bash
npx biome check --error-on-warnings .   # CI-Gate, vollständiger Baum
npx biome check --write .               # Auto-Fix
```

Die CI prüft beide Pakete vollständig und blockiert auch Warnungen. Die
Konfigurationen unter `backend/biome.json` und `frontend/biome.json` nutzen
Schema 2.6.8 und `preset: recommended`. Coverage-Schwellen stehen in
`backend/vitest.config.js` und `frontend/vite.config.ts`; sie kombinieren
globale Mindestwerte mit Verzeichnis- und Seiten-Globs. Die Dashboard-Seite
und ihre Widgets haben eigene Tests für Laden, Fehler, Leerzustand und
Löschaktionen.

### TScanner-Regressionen

```bash
yarn --cwd .tscanner test
```

Die eigenen Node-Tests unter `.tscanner/tests/` prüfen AST-Regeln einschließlich Alias-/Scope-Ausnahmen und
stdin-Protokoll, Bericht-/Baseline-Validierung sowie Index-/Arbeitskopie-Grenzen. Reale native Scannerläufe mit
temporären Git-Repositories sichern vollständige und geänderte-Zeilen-Scans, neue Fehler trotz sichtbarer Altbefunde,
fehlgeschlagene Skriptregeln und ungültige Quellen. Editor-Tests prüfen das gepinnte native Plattform-Binary und die
sichere Bearbeitung lokaler JSONC-Einstellungen; die tatsächliche VSCode-Oberfläche wird dabei nicht geprüft.

Neue Fehler und Scanner-Ausführungswarnungen/-fehler blockieren den Wrapper. Die Baseline-Mechanik gilt nur im
vollständigen Scan, niemals auf geänderten Zeilen; die versionierte Baseline enthält nach der Behebung der
ursprünglichen 57 Befunde keine Ausnahmen mehr. Normale Warnungsbefunde bleiben beratend. Die
[TScanner-Anleitung](../../../../docs/wiki/TScanner.md) beschreibt Befehle, Regelumfang und Validierungsgrenzen.

## Historische Prüfläufe des Code-Audits 2026-09

Die folgenden Zahlen dokumentieren die damaligen Audit-Prüfläufe und sind keine fortlaufend aktualisierte Testinventur. Für aktuelle Zahlen die oben genannten Testbefehle ausführen und die CI-Ergebnisse des betreffenden Commits prüfen. Historischer Kontext: [Prüfbericht](./code-audit-2026-09.md).

### Zweiter Durchgang

Prüflauf mit Node.js 26.8.1 und den versionierten Yarn-Lockfiles:

- Frontend: 172 Testdateien mit 485 bestandenen Tests; TypeScript-Prüfung und Vite-Produktionsbuild bestanden.
- Backend: 115 Testdateien mit 793 bestandenen Tests; Details und Grenzen im [Prüfbericht](./code-audit-2026-09.md).
- Infrastruktur: 24 Python-Regressionstests für Migration, AIO, Update und Betriebsdateien sowie ShellCheck und Shell-Syntaxprüfung bestanden.
- Beide Codebereiche werden vollständig mit Biome geprüft. Die bisherigen Schema-/Deprecated-Hinweise der Biome-Konfigurationsdateien sind Informationsmeldungen.
- Paketprüfung: Backend und Frontend jeweils ohne gemeldete `yarn audit`-Befunde nach gezielter Remediation.

Ausführen: `cd backend && yarn test --run`; `cd frontend && yarn test --run && yarn build`; `python3 -m unittest discover -s scripts/tests -v` im Repository-Root. Für automatische Einmalläufe ist `--run` erforderlich, weil `yarn test` sonst im Beobachtungsmodus starten kann.

Die neuen Tests decken unter anderem Berechtigungen, einmalige 2FA-Challenges, Refresh-Replay, geschützte Terminal-Upgrades, echte SQLite-Transaktionen mit Fremdschlüsseln, mehrseitigen Import, Symlink-Schutz, Konfigurationsfehler, Prozessrennen und Datums-/Formularverträge ab. Externe Dienste werden gemockt; die Prüfgrenzen stehen im Bericht.

### Dritter Durchgang

Gesamtstand: **903 Backend-Tests in 133 Dateien, 536 Frontend-Tests in 176 Dateien und 37 Infrastrukturtests**, zusammen 1.476 bestandene Tests. Locale-Check, TypeScript, Vite und vollständiges Biome-Linting sind ebenfalls erfolgreich. Lokale Gesamtsuiten verwenden `--maxWorkers=2`.

Zusätzliche Prüfungen sichern TOTP-Einmalverwendung, vollständigen Logout-Widerruf und verspätete Refresh-Antworten über HTTP. SQLite/PGlite testen Passwortmigrationen und Terminal-Up/Down/Up mit langen Schlüsseln. Weitere Tests prüfen Owner-Zuordnungen, Nginx-Backups, echte Lua-Zähler, serialisierte WireGuard-Änderungen, DDNS-/Docker-/Terminal-Lebenszyklen, API-Antwortschemas und wartenden Startup-Abschluss.

Die Frontend-Tests verwenden echte QueryClients für die sieben optimistischen CRUD-Hooks und prüfen verspätete Antworten mit dem tatsächlichen AuthStore. Formular-, Berechtigungs-, Fokus-, Karten- und Clipboard-Regressionen ergänzen den Bereich. `check-locales.test.ts` ersetzt vorübergehend das FormatJS-Binary; der reale Locale-Check läuft daher erst nach Vitest.

Die Infrastrukturtests verwenden temporäre Dateien und echte SQLite-WAL-Snapshots. Sie simulieren Kopier-/Bereinigungsfehler und prüfen reversible Nginx-Optionen, Certbot-Link-Recovery, eigene Socketnamen und LXC-SSH-Hostschlüssel. Diese isolierten Prüfungen starten keine produktive Installation.

### Vierter Durchgang

Mit Node.js 26.8.1 bestehen **970 Backend-Tests in 144 Dateien und 544 Frontend-Tests in 177 Dateien**. Von 56 Python-Infrastrukturtests bestehen lokal 55; nur der echte Unix-Socket-Test wird wegen einer lokalen `EPERM`-Beschränkung übersprungen. In GitHub CI darf dieser Test nicht übersprungen werden. Locale-Check, TypeScript, Vite-Produktionsbuild, OpenAPI und vollständige Biome-Prüfungen sind erfolgreich.

Die neuen Regressionen prüfen atomare Schlüsselveröffentlichung und Duo-Ersetzung, Impersonation bei verspätetem Refresh und Provider-Remount, tatsächliche Nginx-Headervererbung, partielle Einstellungen, atomare IP-Listen, GitOps-Zielbindung, WireGuard-Schlüsseldateien, serialisierte Tor-Lebenszyklen und veröffentlichte API-Verträge. Der gemeinsame Template-Fingerabdruck wird zwischen Backend und echter Shell verglichen, einschließlich Aufruf über einen Symlink. Certbot-Tests prüfen die Erkennung von Plugins aus dem veränderlichen Zielverzeichnis.

Die Infrastrukturtests sichern Installation, Providerwechsel, Prozessneustart, eng begrenzte Besitzänderungen, migrierte Default-Konfigurationen und eigene Runtime-Verzeichnisse ab. Zusätzlich startet `scripts/ci/docker-smoke.sh` in beiden nativen Docker-PR-Jobs das frisch gebaute Image als root und als UID 1000. Es prüft tatsächliche Betriebsbereitschaft, Socketrechte, Nginx-Konfiguration und Reload sowie Schreibrechte und entfernt alle Testressourcen. Der Test läuft ohne externes Netzwerk und benötigt keine echten Anbieterzugangsdaten.

### Fünfter Durchgang

Mit Node.js 26.8.1 bestehen **998 Backend-Tests in 152 Dateien und 567 Frontend-Tests in 179 Dateien**. Die Python-Suite umfasst **58 Tests**, davon lokal 57 bestanden und ein erwarteter Unix-Socket-Skip; in GitHub CI bleibt dieser Test verpflichtend. Gesamtsuiten laufen lokal mit zwei Workern. Die Frontend-Wiederholung ohne parallele Backend-Last besteht nach einem anfänglichen Import-Timeout mit unverändertem Zeitlimit. Locale-Check und Build werden nach Vitest ausgeführt.

Neue Tests prüfen echte Passkey-Signaturen mit konkurrierendem Zählerupdate, Graph-Rollbacks bei SQLite-Triggerfehlern, den tatsächlich ausgeführten CLI-Symlink, lange OpenSSL-SANs und Certbot-Sperren vor Hoständerungen. Verzögerte Cloudflared-, DDNS-, ChatOps- und Frontend-Antworten sichern die Reihenfolge und verhindern die Wiederherstellung veralteter Zustände. Router, AuthProvider, QueryClient und API-Client werden gemeinsam für OIDC-Übernahme, erforderlichen CSRF-Header und normalen Passwortlogin geprüft. Echte HTTP-Tests prüfen Callback-Cookiepfade und veröffentlichte Auth-Antwortschemas.

Der Docker-Smoke rendert beide tatsächlichen gRPC-Vorlagen und prüft mit einem lokalen HTTP/2-Echo Methode, Pfad, Query und Body unter root und UID 1000. Die Python-Regression des Wiki-Generators erzeugt Seiten mit Vorlagenmarkern in ihren Namen und prüft unveränderte Knoten-/Kantenidentitäten. Ausführliche Abdeckung und Grenzen stehen im [Prüfbericht](./code-audit-2026-09.md).

### Sechster Durchgang

Mit Node.js 26.8.1 bestehen **1.061 Backend-Tests in 162 Dateien und 588 Frontend-Tests in 182 Dateien**, ohne Skips. Die 58 Python-Infrastrukturtests ergeben lokal 57 bestandene Tests und den dokumentierten Unix-Socket-Skip; GitHub CI muss alle 58 ausführen. Backend-Typprüfung, OpenAPI, Locale-Check, Frontend-TypeScript, Vite-Produktionsbuild und vollständiges Biome-Linting sind erfolgreich. Die lokalen Gesamtsuiten liefen nacheinander mit zwei Workern.

Die neuen Regressionen prüfen aktuelle Hostgraphen und Metadaten bei verzögerten Nginx-Aufträgen, erhaltene Git-Checkouts bei Clone-/Veröffentlichungsfehlern und verspäteten Konfigurationsänderungen, DDNS-Wiederholungen nach fehlgeschlagenen erzwungenen Updates sowie tatsächliche nullable API-Antworten. SQLite und PGlite führen die relevanten Datenoperationen tatsächlich aus; Git-Tests verwenden temporäre Verzeichnisse.

Echte HTTP-, RSA-, Cookie- und CSRF-Verträge sichern alle Sitzungsübergänge und den verspäteten Health-/Refresh-Fall. Nur eine ausdrücklich markierte CSRF-Ablehnung vor Ausführung der Route erlaubt nach aktuellem Health-Zustand einen einmaligen Client-Retry. Normale 403, eine zweite Ablehnung, Sitzungswechsel und Abbruch erlauben keine weitere Wiederholung. UI-Tests prüfen verspätete zweite Faktoren, Duo-Callbacks, Profilregistrierung und Setup sowie Fehleransichten bei lazy geladenen Modulen.

Weitere Tests verwenden Telegrafs tatsächlich installierte Legacy-Abbruchsignale, erzeugen echte Express-Portkonflikte und prüfen die automatische GeoIP-Auswahl durch den Validator im Kindprozess. Der Workflow prüft Backend-JSDoc-Typen vor den Tests. Alle Abdeckungszahlen, Nachweise und verbleibenden Betriebsgrenzen stehen im [Prüfbericht](./code-audit-2026-09.md).

## Betriebsfehler und zurückgenommene Ausführungsintegration

Die [Betriebsnachprüfung](./runtime-fixes-2026-10-18.md) reproduziert beschädigte JSON-Logvariablen durch
den entfernten Nginx-Formatierer sowie MariaDB-Fehler bei vollständiger temporaler Host-Wiederherstellung.
Reale Nginx- und MariaDB-Regressionen ergänzen die normalen SQLite-/PGlite-Suiten.

Die frühere Wasm-/WASI-Funktion ist entfernt. Ihre ausschließlich funktionsbezogenen Tests und Bytecode-Fixtures
werden nicht mehr ausgeliefert. Weiterhin geprüft werden die Host-Aktivierung, Authentifizierung, Cache-Regeln,
Backups und vollständige Dateiwiederherstellung. Die Startup-Regressionen prüfen die idempotente Entfernung
nur des alten verwalteten Runtimeblocks und seiner Lua-Helfer. Alte Zuweisungen dürfen nach Migration, GitOps-
Import oder historischer Wiederherstellung keine Ausführung aktivieren. Der aktuelle Nachweis steht im
[Entfernungsbericht](./gitops-reference-and-runtime-removal-2026-10-27.md).

## Verwandte Seiten

- [Setup](./setup.md)
- [Build](./build.md)
