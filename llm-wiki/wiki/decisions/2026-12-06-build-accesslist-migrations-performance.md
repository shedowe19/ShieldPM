# ADR: Build-, Access-List- und Migrations-Performance (P-08, P-04, P-13)

Status: active
Last verified: 2026-12-06
Confidence: high

## Zweck

Diese Entscheidung hält drei Performance-Verträge aus Paket 6 fest: die
Docker-Layer-Reihenfolge, die paginierte Access-List-Übersicht und die
beschleunigten Upgrade-Migrationen.

## Kontext

- **P-08:** Die Backend-Stage kopierte `backend/` vor `yarn install`. Jede
  Codeänderung invalidierte damit den Dependency-Layer.
- **P-04:** `GET /api/nginx/access-lists` expandierte auf Wunsch von Frontend
  und API-Nutzern alle `items` und `clients`. Ein Fixture mit 100 Listen und
  1.000 Clients je Liste lieferte 16,3 MiB kompaktes JSON (mit hübscher
  Ausgabe bis ~25 MiB) und brauchte 238 ms im Service.
- **P-13:** Die Passwortmigration hasht Klartext sequenziell mit
  bcrypt-Kostenfaktor 13. Ein Fixture mit 500 Passwörtern brauchte 196.097 ms.
  Die Claim-Migration fügte 10.000 Domains einzeln ein und war nicht
  wiederholbar (447 ms, zweiter Lauf scheiterte an `create table`).

## Entscheidung

1. **P-08:** Node-/apt-Ebene, native Build-Werkzeuge, gepinnte
   Anubis-/OAuth2-Downloads, `yarn install` und der Quellcode liegen in
   getrennten Layern. `package.json`, `yarn.lock` und `.yarnrc.yml` werden vor
   dem Install kopiert; der Backend-Quellcode folgt zuletzt. `.dockerignore`
   hält Tests, E2E-Artefakte und Coverage aus dem Kontext.
2. **P-04:** Pagination ist opt-in über `page`/`limit`. Ohne Parameter bleibt
   die Antwort das bisherige Array. Mit Parametern lautet der Vertrag
   `{ items, pagination: { limit, page, totalItems, totalPages } }`; `limit`
   defaultet auf 50 und ist auf 100 begrenzt. Sortiert wird stabil nach Name und
   ID. `auth_count`, `client_count` und `proxy_host_count` kommen aus
   korrelierten Subqueries, gestützt durch drei neue Indizes. Das Frontend lädt
   nur `owner` und zeigt die Zähler sowie Seitensteuerung.
3. **P-13:** Die Passwortmigration liest in 200er-Blöcken und hasht über einen
   auf acht Worker begrenzten Pool weiterhin mit Kostenfaktor 13. Die
   Claim-Migration schreibt 200er-Chunks mit `ON CONFLICT DO NOTHING`, prüft
   vorhandene Tabellen und protokolliert Fortschritt. Beide Migrationen sind
   wiederholbar.

## Alternativen

- **Access-List immer paginieren:** hätte bestehende API-Nutzer mit einem
  Objekt statt Array gebrochen; verworfen.
- **bcrypt-Kosten senken:** wäre eine Sicherheitsabschwächung; verworfen.
- **Native bcrypt-Abhängigkeit:** neuer Build-/Supply-Chain-Pfad ohne Not; die
  Worker-Lösung nutzt das vorhandene `bcryptjs`.
- **Claim-Einfügung unverändert lassen:** 447 ms bei 10.000 Domains sind kein
  Minutenblocker, aber Chunking und Idempotenz kosten wenig und schützen
  größere Bestände.

## Konsequenzen

- Reine Backend-Codeänderungen bauen nur den letzten `COPY`-Layer neu; ein
  Lockfile-Update invalidiert weiterhin den Install-Layer.
- Legacy-Clients erhalten zusätzliche Zähler, aber keine geänderte Struktur.
  Paginierte Clients müssen `items` statt der Wurzel lesen.
- Der bcrypt-Worker-Pool verbraucht während des Upgrades kurzzeitig bis zu acht
  CPU-Kerne. `SHIELDPM_BCRYPT_WORKERS` kann ihn kleiner halten; der
  Kostenfaktor bleibt unverändert.
- Die Claim-Migration vertraut auf `ON CONFLICT`-Unterstützung der drei
  unterstützten Engines (Knex: PostgreSQL, MySQL/MariaDB, SQLite).

## Belege

- Branch `fix/build-accesslist-migrations`, Basis `56ce4b9a`.
- Messungen: `BUILD-ACCESSLIST-MIGRATIONS.md` im Arbeitsverzeichnis.
- Tests: `access-list-pagination.spec.js`,
  `access-lists-route-pagination.spec.js`,
  `access-list-pagination-contract.spec.js`,
  `access-list-id-indexes.spec.js`, `hash-access-list-passwords.spec.js`,
  `host-domain-claims.spec.js`, `docker-cache-layout.spec.js`,
  `TableWrapper.pagination.test.tsx`.

## Verwandte Seiten

- [Access-Lists](../reference/module/access-lists.md)
- [Migrationen](../data/migrations.md)
- [Build und Release](../infrastructure/build-and-release.md)
- [ADR-Index](./README.md)
