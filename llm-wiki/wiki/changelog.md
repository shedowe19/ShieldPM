# Wiki-Changelog

Ergebnisse für Menschen, neueste zuerst. Die Arbeit selbst steht im [Log](./log.md).
Dieses Changelog betrifft das Wiki, nicht Produkt-Releases.

## 2026-12-06

- Finalisierung (lokal, nicht gepusht): QUAL-03 friert die fünf historischen
  doppelten Migrations-Zeitstempel als Allowlist ein und ergänzt einen
  CI-Guard, der neue Duplikate und Umbenennungen blockiert. Ein
  Knex-Probelauf belegt, dass Umbenennen bestehende Historien bricht; die elf
  Dateien bleiben unverändert. `roadmap/final` enthält Pakete 1–12:
  Backend 3.173 bestanden / 59 übersprungen, der exakte CI-Befehl mit
  Coverage 3/3 grün, Frontend 1.098 Tests, E2E 14/14, A11y 5/5. Keine PR,
  kein Push, kein Merge nach `develop`.
  ([ADR](./decisions/2026-12-06-migrations-zeitstempel-allowlist.md),
  [Migrationen](./data/migrations.md), [Tests](./testing/overview.md))

- Qualitäts-Inkrement (lokal, nicht gepusht): Der Backend-Typecheck erhält ein
  erstes `strict: true`-Gate für Eingabe-, Krypto-, Upload- und Logging-Module.
  Das Subset startete bei 223 Fehlern und ist jetzt ohne `@ts-ignore` oder
  `any`-Ausstieg grün; `yarn typecheck:strict` läuft vor der Backend-Suite in
  der CI. Die Summary-/Top-List-Logik der Analytics ist nach
  `internal/analytics-summary.js` extrahiert, `analytics.js` verliert 166
  Zeilen. Die globale `tsconfig` bleibt bewusst `strict: false`; die nächste
  Stufe und die God-Modul-Roadmap stehen in `QUALITY-INCREMENTAL.md`.
  Backend 3.168 bestanden / 59 übersprungen, Biome und Wiki grün.
  ([ADR](./decisions/2026-12-06-incremental-strictness-module-boundaries.md),
  [Tests](./testing/overview.md), [Log](./log.md))

- Roadmap-Integration (lokal, nicht gepusht): `roadmap/integration` vereinigt
  den kumulativen Security-/Performance-Branch `fix/security-supplychain`
  (`7f8b85a9`) mit den Stabilitätsbranches `fix/api-limiter-polling`
  (`67821690`) und `fix/ci-test-stability` (`875bc435`). Der API-Limiter-Split,
  das 5-/30-s-Analytics-Polling, kompaktes Produktions-JSON sowie die
  CI-Timeouts und vier Worker sind enthalten. Backend 3.164 bestanden /
  59 übersprungen, Frontend 1.098 bestanden, drei CI-Läufe mit Coverage,
  E2E 14/14, A11y 5/5 und alle weiteren Gates grün.
  ([Log](./log.md), [Tests](./testing/overview.md))

- Supply-Chain-Härtung und Secret-Hygiene (lokal, nicht gepusht): `minimatch`
  11.0.10 und `happy-dom/ws` 8.23.1 schließen die offenen High-Advisories;
  `get-uri` nutzt wieder `basic-ftp` 6.2.6. Der Quality-Job blockiert
  High/Critical über einen NDJSON-Parser, während Moderate/Low sichtbar
  bleiben. Caddy 2.11.4 ist per Multiarch-Digest gepinnt; Anubis 1.27.0 und
  OAuth2-Proxy 7.15.3 tragen SHA-256-Pins je Architektur in einer gemeinsamen
  Quelle für Dockerfile und nativen Installer. Compose-Deployments können den
  Image-Tag per `SHIELDPM_IMAGE_TAG` setzen. `GET /api/ai/config` liefert nur
  nur die Maske `********` im Feld `api_key` plus `api_key_configured`; Git-Status und Audit
  redigieren eingebettete PATs, neue URLs mit Credentials werden abgewiesen.
  Routen mounten ohne 300-ms-Exit-Blockade. Das Budget wurde neu gemessen
  (119.897/1.209.131/16.837 B) und auf 126.000/1.250.000/17.500 B gesetzt.
  Tests: Backend 337/3.161, Frontend 230/1.098, Typecheck, Build, Budget,
  Python 191, Biome, Shellcheck, Dockerlint und Wiki grün.
  ([ADR](./decisions/2026-12-06-supply-chain-secret-hygiene.md),
  [Log](./log.md))

- CI-/Qualitäts-Härtung (lokal, nicht gepusht): `i18next`, `react-i18next`,
  `jwt-decode` und der `path`-Polyfill sind entfernt, die Lockfiles folgen.
  Biome prüft beide vollständigen Bäume ohne Warnungen; CodeQL deckt jetzt
  JavaScript, Python und GitHub Actions ab; Hadolint 2.15.1 ist per SHA-256
  gepinnt und ignoriert `node_modules`. Die wirkungslosen
  `0.0.0`-Versions-Stempel sind durch ein `.version`-Konsistenzgate ersetzt.
  Coverage steigt auf 80/73/79/78 (Backend) und 75/69/64/74 (Frontend) plus
  Verzeichnis-Schwellen; die Dashboard-Seite ist mit 100 % Lines abgedeckt.
  ([ADR](./decisions/2026-12-06-ci-quality-hardening.md), [Log](./log.md))

- i18n, Dashboard-UX und Doku-Drift (lokal, nicht gepusht): Der API-Client
  normalisiert `message_i18n` und `messageI18n` zu einem `ApiError`, sodass
  Login-, 2FA- und Setup-Fehler auf Deutsch erscheinen. `en`/`de` sind
  vollständige Kern-Locales; die übrigen Sprachen fallen nur deklariert auf
  Englisch zurück und der Locale-Check nennt jede Lücke. Dashboard-Zähler und
  Widgets zeigen getrennte Lade-, Fehler-, Leer- und Datenzustände mit Retry
  statt irreführender Nullen. README, Backup-, Security-, Konfigurations-,
  Build- und Demo-Compose-Doku folgen dem Code (Setup-Token, 64 GiB,
  4.5.x, `TRUST_PROXY`/`BACKUP_MAX_BYTES`, `SHIELDPM_NGINX_IMAGE`, `443/udp`).
  Tests: Frontend 229/1088, Typecheck, Build, Budget, E2E 14/14, Compose und
  Locale-Check grün. ([ADR](./decisions/2026-12-06-i18n-fallback-dashboard-states.md),
  [Log](./log.md))

- WCAG-2.2-AA-A11y-Release-Gate (lokal, nicht gepusht): Primäre Lime-Aktionen,
  Success-/Warning-Badges, inaktive Tabs und Status-Texte nutzen semantische
  Kontrast-Tokens; der Toast-Close-Button hat einen zugänglichen Namen.
  Login/Setup besitzen `<main>` und `h1`, zentrale Formfehler sind über
  `aria-invalid`/`aria-describedby` und `role="alert"` verknüpft, und
  `prefers-reduced-motion` stoppt Puls- und Seitenanimationen. Der neue
  Playwright-Gate scannt das ganze Dokument inklusive Dialog, Tabs, Toast,
  Sidebar und Header mit aktivem Farbkontrast. Vorher 2,71/2,21/4,34/2,63:1,
  nachher 4,69/5,04/5,01/4,81/8,72:1; Gate 3/3 grün.
  ([ADR](./decisions/2026-12-06-wcag-a11y-release-gate.md), [Log](./log.md))

- Build-/Access-List-/Migrations-Performance (lokal, nicht gepusht): Die
  Backend-Stage installiert Abhängigkeiten vor dem Quellcode, die Access-List-
  Übersicht liefert opt-in Seiten mit Zählern statt expandierter Clients, und
  die Upgrade-Migrationen hashen Passwörter über einen bcrypt-Worker-Pool bzw.
  schreiben Domain-Claims in Chunks. Messungen: 16,3 MiB → 21 KiB,
  196 s → 27 s für 500 Hashes und 447 ms → 94 ms für 10.000 Claims.
  ([ADR](./decisions/2026-12-06-build-accesslist-migrations-performance.md),
  [Log](./log.md))

- Integrationskorrekturen SEC-02/05 (lokal, nicht gepusht): Die drei deutschen
  Terminal-Host-Key-Auditlabels sind ergänzt, und der SEC-02-Catch für
  blockierte Upstream-Ziele emittiert statische `proxy-host`-/`stream`-
  Objekttypen. Die Aktion `upstream_boundary_rejected` ist im Frontend-Enum und
  in EN/DE registriert; die volle Frontend-Suite ist grün.
  ([Log](./log.md))

- Analytics/SQLite-Performance (lokal, nicht gepusht): Der Summary-Poll nutzt
  einen eigenen 120-s-Cache für Top-Listen und letzte Requests, während KPIs
  frisch bleiben; 24-h-Charts erhalten 288 statt 1.440 Punkte. SQLite läuft mit
  WAL und `synchronous=NORMAL`, `host_domain.proxy_host_id` ist indiziert, die
  Audit-Retention löscht per String-Cutoff in Batches und die globale
  Analytics-Serie gruppiert in SQL statt in JavaScript.
  ([ADR](./decisions/2026-12-06-analytics-sqlite-performance.md),
  [Log](./log.md))

- Encryption at Rest für JSON-/Meta-Secrets (lokal, nicht gepusht): DDNS-Token
  und Custom-URLs, Access-List-OAuth2/OIDC-Secrets sowie Zertifikats-DNS-
  Zugangsdaten und private Custom-Keys liegen nur noch als `v2`-Ciphertext in
  ihren JSON-Spalten. Öffentliche Felder und API-Maskierung bleiben unverändert;
  historischer Klartext bleibt lesbar und wird beim Schreiben oder über
  `rotate-encryption-key.js --backfill` idempotent migriert.
  ([ADR](./decisions/2026-12-06-verschluesselung-json-secrets.md),
  [Log](./log.md))

- Security-Hardening 2, Integrationsbeleg (lokal, nicht gepusht): Der Branch
  `fix/security-hardening2-integration` vereinigt SEC-05 und SEC-04. Die
  kombinierte Validierung in `host-input.js` und die additiven Wiki-/Schema-
  Tests sind konfliktfrei zusammengeführt; die volle Backend-Suite und die
  Frontend-/Wiki-Prüfungen sind grün.
  ([Log](./log.md), [Sicherheit](./security/overview.md))

- Security-Hardening 2, SEC-05 (lokal, nicht gepusht): Terminal-Ziele laufen
  durch die Private-/DNS-Grenze mit Admin-Ausnahme und werden beim Connect
  erneut geprüft. SSH-Host-Keys werden per TOFU als SHA-256 gepinnt; ein
  Mismatch blockiert, wird auditiert und kann nur über einen berechtigten
  Reset-Endpunkt neu gepinnt werden.
  ([Terminal](./reference/module/terminal.md), [Log](./log.md))

- Security-Hardening 2, SEC-04 (lokal, nicht gepusht): Das AI-Tool-Schema für
  Proxy-Hosts deklariert `adv_limit_req_unit` nur noch als `s`, `m` oder `null`;
  derselbe Vertrag gilt serverseitig für API, GitOps und Revisionen. Das
  Anubis-Template gibt die Einheit über `luaString` aus, sodass ein
  Injection-Payload als Lua-Daten bleibt.
  ([ADR](./decisions/2026-12-06-ai-rate-limit-contract.md), [Log](./log.md))

- Security-Hotfix A (lokal, nicht gepusht): Maintenance-Datetimes werden strikt
  validiert und in Nginx/HTML als Zeichenreferenzen ausgegeben; Upstream-Pools
  prüfen Ziele, Host-Header und SNI mit dem Zugriffskontext und sperren
  Status-/Monitor-Probes für Delegierte; Zertifikats- und Avatar-Uploads sind
  über Datei-, Feld- und Part-Limits begrenzt, `/certificates/validate` prüft
  `certificates:create` vor dem Parsen.
  ([Sicherheit](./security/overview.md), [Log](./log.md))

- Security-Hotfix B (lokal, nicht gepusht): Delegierte Upstreams und Streams
  werden aufgelöst, gegen private/reservierte Adressen geprüft und auf die
  erste öffentliche Adresse gepinnt; Host und TLS-SNI bleiben erhalten.
  Legacy-IPv4-Formen (`127.1`, `0177.0.0.1`, `0x7f.0.0.1`) werden abgelehnt.
  Bestehende Configs werden beim Start neu gerendert, bei Fehlschlag
  quarantänisiert und auditert. Administratoren behalten private Ziele, IPv6
  bleibt unverändert. ([Sicherheit](./security/overview.md), [Log](./log.md))

- API-Selbstsperre entschärft: Der globale Limiter zählt Reads
  (`GET`/`HEAD`/`OPTIONS`, 5.000/15 min) und Writes
  (`POST`/`PUT`/`PATCH`/`DELETE`, 400/15 min) getrennt; der Login-Limiter
  bleibt unverändert. Die Analytics-Seite pollt den Status alle 5 Sekunden und
  Summary/Series alle 30 Sekunden. Produktions-JSON bleibt kompakt.
  ([Request-Lebenszyklus](./architecture/request-lifecycle.md),
  [Sicherheit](./security/overview.md),
  [ADR](./decisions/2026-12-06-api-limiter-polling.md), [Log](./log.md))
- Branch `fix/api-limiter-polling` mit Regressionstests für ein vollständiges
  15-Minuten-Pollingfenster, den weiterhin greifenden Write-Schutz und beide
  JSON-Modi. Nicht gepusht, nicht gemergt.

- Backend-CI stabilisiert: `backend/vitest.config.js` setzt 30 Sekunden
  Hook-, 15 Sekunden Test-Timeout und vier Worker. Drei PGlite-Hooks haben
  zusätzlich ein explizites 30-Sekunden-Limit. Der exakte Befehl
  `yarn test --run --coverage` lief dreimal hintereinander grün (56,5 s,
  56,1 s, 57,1 s) und eine zusätzliche Dreifachserie auf vier vCPU ebenfalls,
  ohne Coverage-Schwellen zu senken oder Tests zu überspringen.
  ([Tests](./testing/overview.md),
  [ADR](./decisions/2026-12-06-ci-test-stability.md), [Log](./log.md))
- Branch `fix/ci-test-stability` mit unverändertem CI-Befehl und ohne
  Retry-/Skip-Maskierung. In `roadmap/integration` gemergt, nicht gepusht.

## 2026-11-23

- Certbot-Erneuerungen erhalten ein 60-Minuten-Zeitbudget: Certbot pollt
  ACME-Autorisierungen bis zu 30 Minuten, ZeroSSL kann eine pending
  DNS-Challenge mit einem langen `Retry-After` beantworten. Das frühere
  15-Minuten-Limit beendete gültige Wildcard-Erneuerungen per `SIGKILL`.
  ([Certbot](./reference/module/certbot.md), [Log](./log.md))
- Native systemd-Unit korrigiert: Die schreibgeschützte System-Allowlist ließ
  den Dienst auf einer echten LXC-Installation mit `226/NAMESPACE` scheitern und
  blockierte Startschreibzugriffe unter `/etc` und `/usr/local/nginx/conf`. Die
  Unit behält die verträglichen Sandbox-Direktiven; ein Regressionstest weist die
  unverträglichen zurück.
  ([Laufzeit](./infrastructure/runtime.md), [Log](./log.md))
- P2-Analytics-Scaling: Ein idempotenter Stunden-Rollup verdichtet abgeschlossene
  Stunden aus den Rohdaten in `analytics_hourly`; 7d/30d- und globale
  Langzeit-KPIs lesen diese Aggregate, 1h/24h bleiben auf Minutenpunkten. Die
  Rohdetail-Retention löscht erst nach committetem Rollup-Stand und in
  begrenzten Batches. Neue Migration für SQLite, MariaDB/MySQL und PostgreSQL,
  neue Rollup-/Query-/Retention-Tests, öffentliche Analytics-Doku aktualisiert.
  ([Analytics](./reference/module/analytics.md), [Log](./log.md))
- T-033 umgesetzt: ShieldPM schreibt Login, OIDC, Token-Rotation/-Replay, 2FA,
  Rollen/Rechte, Secret-Exporte, Terminal, GitOps, Git-Deploy, Docker,
  ChatOps und ACME mit Request-Kontext ins Audit-Log und wandelt sie ueber
  stabile Regel-IDs (`SPM-AUTH-001` bis `SPM-ACME-001`) in deduplizierte
  Security-Incidents um. Die Zustellung nutzt die vorhandenen
  Notification-Targets; die API liegt unter `/api/incidents/security`.
  ([Sicherheit](./security/overview.md), [Log](./log.md))
- T-030 umgesetzt: Release-Images und `SHA256SUMS` sind keyless per Cosign
  signiert, der manuelle `docker-latest`-Push attestiert SBOM und Provenienz,
  der AES-Envelope ist versioniert und per Re-Encrypt-CLI rotierbar, TOTP-/Duo-
  und OIDC-Secrets liegen verschlüsselt, OIDC nutzt eine Step-up-Seite für
  lokale 2FA und das KI-Budget liegt in der Datenbank.
  ([Sicherheit](./security/overview.md), [Log](./log.md))

- Security-Review mit drei Runden und 39 Rollen behoben: Die drei kritischen
  Befunde (Dateisystemzugriff über `path`, Nginx-/Lua-Injection über Host-Felder,
  beliebige Client-Zertifikate der internen CA) sind an der Trust-Grenze
  geschlossen. Dazu kommen Identität/SSO, Audit-Kontext, Secret-Redaktion,
  Analytics-Idempotenz, KI-Bestätigungen, Terminal-/Backup-/Container-Härtung,
  Supply-Chain-Pinning und korrigierte Dokumentation.
  ([Sicherheit](./security/overview.md), [Log](./log.md))

## 2026-11-05

- T-019: 350 Warnungen triagiert, 16 sicherheits- und fehlerrelevante Punkte
  sofort behoben, Rest als T-020 bis T-027 gruppiert.
  ([Triage](./analyses/2026-11-05-warnungs-triage.md))
- Vollständiger Datei-Audit mit 173 Agents: 2.066/2.066 Dateien, 22 Fehler und
  350 Warnungen. 21 Fehler behoben, ein Fehlalarm bestätigt; die Warnungen sind
  als T-019 zur Triage erfasst. ([Analyse](./analyses/2026-11-05-datei-audit.md))

## 2026-11-04

- Backlog abgearbeitet: Authentik-Beispiel dokumentiert, Fastly-IP-Ranges
  ergänzt, OpenAppSec-Advanced-Modell im Installer umgesetzt, Legacy-Token-Scope
  gekapselt, Users-Tabellen-Kommentar entfernt. ([Log](./log.md))
- Abschlussprüfung: OpenAPI-Metadaten ergänzt (sechs Tags, sechs DDNS-
  Operation-IDs), zwei veraltete Wiki-Stellen korrigiert, Graph neu erzeugt.
  ([Log](./log.md))
- CodeQL-Funde behoben: Wiki-Checker bereinigt Kommentare und Tags über
  Scanner; der generierte Offline-Graph ist von der Analyse ausgenommen.
  ([Log](./log.md))
- Abhängigkeits-PR #159 geschlossen; der neue PR #160 aktualisiert alle direkten
  Abhängigkeiten und ist vollständig grün. ([Log](./log.md))
- Dependabot-Alarme geschlossen: `qs` auf 6.16.1 (Resolution), `seroval` im
  Frontend-Lock auf 1.6.11 und `minimatch` auf 11.0.4 gehoben; Lockfiles und
  Schutztests bestehen. ([Log](./log.md))
- Wiki-Prüfung läuft jetzt in der CI (`.github/workflows/lint-and-format.yml`);
  der OpenAppSec-Regressionstest normalisiert Zeilenenden und läuft damit auch
  auf Windows-Checkouts. ([Log](./log.md))
- OpenAppSec-Policy gegen das veröffentlichte v1beta1-Schema validiert und mit
  einem Regressionstest abgesichert; der Live-Beleg bleibt als blockierte Aufgabe
  T-007. ([Log](./log.md))
- T-004 erledigt: OpenAPI kennt jetzt Analytics, OIDC, GitOps und Upload-Relay
  (19 Pfade, 22 Operationen); `swagger.json` bleibt dereferenzierbar.
- T-005 vorbereitet: Die Installer-Policy entspricht dem OpenAppSec-v1beta1-Schema
  (benannte Practice und Log-Trigger) und wird nach dem Schreiben angewendet; der
  Live-Beleg auf einer laufenden Instanz steht noch aus.
- M-003/M-004: Offene Fragen triagiert, Glossare auf eine Quelle reduziert.
  ([Log](./log.md))
- Wiki-Migration committet (`443d764f`); der Arbeitsbaum ist sauber.
  ([Log](./log.md))
- T-001 und T-002 behoben: `AGENTS.md` und `.cursorrules` beschreiben SQLite und
  das Nginx-Reload-Verhalten jetzt korrekt; beide Widersprüche sind als behoben
  markiert. ([Log](./log.md))
- Vierte Prüfrunde mit achtzehn Gutachtern: `/api`-Routing, Timer-Guard,
  Stream-Hosts, Modell-Kardinalitäten, OpenAppSec-Verortung und mehrere
  Datenpfad-/Zählangaben korrigiert; Werkzeug prüft zusätzlich Nicht-Markdown-
  Dateien, `<img>`-Ziele, Referenz-Links und Anker; Graph neu erzeugt.
  ([Log](./log.md))
- Dritte Prüfrunde mit acht Gutachtern: Modellbeziehungen, OpenAppSec-Verortung,
  Demo-, Pagination- und Schema-Aussagen korrigiert; Analysen-Ordner und Glossar
  ergänzt; tote `docker.yml`-Pfade entfernt; Prüfwerkzeug auf 25 Selbsttestfälle
  erweitert und interne Sandbox-Pfade aus den Audit-JSONs entfernt.
  ([Log](./log.md))
- Zweite Prüfrunde: Modulbeschreibungen (Traffic-Policy, Turbo-Loader), Passwort-
  Hashing, Startkette und mehrere Zählungen korrigiert; offene Fragen zusammengeführt
  und mit Prüfstelle versehen. ([Log](./log.md))
- Das Prüfwerkzeug ist jetzt selbstprüfend: Redaktionsverstöße lassen es scheitern,
  Geheimwerte werden nicht ausgegeben, Links werden case-sensitiv geprüft und
  fehlende Dateien erzeugen FAIL statt Absturz. ([Werkzeug](../tools/wiki-check.mjs))
- Fünf unabhängige Prüfungen durchgeführt und die Befunde eingearbeitet:
  Zeilenverweise, Zählungen und zwei Sicherheitsaussagen korrigiert — die
  CSRF-Ausnahme für Duo war falsch, das `SKIP_IP_RANGES`-Flag war invertiert
  beschrieben —, Seiten auf das Vorlagen-Statusformat gebracht, Prüfwerkzeug und
  Raw-Archiv ergänzt. ([Log](./log.md))
- Das frühere interne Wiki `docs/wiki-intern/` vollständig nach
  `llm-wiki/wiki/reference/` übernommen. Es gibt jetzt genau einen internen
  Wiki-Root; `docs/wiki/` bleibt die öffentliche englische Anwenderdoku.
  ([ADR](./decisions/2026-11-04-wiki-struktur.md), [Log](./log.md))
- `AGENTS.md`, `GEMINI.md`, `.cursorrules`, `agent.md` und `README.md` verweisen
  auf `llm-wiki/`; der frühere Pfad existiert nicht mehr.
- Hilfsskripte und CI folgen der neuen Struktur: Wiki-Graph, Abhängigkeits-Sync
  und Spellcheck-Ausnahmen.
- Einstieg, Projektzustand, Aufgaben-Board, Log und Changelog neu aufgebaut; sie
  ergänzen die Tiefendoku, statt sie zu kopieren.
  ([ADR](./decisions/2026-11-04-wiki-struktur.md), [Log](./log.md))
- Architektur, Backend, Frontend, API, Daten, Infrastruktur, Sicherheit, Tests und
  eine Modullandkarte dokumentiert; jede Seite nennt Quellen und verlinkt die
  Tiefendoku.
- Zwei Widersprüche zwischen Agenten-Dokumenten und Code festgehalten
  ([SQLite](./contradictions/2026-11-04-sqlite-in-produktion.md),
  [Reload](./contradictions/2026-11-04-nginx-reload-debounce.md)) und als Aufgaben
  `T-001`/`T-002` aufgenommen.
- Der `AGENTS.md`-Block „LLM Wiki“ ergänzt, damit künftige Agenten den Einstieg
  finden.
