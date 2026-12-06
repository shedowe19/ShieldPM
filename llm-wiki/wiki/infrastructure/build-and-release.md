# Build und Release

Status: active
Last verified: 2026-12-06
Confidence: high

## Zweck

Diese Seite beschreibt, wie das Docker-Image entsteht, welche CI-Workflows prüfen
und veröffentlichen und welche Regeln für Versionierung gelten.

## Dockerfile

Drei Stages (`Dockerfile`):

1. **frontend** — Debian Trixie slim, Node 26 über `scripts/setup-node-apt.sh`,
   Yarn 1.22.22, `yarn tsc && yarn vite build`. Die Datei
   `backend/templates/ip-blocked.html` wird mitkopiert, damit die Vorschau im
   Editor dieselbe Sperrseite nutzt.
2. **backend** — installiert zuerst Node und native Build-Werkzeuge, lädt
   anschließend `anubis` und `oauth2-proxy` als gepinnte Binaries, installiert
   danach die Produktionsabhängigkeiten aus `package.json`/`yarn.lock` und kopiert
   erst zuletzt den Backend-Quellcode. Sourcemaps werden entfernt und native
   Module gestrippt. Version und SHA-256 je Architektur stehen zentral in
   `rootfs/usr/local/bin/third-party-binaries.sh`; eine unbekannte Architektur
   oder ein fehlender Pin bricht den Build ab. Der native Installer nutzt
   dieselbe Datei.
3. **final** — Basis `ghcr.io/shedowe19/shieldpm-nginx:master`, Node 26,
   Laufzeitpakete (GeoIP, WireGuard, DB-Clients), `rootfs/` als Overlay,
   Entrypoint `tini -g -- entrypoint.sh`, Healthcheck `healthcheck.sh`.

Das Caddy-Sidecar in `caddy/Dockerfile` bezieht `caddy:2.11.4` über den
Multiarch-Manifest-Digest, nicht über einen beweglichen Tag. `compose.yaml` und
`compose.easy.yaml` folgen auf dem `develop`-Branch bewusst `:develop`; für
Release-Deployments setzt man `SHIELDPM_IMAGE_TAG=v<version>` (das Demo-Compose
nutzt standardmäßig `:latest`, versteht aber denselben Override).

Wichtig: Die Basis und damit Nginx-Version, Module und Root-`nginx.conf` kommen
aus dem separaten Repository `shieldpm-nginx` (`GEMINI.md:99-108`).

## CI-Workflows

`.github/workflows/` enthält 13 Workflows:

| Workflow                     | Aufgabe                                              |
| ---------------------------- | ---------------------------------------------------- |
| `docker.yml`                 | Image bauen und für `develop`/Tags veröffentlichen   |
| `docker-latest.yml`          | Latest-Build mit Smoke-Tests                         |
| `dockerlint.yml`             | Dockerfile-Linting mit gepinntem Hadolint            |
| `caddy.yml`, `caddy-fmt.yml` | Caddy-Image und Formatprüfung                        |
| `codeql.yml`                 | statische Analyse für JavaScript, Python und Actions |
| `json.yml`                   | JSON-Validierung                                     |
| `lint-and-format.yml`        | Biome/Lint/Format, Wiki-Prüfung, Typprüfung, Tests   |
| `npm-updates.yml`            | Abhängigkeitsaktualisierung                          |
| `shellcheck.yml`             | Shell-Skripte                                        |
| `spellcheck.yml`             | Rechtschreibung                                      |
| `tscanner.yml`               | projekt eigene AST-Regeln, read-only                 |
| `wiki-sync.yml`              | `docs/wiki/**` ins GitHub-Wiki spiegeln              |

Der Job `quality` prüft zusätzlich das interne Wiki mit
`node llm-wiki/tools/wiki-check.mjs` (Links, Index, Struktur, Redaktion und
Secret-Muster). Der Schritt braucht keine installierten Abhängigkeiten.

Der Backend-Testschritt ruft `yarn test --run --coverage` unverändert auf.
`backend/vitest.config.js` begrenzt die Datei-Parallelität auf vier Worker und
setzt 30 Sekunden Hook- sowie 15 Sekunden Test-Timeout, damit PGlite-Starts und
Migrationen unter CI-Last nicht an den alten 10-/5-Sekunden-Grenzen scheitern.
Coverage-Schwellen und Skip-Listen bleiben unverändert.

Der Docker-Workflow baut bei Änderungen an `backend/**`, `frontend/**`,
`rootfs/**`, `Dockerfile`, `.version` und weiteren Pfaden
(`.github/workflows/docker.yml:7-24,29-46`).

Qualitäts-Gates im selben Workflow:

- **Biome:** beide Pakete vollständig mit `--error-on-warnings`; die
  Änderungen-Diff-Logik ist entfernt.
- **CodeQL:** Matrix `javascript`, `python`, `actions`, jeweils
  `build-mode: none`; der Autobuild-Schritt ist nicht mehr nötig.
- **Hadolint:** Version 2.15.1 mit SHA-256-Prüfsumme; `node_modules`,
  `coverage`, `dist` und `.git` werden nicht nach Dockerfiles durchsucht.
- **Dependency-Audit:** `scripts/ci/audit-dependencies.mjs` blockiert
  High/Critical und lässt Moderate/Low sichtbar; ein fehlender Audit-Report
  schlägt fail-closed fehl. `yarn audit --level high` allein reicht in Yarn 1
  nicht, weil der Exitcode auch niedrigere Severities enthält.
- **Coverage:** globale und per-Verzeichnis-Schwellen; Details unter
  [Tests](../testing/overview.md).

## Lokaler Build

```bash
docker build \
  --build-arg SHIELDPM_NGINX_IMAGE=ghcr.io/shedowe19/shieldpm-nginx@sha256:<digest> \
  -t shieldpm:local .
```

Die finale Stage benötigt die unveränderliche Nginx-Basis. Für einen reinen
Cache-Test der Backend-Stage genügt ein öffentlicher Dummy-Wert, weil die Stage
`SHIELDPM_NGINX_IMAGE` nicht verwendet.

## Versionierung

- Quelle der Wahrheit sind drei Dateien: `.version`, `backend/package.json`,
  `frontend/package.json` (`GEMINI.md:346-356`).
- `scripts/ci/check-app-version.mjs` blockiert Quality-Job und Docker-Build,
  wenn die drei Angaben auseinanderlaufen. Das Backend meldet die
  `package.json`-Version über `/api`.
- Die Docker-Workflows schreiben keine Version mehr in die Manifeste. Die
  früheren `sed`-Aufrufe suchten `"0.0.0"` und waren damit wirkungslos;
  `backend/.git-commit` bleibt als Commit-Marker für `update-shieldpm`.
- Vor dem Erhöhen wird der Umfang (Patch/Minor/Major) mit dem Nutzer geklärt.
- Danach alle drei Dateien ändern und den Commit taggen.
- Tags folgen `v*` (z. B. `v4.5.2`).

## Risiken und Stolperfallen

- **Arch-Tags:** Der Workflow verhindert, dass ein Lauf die Manifest-Tags eines
  anderen überschreibt (`concurrency: docker-publish-<ref>`).
- **Basis-Drift:** Ein neues Nginx-Modul erfordert eine Änderung in
  `shieldpm-nginx`; im Dockerfile allein passiert nichts.
- **Bundle-Budget:** Das Frontend hat ein komprimiertes Budget
  (`frontend/performance-budget.json`); neue große Abhängigkeiten brechen es.
  Baseline 2026-12-06: größter Chunk 119.897 Byte, gesamt 1.209.131 Byte, CSS
  16.837 Byte; Limits 126.000/1.250.000/17.500 Byte mit 3–5 % Reserve.
- **Artefakt-Pins:** Anubis/OAuth2-Version und -Digest nur gemeinsam in
  `rootfs/usr/local/bin/third-party-binaries.sh` ändern. Ein beweglicher
  Compose-Tag ist für Release-Deployments ungeeignet; dort
  `SHIELDPM_IMAGE_TAG` setzen.
- **Pfadfilter:** `docker.yml` filtert nur auf existierende Pfade; die früheren
  Einträge `global/certbot-dns-plugins.json` und `nginx-quic/**` wurden entfernt.
  Das Prüfwerkzeug kontrolliert das.

## Offene Fragen

- Keine offenen Fragen auf dieser Seite; der Pfadfilter-Punkt ist mit `T-003`
  erledigt (Prüfung 12 im Werkzeug).

## Verwandte Seiten

- [Laufzeit und Start](./runtime.md)
- [Konfiguration](./configuration.md)
- [Tests](../testing/overview.md)
- [Build (Tiefe)](../reference/entwicklung/build.md)
- [Deployment (Tiefe)](../reference/entwicklung/deployment.md)
