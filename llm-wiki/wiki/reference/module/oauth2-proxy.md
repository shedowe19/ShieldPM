# OAuth2-Proxy (SSO)

## Zweck

Integration mit [oauth2-proxy](https://github.com/oauth2-proxy/oauth2-proxy) für externes Single-Sign-On vor proxierten Diensten. Erlaubt es, geschützte Apps hinter einem zentralen Login-Provider (Google, GitHub, OIDC, Keycloak, Authentik, …) zu verbergen.

## Kontext

Während ShieldPM selbst per OIDC Login-fähig ist (siehe [Benutzer & Auth](./benutzer-auth.md)), nutzt OAuth2-Proxy die `auth_request`-Mechanik von Nginx, um Backend-Anwendungen vor unauthentifiziertem Zugriff zu schützen — ohne diese App-seitig zu modifizieren.

## Wichtige Dateien

- `backend/internal/oauth2-proxy.js` (~240 Zeilen) — Konfiguration und Lebenszyklus
- `backend/templates/_proxy_logic.conf` — `auth_request`-Direktiven für Proxy-Hosts
- `backend/migrations/*` — Felder für OAuth-Konfiguration in Proxy-Hosts/Settings
- `frontend/src/modals/AccessListSsoTab.tsx` — SSO-Konfiguration im Access-List-Dialog

## Verhalten

- ShieldPM startet/konfiguriert oauth2-proxy als verwalteten Subprozess pro verwendeter Access-List. Das Docker-Image enthält das Binary; der native Installer bietet dessen Installation optional an. Version 7.15.3 und die SHA-256-Digests für `amd64`/`arm64` stehen zentral in `rootfs/usr/local/bin/third-party-binaries.sh`; Dockerfile und Installer prüfen sie vor dem Entpacken.
- Pro Proxy-Host kann SSO aktiviert werden; Nginx prüft Cookies und weist anonyme Anfragen zur Login-Seite des Providers.
- Nach erfolgreicher Anmeldung liefert oauth2-proxy `X-Auth-Request-Email` und `X-Auth-Request-User` an den Nginx-Auth-Subrequest. Nginx übernimmt diese Werte und sendet an die Backend-Anwendung `X-Email` und `X-User` (zusätzlich `X-Groups`, `X-Preferred-Username` und `X-Access-Token`, sofern vorhanden).
- Die TOML-Konfiguration maskiert Zeichenketten und schreibt Listen als jeweils einen Array-Wert. Absolute Login-Weiterleitungen werden ausschließlich für Domains der zugeordneten, aktivierten Proxy-Hosts zugelassen; E-Mail-Domains sind davon unabhängig. Ohne solche Hosts ist die Weiterleitungsliste leer, statt den nicht ausgewerteten Nginx-Ausdruck `$host` zu enthalten.
- Konfigurationsdateien mit Client- und Cookie-Secrets erhalten Modus `0600`. Für `keycloak-oidc` wird wie für `oidc` die Issuer-URL geschrieben.
- Abstürze lösen maximal drei verzögerte Startversuche aus. Stoppen und Ersetzen eines Prozesses verwirft alte Startversuche; verspätete Exit-Ereignisse alter Prozesse können einen Ersatzprozess nicht aus der Verwaltung entfernen. Ein Stopp während asynchroner Vorbereitung verhindert dessen anschließenden Start.
- Konfigurationsschreibvorgänge und Starts werden pro Access-List nacheinander ausgeführt. Ein älterer Start kann deshalb keine bereits verwendete neuere Konfiguration überschreiben. Stoppen wartet außerdem auf den Prozess-Exit; nach fünf Sekunden folgt `SIGKILL`, und bei weiterhin fehlendem Exit wird kein Ersatz gestartet.
- Änderungen an Hostdomains, Aktivierung, Deaktivierung, Access-List-Zuordnung und Löschen aktualisieren die Weiterleitungsdomains. Ohne verbleibenden aktivierten Host wird der zugehörige Prozess beendet.
- Die Bereinigung beim Backendstart adressiert nur Prozesse mit der eigenen `--config=<DATA_PATH>/access/oauth2/<id>/oauth2-proxy.cfg`-Argumentzeile.

## Konfiguration

- Provider, Client-ID, Cookie-Secret etc. werden pro Access-List in `meta.oauth2_*` gespeichert.
- Geheime Werte (`oauth2_client_secret`, `oauth2_cookie_secret`) werden **nicht** im Wiki dokumentiert (siehe [Secrets & Sicherheit](../konfiguration/secrets-und-sicherheit.md)).
- Ist nur `oauth2_allowed_emails` gesetzt, wird die Domainliste nicht automatisch auf `*` erweitert. Eine ausdrücklich konfigurierte Domainliste gilt zusätzlich zur Datei mit erlaubten E-Mail-Adressen.

### Regressionstests

`backend/test/internal/oauth2-proxy.spec.js` prüft TOML-Maskierung, mehrere Weiterleitungsdomains, Keycloak-Issuer, Dateirechte, verworfene Wiederholungen und konkurrierende Prozessereignisse mit simulierten Subprozessen.

### Unterstützte Provider

In `frontend/src/modals/AccessListModal.tsx` als Auswahl-Optionen verdrahtet, in der oauth2-proxy-Konfiguration als `provider = "<wert>"` gesetzt:

| Wert            | Anzeige        | Hinweis                                |
| --------------- | -------------- | -------------------------------------- |
| `google`        | Google         | Standard, falls `oauth2_provider` leer |
| `github`        | GitHub         |                                        |
| `oidc`          | OpenID Connect | benötigt `oauth2_oidc_issuer_url`      |
| `gitlab`        | GitLab         |                                        |
| `azure`         | Azure          |                                        |
| `keycloak-oidc` | Keycloak       |                                        |

Authentik kann entweder als eigener Auth-Typ `AUTHENTIK_PROXY` (Feld `authentik_host`, Forward-Auth-Modus) **oder** als generischer OIDC-Provider (`oidc`) im verwalteten oauth2-proxy verwendet werden. Die OAuth2-Proxy-Auswahl enthält keinen separaten Providerwert `authentik`.

### Beispiel: Authentik als Forward Auth

1. In Authentik einen **Proxy-Provider** (Modus *Forward auth (single application)*), eine **Application** und einen **Outpost** anlegen und die Application dem Outpost zuweisen.
2. In ShieldPM unter **Access Lists → SSO** den Auth-Typ **Authentik Proxy (Forward Auth)** wählen und als **Authentik Host URL** den Ursprung der Authentik-Instanz eintragen, z. B. `https://auth.example.com` (ohne Pfad und ohne abschließenden Slash).
3. Die Access List dem Proxy-Host zuweisen und speichern. ShieldPM rendert dann `auth_request /outpost.goauthentik.io/auth/nginx;`, `proxy_pass <authentik_host>/outpost.goauthentik.io;` und die Sign-in-Location `@goauthentik_proxy_signin` (`backend/templates/_proxy_logic.conf:223-236,412-427`).
4. Testen: Eine anonyme Anfrage wird zum Authentik-Login umgeleitet; nach der Anmeldung erreichen die `X-Authentik-*`-Header den Upstream.

ShieldPM speichert nur die Host-URL; Client-ID und Secret bleiben in Authentik. Der generische OIDC-Provider (`oidc`) bleibt die Alternative, wenn Authentik als normaler OIDC-IdP eingebunden werden soll. Felder und Validierung: `meta.authentik_host` in `backend/internal/access-list.js:67-75`, UI in `frontend/src/modals/AccessListSsoTab.tsx`.

## Abhängigkeiten

- `internal/nginx.js` — Reload nach Konfigurationsänderung
- `internal/proxy-host.js` — Lebenszyklus bei Hoständerungen
- `internal/audit-log.js` — Protokollierung

## Offene Fragen

Siehe zentrale Sammelseite [Offene Fragen](../offene-fragen.md).

## Verwandte Seiten

- [Benutzer & Auth](./benutzer-auth.md)
- [Proxy-Host](./proxy-host.md)
- [Secrets & Sicherheit](../konfiguration/secrets-und-sicherheit.md)
- [Modulübersicht](./README.md)

## Zusätzliche Lebenszyklusabsicherung

Auch ein expliziter `stop()` läuft in derselben Liste-Warteschlange wie `start()`. Ein unmittelbar folgender Start wartet auf das Ende des bisherigen Socketbesitzers. Beim Backendstart zählen ausschließlich aktivierte Hosts. Bestehende Dateien mit erlaubten E-Mail-Adressen werden ebenfalls auf `0600` gesetzt. Präfixe ohne abschließenden Slash werden in Nginx und OAuth2-Proxy einheitlich ergänzt.
