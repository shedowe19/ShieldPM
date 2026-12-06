# Configuration

ShieldPM is configured via **Environment Variables**. No config file editing is required for basic setup — just set the variables and restart.

- **Docker:** Set them in `compose.yaml` under the configured service's `environment:` (`shieldpm` in the main repository samples, `app` in `docker-compose.demo.yaml`). The main samples use host networking; the demo and other bridge deployments must publish the required ports, including `443/udp` for HTTP/3.
- **Native / LXC:** Edit the file `/data/.env`.

Set `TZ` to a valid timezone; startup validation rejects a missing or invalid value. At container startup, `/data/.env` is sourced after the Compose environment. If the same variable is set in both places, the value in `/data/.env` takes precedence. Keep each setting in one place to avoid surprises.

---

## 🌍 General Settings

| Variable      | Description                                                                                     | Default                               |
| :------------ | :---------------------------------------------------------------------------------------------- | :------------------------------------ |
| `TZ`          | Required valid timezone ([List](https://en.wikipedia.org/wiki/List_of_tz_database_time_zones))  | Required                              |
| `PUID`        | User ID for file ownership                                                                      | `0`                                   |
| `PGID`        | Group ID for file ownership                                                                     | `0`                                   |
| `CSRF_SECRET` | Secret for CSRF token generation; set a stable random value to retain sessions across restarts. | Random on each backend start if unset |

## 🌐 Network & Ports

| Variable                | Description                                          | Default |
| :---------------------- | :--------------------------------------------------- | :------ |
| `NPM_PORT`              | Port for the Admin Web UI                            | `81`    |
| `HTTP_PORT`             | Port for HTTP traffic (public)                       | `80`    |
| `HTTPS_PORT`            | Port for HTTPS traffic (public)                      | `443`   |
| `GOA_PORT`              | Port for GoAccess Analytics Dashboard                | `91`    |
| `DISABLE_HTTP`          | Disable HTTP listener entirely (HTTPS only)          | `false` |
| `DISABLE_H3_QUIC`       | Disable HTTP/3 (QUIC) support                        | `false` |
| `HTTP3_ALT_SVC_PORT`    | Port advertised in the `Alt-Svc` header for HTTP/3   | `443`   |
| `LISTEN_PROXY_PROTOCOL` | Enable HAProxy PROXY protocol support on port 80/443 | `false` |

### IP Binding

Use these to restrict which IP addresses ShieldPM listens on:

| Variable               | Description                                  | Default         |
| :--------------------- | :------------------------------------------- | :-------------- |
| `IPV4_BINDING`         | Bind HTTP/HTTPS to a specific IPv4 address   | `0.0.0.0` (all) |
| `NPM_IPV4_BINDING`     | Bind the Admin UI to an IPv4 address         | `0.0.0.0` (all) |
| `GOA_IPV4_BINDING`     | Bind GoAccess to an IPv4 address             | `0.0.0.0` (all) |
| `IPV6_BINDING`         | Bind HTTP/HTTPS to a specific IPv6 address   | `[::]` (all)    |
| `NPM_IPV6_BINDING`     | Bind the Admin UI to an IPv6 address         | `[::]` (all)    |
| `GOA_IPV6_BINDING`     | Bind GoAccess to an IPv6 address             | `[::]` (all)    |
| `DISABLE_IPV6`         | Completely disable IPv6 listeners            | `false`         |
| `NPM_LISTEN_LOCALHOST` | Bind Admin UI to localhost only (127.0.0.1)  | `false`         |
| `GOA_LISTEN_LOCALHOST` | Bind Analytics to localhost only (127.0.0.1) | `false`         |

> [!TIP]
> Set `NPM_LISTEN_LOCALHOST=true` if you access the Admin UI through a reverse proxy or tunnel. This prevents direct access via port 81 from the network.

### Proxy Trust

Client IPs drive audit records, login throttling and firewall decisions. Only enable proxy trust when ShieldPM is reached through a reverse proxy you control.

| Variable            | Description                                                                                                                                                                                               | Default                          |
| :------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------- |
| `TRUST_PROXY`       | Trust `X-Forwarded-For` from the listed proxies. Unset/`true`/`1` uses the conservative named ranges; `false`/`off` disables trust; a numeric hop count above `1` is accepted.                            | loopback, linklocal, uniquelocal |
| `TRUST_PROXY_CIDRS` | Comma-separated IPs/CIDRs, or the named ranges `loopback`, `linklocal`, `uniquelocal`. Takes precedence over `TRUST_PROXY` unless `TRUST_PROXY` explicitly disables trust. Invalid entries abort startup. | —                                |

> [!WARNING]
> Never set `TRUST_PROXY=true` on a directly reachable instance: it makes `X-Forwarded-For` spoofable and defeats login throttling. Configure only the exact proxy networks with `TRUST_PROXY_CIDRS`.

---

## 💾 Database Configuration

ShieldPM supports **three database backends**. SQLite is the default and works out of the box.

### SQLite (Default — No Configuration Required)

Data is stored in `/data/shieldpm/database.sqlite`. Best for small to medium installations. A legacy `/data/database.sqlite` is migrated on startup.

### MySQL / MariaDB

| Variable                           | Description                                              | Default |
| :--------------------------------- | :------------------------------------------------------- | :------ |
| `DB_MYSQL_HOST`                    | Database hostname or IP                                  | —       |
| `DB_MYSQL_PORT`                    | Database port                                            | `3306`  |
| `DB_MYSQL_USER`                    | Database username                                        | —       |
| `DB_MYSQL_PASSWORD`                | Database password                                        | —       |
| `DB_MYSQL_NAME`                    | Database name                                            | —       |
| `DB_MYSQL_SSL`                     | Use SSL for the connection                               | `false` |
| `DB_MYSQL_SSL_REJECT_UNAUTHORIZED` | Reject untrusted server certificates when SSL is enabled | `true`  |
| `DB_MYSQL_SSL_VERIFY_IDENTITY`     | Verify server identity when SSL is enabled               | `true`  |

### PostgreSQL

| Variable               | Description             | Default |
| :--------------------- | :---------------------- | :------ |
| `DB_POSTGRES_HOST`     | Database hostname or IP | —       |
| `DB_POSTGRES_PORT`     | Database port           | `5432`  |
| `DB_POSTGRES_USER`     | Database username       | —       |
| `DB_POSTGRES_PASSWORD` | Database password       | —       |
| `DB_POSTGRES_NAME`     | Database name           | —       |

### 🔄 Database Migrations

ShieldPM runs schema migrations for the **selected** database on startup. When you switch from SQLite to an empty MySQL/MariaDB or PostgreSQL database, it can import the existing `/data/shieldpm/database.sqlite` data automatically. The source SQLite file is **preserved** for recovery; it is not renamed to `.migrated`. Bring an older SQLite installation up to the current ShieldPM schema first, then configure the external database. An external database that already contains users is left unchanged. Back up both stores before switching; migration between MySQL and PostgreSQL is not automatic. A legacy SQLite file at `/data/database.sqlite` is moved into `/data/shieldpm/` during startup.

### Instance Backup Limit

| Variable           | Description                                                                                                                         | Default                |
| :----------------- | :---------------------------------------------------------------------------------------------------------------------------------- | :--------------------- |
| `BACKUP_MAX_BYTES` | Maximum size of an instance archive and its extracted stream, in bytes; values below 1 GiB use 1 GiB, values above 1 TiB use 1 TiB. | `68719476736` (64 GiB) |

The limit applies to created and uploaded archives. Plan additional free space for verification (at least three times the declared file sizes plus 64 MiB).

---

## 🔐 SSL & ACME (Let's Encrypt)

| Variable                 | Description                                                                                               | Default                  |
| :----------------------- | :-------------------------------------------------------------------------------------------------------- | :----------------------- |
| `ACME_EMAIL`             | ACME registration email; recommended for Let's Encrypt and required for ZeroSSL/Google Public CA with EAB | —                        |
| `ACME_SERVER`            | Custom ACME server URL                                                                                    | Let's Encrypt Production |
| `ACME_EAB_KID`           | External Account Binding Key ID                                                                           | —                        |
| `ACME_EAB_HMAC_KEY`      | External Account Binding HMAC Key                                                                         | —                        |
| `ACME_MUST_STAPLE`       | Enable OCSP Must-Staple extension                                                                         | `false`                  |
| `ACME_OCSP_STAPLING`     | Enable OCSP Stapling                                                                                      | `false`                  |
| `ACME_PROFILE`           | Optional ACME profile name                                                                                | `none`                   |
| `ACME_KEY_TYPE`          | Key type: `rsa` or `ecdsa`                                                                                | `ecdsa`                  |
| `ACME_SERVER_TLS_VERIFY` | Verify the ACME server TLS certificate                                                                    | `true`                   |
| `CUSTOM_OCSP_STAPLING`   | Enable OCSP Stapling for custom certificates                                                              | `false`                  |
| `DEFAULT_CERT_ID`        | Default certificate ID for otherwise unmatched hosts (`0` uses the dummy certificate)                     | `0`                      |
| `CRT`                    | Hours between certificate renewal checks                                                                  | `23`                     |

> [!WARNING]
> Set `ACME_EMAIL` for account notices and to use providers that require it. For Let's Encrypt, the runtime can register without an email; ZeroSSL requires one, and EAB settings must include an email.

---

## 📊 Analytics & Logging

| Variable              | Description                                                                     | Default            |
| :-------------------- | :------------------------------------------------------------------------------ | :----------------- |
| `GOA`                 | Enable GoAccess Analytics dashboard (port `GOA_PORT`); also enables `LOGROTATE` | `false`            |
| `GOACLA`              | Custom GoAccess command-line arguments                                          | See `.env` example |
| `LOGROTATE`           | Enable log rotation (daily and at a 100 MB size ceiling)                        | `true`             |
| `LOGROTATIONS`        | Number of rotated log files to keep                                             | `3`                |
| `NGINX_LOG_NOT_FOUND` | Log 404 errors to the container log                                             | `false`            |

---

## ⚙️ Advanced Nginx

| Variable                        | Description                                                                              | Default              |
| :------------------------------ | :--------------------------------------------------------------------------------------- | :------------------- |
| `NGINX_WORKER_PROCESSES`        | Number of Nginx worker processes                                                         | `auto` (= CPU cores) |
| `NGINX_WORKER_CONNECTIONS`      | Max connections per worker                                                               | `512`                |
| `NGINX_QUIC_BPF`                | Enable BPF for QUIC (requires privileged)                                                | `false`              |
| `NGINX_DISABLE_PROXY_BUFFERING` | Disable proxy buffering globally                                                         | `false`              |
| `NGINX_404_REDIRECT`            | Redirect 404 hosts to the default site                                                   | `false`              |
| `NGINX_HSTS_SUBDOMAINS`         | Include subdomains in HSTS header when enabled                                           | `true`               |
| `X_FRAME_OPTIONS`               | X-Frame-Options header value                                                             | `sameorigin`         |
| `DISABLE_NGINX_BEAUTIFIER`      | Legacy ignored setting; generated Nginx configuration is always preserved unchanged      | ignored              |
| `FULLCLEAN`                     | Remove selected unused runtime/log data during startup; it does not rebuild host configs | `false`              |
| `REGENERATE_ALL`                | Remove generated host `.conf` files during startup so the backend can regenerate them    | `false`              |
| `SKIP_IP_RANGES`                | Skip fetching real IP ranges (Cloudflare, etc.)                                          | `true`               |
| `IPRT`                          | Multiplier for the 6-hour Cloudflare IP-range refresh interval when fetching is enabled  | `1`                  |

---

## 🐘 PHP

| Variable     | Description                                                  | Default |
| :----------- | :----------------------------------------------------------- | :------ |
| `PHP82`      | Enable PHP 8.2 FPM                                           | `false` |
| `PHP82_APKS` | Additional PHP 8.2 packages                                  | —       |
| `PHP83`      | Enable PHP 8.3 FPM                                           | `false` |
| `PHP83_APKS` | Additional PHP 8.3 packages                                  | —       |
| `PHP84`      | Enable PHP 8.4 FPM                                           | `false` |
| `PHP84_APKS` | Additional PHP 8.4 packages                                  | —       |
| `PHP_APKS`   | Shared optional packages when any PHP-FPM version is enabled | —       |

> [!TIP]
> See the [PHP Hosting](PHP-Hosting) wiki page for a complete guide on hosting PHP applications.

---

## 🧩 Module Loading

`GEOIP_AUTO_UPDATE` defaults to `true`: every startup prepares the latest Country, City, and ASN databases before services start, independently of module loading. Set it to `false` for offline or custom databases. See [GeoIP setup](./Analytics.md#enabling-geoip-country-statistics).

| Variable                                  | Description                              | Default |
| :---------------------------------------- | :--------------------------------------- | :------ |
| `GEOIP_AUTO_UPDATE`                       | Prepare Country/City/ASN data at startup | `true`  |
| `NGINX_LOAD_OPENAPPSEC_ATTACHMENT_MODULE` | Load OpenAppSec WAF module               | `false` |
| `NGINX_LOAD_GEOIP2_MODULE`                | Load GeoIP2 module                       | `false` |
| `NGINX_LOAD_NJS_MODULE`                   | Load Nginx JavaScript (njs) module       | `false` |
| `NGINX_LOAD_NTLM_MODULE`                  | Load NTLM authentication module          | `false` |
| `NGINX_LOAD_VHOST_TRAFFIC_STATUS_MODULE`  | Load virtual host traffic status module  | `false` |

---

## 🚀 Initialization

| Variable                 | Description                                                                             | Default           |
| :----------------------- | :-------------------------------------------------------------------------------------- | :---------------- |
| `INITIAL_ADMIN_EMAIL`    | With `INITIAL_ADMIN_PASSWORD`, create the first admin instead of using the Setup Wizard | —                 |
| `INITIAL_ADMIN_PASSWORD` | With `INITIAL_ADMIN_EMAIL`, password for the first admin; both values are required      | —                 |
| `INITIAL_DEFAULT_PAGE`   | Default page for undefined hostnames (`444` = close connection)                         | `congratulations` |
| `ENABLE_PRERUN`          | Run executable `*.sh` scripts from `/data/prerun/` before startup                       | `false`           |

---

## 🐳 Docker-Specific

| Variable         | Description                                                  | Default |
| :--------------- | :----------------------------------------------------------- | :------ |
| `DOCKER_HOSTS`   | Additional Docker hosts for Auto-Discovery (comma-separated) | —       |
| `TOR_ENABLED`    | Enable the Tor daemon for Onion Services                     | `true`  |
| `ANUBIS_ENABLED` | Enable the Anubis AI Firewall                                | `true`  |

---

[🏠 Home](Home) | [🐞 Report a Bug](https://github.com/shedowe19/ShieldPM/issues)
