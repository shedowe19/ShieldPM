# ADR: Supply-Chain-Pinning und Secret-Hygiene in API-Antworten

Status: active
Last verified: 2026-12-06
Confidence: high

## Zweck

Diese Entscheidung hält Paket 10 fest: Abhängigkeiten werden auf gepatchte
Versionen gehoben statt nur berichtet, Download-Artefakte tragen geprüfte
SHA-256-Digests, Provider-Schlüssel verlassen die Settings-API nur maskiert,
und Repository-URLs sind keine Credential-Speicher. Zusätzlich blockiert keine
Seiten-Exit-Animation mehr die Navigation, und das Bundle-Budget hat wieder
echte Aussagekraft.

## Kontext

- **SEC-08:** `minimatch@11.0.4` über `archiver > readdir-glob` war von einem
  High-Advisory betroffen; `get-uri` löste `basic-ftp@6.2.2` auf, obwohl 6.2.4
  die MLSD-`__proto__`-DoS-Lücke schließt. Der Quality-Job auditierte nur
  beratend (`continue-on-error`), die Caddy-Bühne nutzte `caddy:2.11.4` ohne
  Digest, und Anubis/OAuth2 wurden ohne Prüfsumme entpackt.
- **SEC-09:** `GET /api/ai/config` entschlüsselte den Provider-Key und schickte
  ihn an den Browser; die Settings-API maskiert vergleichbare Secrets bereits
  über `redactSetting`.
- **SEC-10:** `git-status` und Audit-Metadaten gaben `git_repo_url` unverändert
  aus, obwohl `redactRepositoryUrl` für Host-Antworten existierte. Eingebettete
  PATs in Userinfo oder Query konnten so in HAR-Dateien und Audit-Ansichten
  landen.
- **P-11:** `AnimatePresence mode="wait"` hielt jede Route für die 300-ms-
  Exit-Animation der alten Seite zurück.
- **P-12:** Das CSS-Budget lag mit 16.852 von 17.000 Bytes knapp unter der
  Grenze; das Largest-Chunk-Limit von 299.000 Bytes konnte den tatsächlichen
  Largest Chunk (rund 120.000 Bytes) nie erreichen.

## Entscheidung

1. **Advisories schließen statt berichten:** `minimatch` wird auf `11.0.10`
   und `happy-dom/ws` auf `8.23.1` gepinnt; die veraltete `basic-ftp`-Resolution
   entfällt, sodass `get-uri` die bereits direkte `6.2.6` erhält.
2. **High/Critical blockieren:** `scripts/ci/audit-dependencies.mjs` parst den
   NDJSON-Audit und schlägt nur bei High/Critical fehl. Moderate/Low bleiben
   sichtbar, blockieren aber keinen Build; ein fehlender Audit-Report schlägt
   fail-closed fehl. `yarn audit --level high` allein genügt nicht, weil Yarn 1
   auch bei niedrigeren Severities mit einem Bitmask-Exitcode endet.
3. **Artefakte pinnen:** Caddy 2.11.4 wird über den Multiarch-Manifest-Digest
   bezogen. Anubis 1.27.0 und OAuth2-Proxy 7.15.3 liegen mit ihren SHA-256-
   Digests in `rootfs/usr/local/bin/third-party-binaries.sh`; Dockerfile und
   nativer Installer beziehen Version und Prüfsumme aus dieser einen Quelle.
   Unbekannte Architektur oder fehlende Prüfsumme bricht ab.
4. **Compose-Tags bleiben überschreibbar:** `compose.yaml` und
   `compose.easy.yaml` folgen auf `develop` bewusst `:develop`; Release-Nutzer
   setzen `SHIELDPM_IMAGE_TAG=v<version>`. Das Demo-Compose nutzt bewusst
   `:latest`, erlaubt aber denselben Override.
5. **Secrets nur maskiert:** `internalAi.getConfig` nutzt die bestehende
   Settings-Projektion (Maske `********` im Feld `api_key`, dazu `api_key_configured`), und
   `setConfig` gibt nie den neu eingegebenen Schlüssel zurück. Ein Modell-
   Refresh mit der Maske löst serverseitig den gespeicherten Schlüssel auf.
6. **Repository-URLs sind Locatoren:** `getStatus` und `auditSync` rufen
   `redactRepositoryUrl` auf; `validateGitRepositoryUrl` weist neue URLs mit
   Userinfo oder Query-Token ab und verweist auf `git_credentials`.
7. **Navigation mountet sofort:** `AnimatePresence mode="wait"` und die
   Exit-Variante entfallen; die neue Seite wird sofort gemountet und blendet
   nur noch ein. Fokus- und Titelverhalten bleiben unverändert.
8. **Budget mit Evidenz:** Das größte JS-Chunk-Limit sinkt auf 126.000 Bytes,
   das Gesamt-JS-Limit auf 1.250.000 Bytes; das CSS-Limit steigt auf 17.500
   Bytes, weil der gemessene Tailwind-Unterbau nach Ausschluss der Testquellen
   16.837 Bytes beträgt und keine ungenutzten Utilities mehr enthält.

## Alternativen

- **Nur Moderate advisories dokumentieren:** hätte die High-Lücke offen
  gelassen; verworfen.
- **`yarn audit --level high` mit `continue-on-error` belassen:** macht den
  Gate wirkungslos; verworfen.
- **Prüfsummen nur im Dockerfile:** der native Installer hätte weiter
  ungeprüfte Archive entpackt; verworfen zugunsten einer gemeinsamen Quelle.
- **PATs beim Speichern still entfernen:** hätte bestehende Deployments ohne
  verständliche Fehlermeldung gebrochen; verworfen zugunsten einer klaren
  Validierung.
- **CSS-Budget ohne Messung anheben:** verworfen; die 16.837 Bytes sind nach
  Ausschluss der Test-Globs gemessen und die verbleibenden Selektoren werden
  von Produktionskomponenten verwendet.

## Konsequenzen

- Release-Reviews müssen die Version-und-Digest-Paare gemeinsam ändern.
- Ein Provider-Key kann nur noch durch ein neues Formularfeld ersetzt, nicht
  mehr aus der API zurückgelesen werden.
- Bestehende Hosts mit PAT in `git_repo_url` werden in Status und Audit
  redigiert; ein erneutes Speichern der URL verlangt `git_credentials`.
- Das Audit-Gate blockiert künftig neue High/Critical-Funde, ohne die
  bestehenden Moderate-Funde zu verschweigen.

## Offene Fragen

- TODO: Ob der native Installer zusätzlich die vorhandenen Anubis-`.asc`-
  Signaturen prüft, sobald upstream einen stabilen öffentlichen Signaturschlüssel
  dokumentiert. Die SHA-256-Pins sind unabhängig davon wirksam.

## Verwandte Seiten

- [Entscheidungen](./README.md)
- [Sicherheit](../security/overview.md)
- [Build und Release](../infrastructure/build-and-release.md)
- [Frontend](../frontend/overview.md)
- [Index](../index.md)
