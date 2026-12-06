#!/bin/bash
set -eo pipefail

# ShieldPM Generic Installer (Linux AMD64/ARM64)
# (c) 2026 Shedowe
#
# This script is bundled with the shieldpm-install-linux-*.tar.gz package.
# The tarball already contains pre-built binaries from the nginx-binaries release.

echo "=== ShieldPM Installer ==="

if [ "$EUID" -ne 0 ]; then
  echo "Please run as root"
  exit 1
fi

# Resolve the release payload beside this script, independently of the caller's
# working directory. Reject an incomplete/source checkout before changing apt.
INSTALL_SOURCE_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
for required_file in app/package.json html/frontend/index.html usr/local/nginx/sbin/nginx rootfs/usr/local/bin/start.sh rootfs/usr/local/bin/update-geoip.py rootfs/usr/local/bin/third-party-binaries.sh; do
    if [ ! -f "$INSTALL_SOURCE_DIR/$required_file" ]; then
        echo "ERROR: Incomplete native installer package: missing $required_file." >&2
        echo "Extract the full shieldpm-install-linux archive before running install.sh." >&2
        exit 1
    fi
done
cd "$INSTALL_SOURCE_DIR"

# Third-party versions and their reviewed SHA-256 digests live in one manifest
# shared with the Dockerfile. Unknown artifacts or architectures fail closed.
. "$INSTALL_SOURCE_DIR/rootfs/usr/local/bin/third-party-binaries.sh"

# Clearing application directories must never remove the unpacked payload itself.
case "$INSTALL_SOURCE_DIR/" in
    /app/*|/html/frontend/*)
        echo "ERROR: Extract the installer outside /app and /html/frontend." >&2
        exit 1
        ;;
esac

# This is the same lock as the standalone updater. Keep its inode between runs.
MAINTENANCE_LOCK_DIR=/run/shieldpm-maintenance
if ! command -v flock >/dev/null 2>&1; then
    echo "ShieldPM maintenance requires flock from util-linux." >&2
    exit 1
fi
if [ -L "$MAINTENANCE_LOCK_DIR" ]; then
    echo "Unsafe ShieldPM maintenance lock directory." >&2
    exit 1
fi
install -d -o 0 -g 0 -m 700 "$MAINTENANCE_LOCK_DIR"
MAINTENANCE_LOCK="$MAINTENANCE_LOCK_DIR/operation.lock"
if ! [[ /proc/$$/fd/9 -ef "$MAINTENANCE_LOCK" ]]; then
    exec 9>"$MAINTENANCE_LOCK"
fi
if ! flock -n 9; then
    echo "Another ShieldPM install or update is already running." >&2
    exit 1
fi

INSTALL_TMP_DIR=$(mktemp -d /tmp/shieldpm-install.XXXXXX)
INSTALL_ROLLBACK=false
INSTALL_MIGRATIONS_STARTED=false
INSTALL_SERVICE_WAS_RUNNING=false
INSTALL_BACKEND_DIR=/app
INSTALL_FRONTEND_DIR=/html/frontend

# Third-party installers run as root. Pin the scripts to reviewed hashes; an
# upstream change fails closed until the constant (or environment override) is
# updated and reviewed.
CROWDSEC_INSTALL_URL="${CROWDSEC_INSTALL_URL:-https://install.crowdsec.net}"
CROWDSEC_INSTALL_SHA256="${CROWDSEC_INSTALL_SHA256:-b0fb116217e1aa4c2fb09fe3b887615a80c17ca7b80253e56df176dc9d555591}"
OPENAPPSEC_INSTALL_URL="${OPENAPPSEC_INSTALL_URL:-https://downloads.openappsec.io/open-appsec-install}"
OPENAPPSEC_INSTALL_SHA256="${OPENAPPSEC_INSTALL_SHA256:-f624957050d133171f25197f94e495ef34322e883b8609080d5b67b41b7322ed}"

verify_sha256() {
    local file=$1 expected=$2 label=$3 actual
    if [ ! -s "$file" ]; then
        echo "ERROR: $label download is empty." >&2
        return 1
    fi
    actual=$(sha256sum "$file" | awk '{print $1}' | tr 'A-F' 'a-f')
    if [ "$actual" != "$(printf '%s' "$expected" | tr 'A-F' 'a-f')" ]; then
        echo "ERROR: $label SHA-256 mismatch (expected $expected, got $actual)." >&2
        rm -f "$file"
        return 1
    fi
    echo "  > Verified $label SHA-256."
}

confirm_database_recovery_checkpoint() {
    local data_path="${DATA_PATH:-/data}"
    local sqlite_source="$data_path/shieldpm/database.sqlite"
    local checkpoint_dir=/var/backups/shieldpm
    local checkpoint
    checkpoint="$checkpoint_dir/database-backup-$(date +%Y%m%dT%H%M%S).sqlite"
    local external_database=false
    local reply

    if grep -qsE '^[[:space:]]*(export[[:space:]]+)?DB_(MYSQL|POSTGRES)_HOST=' "$data_path/.env"; then
        external_database=true
    elif [ -f "$data_path/shieldpm/default.json" ] && DATA_PATH="$data_path" node --input-type=module -e '
        import fs from "node:fs";
        const engine = JSON.parse(fs.readFileSync(process.env.DATA_PATH + "/shieldpm/default.json", "utf8"))?.database?.engine;
        process.exit(["mysql", "mysql2", "pg"].includes(engine) ? 0 : 1);
    '; then
        external_database=true
    fi

    install -d -o 0 -g 0 -m 700 "$checkpoint_dir" || return 1
    if [ "$external_database" = true ]; then
        echo "    ! An external database backup is required before migrations run."
        read -r -p "    ? Confirm a current external database backup exists [y/N] " -n 1 reply || reply=""
        echo ""
        if [[ ! $reply =~ ^[Yy]$ ]]; then
            echo "    ! Installation aborted before replacing application files." >&2
            return 1
        fi
        printf 'database_kind=external\nbackup_confirmed_at=%s\n' "$(date -Is)" > "$checkpoint_dir/checkpoint.txt"
        echo "    - External database backup checkpoint recorded."
        return 0
    fi

    if [ -s "$sqlite_source" ]; then
        if ! python3 - "$sqlite_source" "$checkpoint" <<'PY'
import sqlite3
import sys
from pathlib import Path

source_path, target_path = sys.argv[1:]
source = sqlite3.connect(f"{Path(source_path).resolve().as_uri()}?mode=ro", uri=True)
target = sqlite3.connect(target_path)
try:
    source.backup(target)
finally:
    target.close()
    source.close()
PY
        then
            echo "    ! SQLite recovery snapshot failed; no application files were replaced." >&2
            return 1
        fi
        chmod 600 "$checkpoint"
        printf 'database_kind=sqlite\nsnapshot=%s\ncreated_at=%s\n' "$checkpoint" "$(date -Is)" > "$checkpoint_dir/checkpoint.txt"
        echo "    - SQLite recovery snapshot created at $checkpoint."
        return 0
    fi

    printf 'database_kind=none\ncreated_at=%s\n' "$(date -Is)" > "$checkpoint_dir/checkpoint.txt"
    echo "    - No local database snapshot was required."
}

backup_install_directory() {
    local target=$1 backup=$2
    if [ "$(readlink -m "$target")" != "$target" ] || { [ -e "$target" ] && [ ! -d "$target" ]; }; then
        echo "ERROR: Unsafe application directory: $target" >&2
        return 1
    fi
    mkdir -p "$backup/content" || return 1
    if [ -d "$target" ]; then
        cp -a "$target/." "$backup/content/" || return 1
        touch "$backup/existed" || return 1
    fi
}

restore_install_directory() {
    local target=$1 backup=$2
    if [ -f "$backup/existed" ]; then
        mkdir -p "$target" || return 1
        find "$target" -mindepth 1 -maxdepth 1 -exec rm -rf -- {} + || return 1
        cp -a "$backup/content/." "$target/" || return 1
    else
        rm -rf -- "$target"
    fi
}

cleanup_install() {
    local result=$?
    if [ "$INSTALL_ROLLBACK" = true ]; then
        echo "Installation interrupted before migrations; restoring application files..."
        if restore_install_directory "$INSTALL_BACKEND_DIR" "$INSTALL_TMP_DIR/backend-backup" && \
            restore_install_directory "$INSTALL_FRONTEND_DIR" "$INSTALL_TMP_DIR/frontend-backup"; then
            systemctl daemon-reload || true
            if [ "$INSTALL_SERVICE_WAS_RUNNING" = true ]; then
                systemctl start shieldpm || true
            fi
        else
            echo "Application recovery failed. Backups retained in $INSTALL_TMP_DIR." >&2
            return 1
        fi
    elif [ "$result" -ne 0 ] && [ "$INSTALL_MIGRATIONS_STARTED" = true ]; then
        echo "Installation failed after migrations may have started. Recovery files retained in $INSTALL_TMP_DIR." >&2
        echo "Check the database migration state before restoring older application files." >&2
        return "$result"
    fi
    rm -rf "$INSTALL_TMP_DIR"
    return "$result"
}
trap cleanup_install EXIT

enable_node_system_ca() {
    if [[ " ${NODE_OPTIONS:-} " != *" --use-system-ca "* ]]; then
        export NODE_OPTIONS="${NODE_OPTIONS:+${NODE_OPTIONS} }--use-system-ca"
    fi
}

remove_stale_corepack_shims() {
    local shim
    local shim_target

    for shim in /usr/bin/corepack /usr/bin/yarn /usr/bin/yarnpkg /usr/bin/pnpm /usr/bin/pnpx; do
        [ -L "$shim" ] || continue
        shim_target="$(readlink "$shim")"
        case "$shim_target" in
            *corepack/dist/*)
                rm -f "$shim"
                ;;
        esac
    done
}

install_node_26() {
    local NODE_MAJOR=26
    local NODESOURCE_KEYRING="/etc/apt/keyrings/nodesource.gpg"
    local NODESOURCE_LIST="/etc/apt/sources.list.d/nodesource.list"
    local NODE_PACKAGE_VERSION
    local NODE_VERSION
    local source_file

    echo ">>> Installing Node.js ${NODE_MAJOR}..."
    install -d -m 0755 /etc/apt/keyrings
    curl -fsSL "https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key" | \
        gpg --dearmor --yes --output "$NODESOURCE_KEYRING"
    chmod a+r "$NODESOURCE_KEYRING"

    while IFS= read -r -d '' source_file; do
        if grep -qE 'deb[.]nodesource[.]com/node_[0-9]+[.]x' "$source_file"; then
            rm -f "$source_file"
        fi
    done < <(find /etc/apt/sources.list.d -maxdepth 1 -type f \( -name '*.list' -o -name '*.sources' \) -print0)

    printf 'deb [signed-by=%s] https://deb.nodesource.com/node_%s.x nodistro main\n' \
        "$NODESOURCE_KEYRING" "$NODE_MAJOR" > "$NODESOURCE_LIST"
    apt-get update
    NODE_PACKAGE_VERSION="$(apt-cache madison nodejs | awk '$3 ~ /^26\./ && !found { print $3; found = 1 }')"
    if [ -z "$NODE_PACKAGE_VERSION" ]; then
        echo "ERROR: NodeSource does not provide Node.js ${NODE_MAJOR} for this architecture."
        exit 1
    fi

    DEBIAN_FRONTEND=noninteractive apt-get install -y --allow-downgrades \
        "nodejs=${NODE_PACKAGE_VERSION}"
    enable_node_system_ca
    COREPACK_BIN="$(command -v corepack || true)"
    if [ -n "$COREPACK_BIN" ] && [ -x "$COREPACK_BIN" ]; then
        corepack enable
        corepack install --global yarn@1.22.22
    else
        remove_stale_corepack_shims
        npm install --global --allow-scripts=yarn yarn@1.22.22
    fi

    NODE_VERSION="$(node --version)"
    if [[ ! "$NODE_VERSION" =~ ^v26\. ]]; then
        echo "ERROR: Node.js ${NODE_MAJOR} installation failed; active version is $NODE_VERSION."
        exit 1
    fi

    echo "    Node.js $NODE_VERSION, npm $(npm --version), Yarn $(yarn --version)"
}

# 1. User Creation (Skipped - Running as root)
# echo ">>> Creating 'shieldpm' user..."
# if ! id "shieldpm" &>/dev/null; then
#     useradd -r -s /bin/false -d /app shieldpm
# fi
# Add to video/render groups if needed for hardware acceleration (future proofing)
# usermod -aG video,render shieldpm 2>/dev/null || true

# 2. Install Runtime Dependencies
echo ">>> Installing runtime dependencies..."
apt-get update
# Upgrade is necessary on Trixie to ensure kernel headers match
# Upgrade is necessary on Trixie to ensure kernel headers match, especially during t64 transition
DEBIAN_FRONTEND=noninteractive apt-get dist-upgrade -y
# Fix any broken dependencies from base image or previous runs
DEBIAN_FRONTEND=noninteractive apt-get --fix-broken install -y
apt-get install -y --no-install-recommends --fix-missing \
    libargon2-1 \
    bash \
    bash-completion \
    brotli \
    ca-certificates \
    coreutils \
    curl \
    fcgiwrap \
    libfcgi-bin \
    findutils \
    geoip-bin \
    goaccess \
    grep \
    gnupg \
    jq \
    libatomic1 \
    libssl3 \
    libedit2 \
    libldap-common \
    liblua5.1-0 \
    libmaxminddb0 \
    mariadb-client \
    postgresql-client \
    libxml2 \
    liblmdb0 \
    logrotate \
    locales \
    lua-cjson \
    libluajit-5.1-2 \
    nano \
    netcat-openbsd \
    iproute2 \
    iptables \
    openssl \
    libpcre2-8-0 \
    python3 \
    procps \
    sqlite3 \
    gosu \
    tini \
    tor \
    tzdata \
    util-linux \
    wireguard-tools \
    wireguard-go \
    libyajl2 \
    zlib1g \
    zstd

install_node_26

# Create a recoverable database checkpoint before any integration download,
# file replacement or migration. Failures leave the instance untouched.
echo "--> Creating a recoverable database checkpoint before replacing files or running migrations..."
if ! confirm_database_recovery_checkpoint; then
    echo "ERROR: Database checkpoint could not be confirmed; installation stopped before replacing files." >&2
    exit 1
fi

# 2.1 Configure Locale (Interactive)
echo ">>> Configuring locales..."
echo "    Please select your desired system locale (e.g., en_US.UTF-8 or de_DE.UTF-8)."
dpkg-reconfigure locales


# Collect every ShieldPM integration choice and fetch its payload before stopping
# an existing instance. Failures here leave application files and service intact.
prompt_db_creds() {
    local default_host="127.0.0.1"
    local default_port="$1"
    local default_user="npm"
    local default_pass="npm"
    local default_name="npm"

    echo "  > SELECT SETUP MODE:"
    echo "    1) Local (Default): Install DB Server locally & use default credentials ($default_user/$default_pass)"
    echo "    2) Manual / External: Enter connection details manually"
    read -r -p "    Enter choice [1-2] (Default: 1): " db_mode

    if [[ "$db_mode" == "2" ]]; then
        read -r -p "    DB Host (Default: $default_host): " DB_HOST
        DB_HOST=${DB_HOST:-$default_host}
        read -r -p "    DB Port (Default: $default_port): " DB_PORT
        DB_PORT=${DB_PORT:-$default_port}
        read -r -p "    DB Name (Default: $default_name): " DB_NAME
        DB_NAME=${DB_NAME:-$default_name}
        read -r -p "    DB User (Default: $default_user): " DB_USER
        DB_USER=${DB_USER:-$default_user}
        read -r -s -p "    DB Password (Default: $default_pass): " DB_PASS
        echo
        DB_PASS=${DB_PASS:-$default_pass}

        # Don't install server if external (unless user wants to, but assume external means existing)
        if [[ "$DB_HOST" != "127.0.0.1" && "$DB_HOST" != "localhost" ]]; then
             INSTALL_LOCAL_DB=false
        else
             INSTALL_LOCAL_DB=true
        fi
    else
        DB_HOST=$default_host
        DB_PORT=$default_port
        DB_USER=$default_user
        DB_PASS=$default_pass
        DB_NAME=$default_name
        INSTALL_LOCAL_DB=true
    fi
}

prepare_install_inputs() {
    echo "=== Database Configuration ==="
    echo "1) SQLite  2) MySQL / MariaDB  3) PostgreSQL"
    read -r -p "Enter choice [1-3] (Default: 1): " db_choice
    db_choice=${db_choice:-1}
    LEGACY_DATABASE=false
    if [ -f /data/shieldpm/default.json ]; then
        legacy_engine=$(python3 - /data/shieldpm/default.json <<'LEGACY_PY'
import json, sys
with open(sys.argv[1]) as handle:
    database = json.load(handle).get("database")
if database:
    engine = database.get("engine")
    if engine not in ("mysql", "mysql2", "pg", "knex-native"):
        sys.exit("Unsupported legacy database configuration; resolve it before installation")
    print(engine)
LEGACY_PY
        )
        if [ -n "$legacy_engine" ]; then
            case "$legacy_engine" in mysql|mysql2) legacy_choice=2 ;; pg) legacy_choice=3 ;; *) legacy_choice=1 ;; esac
            echo "Effective database: $legacy_engine from /data/shieldpm/default.json (.env is overridden)."
            if [ "$db_choice" != "$legacy_choice" ]; then
                echo "ERROR: A provider switch requires a separate data migration and removal of the legacy database override." >&2
                echo "No application files were replaced and ShieldPM was not stopped." >&2
                exit 1
            fi
            LEGACY_DATABASE=true
            echo "Keeping the effective legacy database configuration; no database credentials will be changed."
        fi
    fi
    if [ "$LEGACY_DATABASE" = false ]; then
        case "$db_choice" in 2) prompt_db_creds 3306 ;; 3) prompt_db_creds 5432 ;; esac
    fi
    read -r -p "Install CrowdSec? [y/N] (Default: N): " cs_choice
    read -r -p "Install Anubis? [y/N] (Default: N): " anubis_choice
    read -r -p "Install OAuth2 Proxy? [y/N] (Default: N): " oauth2_choice
    read -r -p "Install OpenAppSec Agent? [y/N] (Default: N): " oas_choice
    OAS_AGENT_TOKEN=""
    OAS_MODEL_PATH=""
    if [[ "$oas_choice" =~ ^[Yy]$ ]]; then
        read -r -s -p "OpenAppSec AGENT_TOKEN (empty for local-only): " OAS_AGENT_TOKEN
        echo
        read -r -p "Path to Advanced Model .tgz (empty to skip): " OAS_MODEL_PATH
        if [ -n "$OAS_MODEL_PATH" ]; then
            [ -f "$OAS_MODEL_PATH" ] || { echo "Advanced model not found" >&2; exit 1; }
            cp "$OAS_MODEL_PATH" "$INSTALL_TMP_DIR/open-appsec-advanced-model.tgz"
            OAS_MODEL_PATH="$INSTALL_TMP_DIR/open-appsec-advanced-model.tgz"
        fi
    fi
    local arch helper
    arch=$(dpkg --print-architecture)
    helper="$INSTALL_SOURCE_DIR/rootfs/usr/local/bin/stage-native-binaries.py"
    if [[ "$anubis_choice" =~ ^[Yy]$ ]]; then
        curl -fL --connect-timeout 10 --max-time 900 --retry 2 --retry-max-time 900 \
            -o "$INSTALL_TMP_DIR/anubis.tar.gz" "https://github.com/TecharoHQ/anubis/releases/download/v${THIRD_PARTY_ANUBIS_VERSION}/anubis-${THIRD_PARTY_ANUBIS_VERSION}-linux-$arch.tar.gz"
        verify_third_party_sha256 "$INSTALL_TMP_DIR/anubis.tar.gz" anubis "$arch" || exit 1
        python3 "$helper" binary "$INSTALL_TMP_DIR/anubis.tar.gz" "$INSTALL_TMP_DIR/anubis" "$arch" "anubis-${THIRD_PARTY_ANUBIS_VERSION}-linux-$arch/bin/anubis"
    fi
    if [[ "$oauth2_choice" =~ ^[Yy]$ ]]; then
        curl -fL --connect-timeout 10 --max-time 900 --retry 2 --retry-max-time 900 \
            -o "$INSTALL_TMP_DIR/oauth2.tar.gz" "https://github.com/oauth2-proxy/oauth2-proxy/releases/download/v${THIRD_PARTY_OAUTH2_PROXY_VERSION}/oauth2-proxy-v${THIRD_PARTY_OAUTH2_PROXY_VERSION}.linux-$arch.tar.gz"
        verify_third_party_sha256 "$INSTALL_TMP_DIR/oauth2.tar.gz" oauth2-proxy "$arch" || exit 1
        python3 "$helper" binary "$INSTALL_TMP_DIR/oauth2.tar.gz" "$INSTALL_TMP_DIR/oauth2-proxy" "$arch" "oauth2-proxy-v${THIRD_PARTY_OAUTH2_PROXY_VERSION}.linux-$arch/oauth2-proxy"
    fi
    if [[ "$cs_choice" =~ ^[Yy]$ ]]; then
        curl -fL --connect-timeout 10 --max-time 120 -o "$INSTALL_TMP_DIR/crowdsec-install" "$CROWDSEC_INSTALL_URL"
        verify_sha256 "$INSTALL_TMP_DIR/crowdsec-install" "$CROWDSEC_INSTALL_SHA256" "CrowdSec installer" || exit 1
        bash -n "$INSTALL_TMP_DIR/crowdsec-install"
        bash "$INSTALL_TMP_DIR/crowdsec-install"
        apt-get install -y crowdsec
        cscli hub update
        for collection in base-http-scenarios http-cve appsec-virtual-patching appsec-generic-rules modsecurity; do
            cscli collections install "crowdsecurity/$collection" 2>/dev/null || true
        done
        cscli scenarios install crowdsecurity/nginx-req-limit-exceeded 2>/dev/null || true
    fi
    if [[ "$oas_choice" =~ ^[Yy]$ ]]; then
        curl -fL --connect-timeout 10 --max-time 120 -o "$INSTALL_TMP_DIR/open-appsec-install" "$OPENAPPSEC_INSTALL_URL"
        verify_sha256 "$INSTALL_TMP_DIR/open-appsec-install" "$OPENAPPSEC_INSTALL_SHA256" "OpenAppSec installer" || exit 1
        bash -n "$INSTALL_TMP_DIR/open-appsec-install"
        chmod 700 "$INSTALL_TMP_DIR/open-appsec-install"
    fi
    if [ "$LEGACY_DATABASE" = false ]; then
        case "$db_choice" in
            2) if [ "$INSTALL_LOCAL_DB" = true ]; then apt-get install -y --fix-missing mariadb-server mariadb-client libmariadb3 default-libmysqlclient-dev; else apt-get install -y --fix-missing mariadb-client libmariadb3 default-libmysqlclient-dev; fi ;;
            3) if [ "$INSTALL_LOCAL_DB" = true ]; then apt-get install -y --fix-missing postgresql postgresql-contrib libpq-dev; else apt-get install -y --fix-missing postgresql-client libpq-dev; fi ;;
        esac
    fi
}
prepare_install_inputs

# 3. Copy Pre-built Binaries (Nginx, Certbot, Cloudflared, Libs)
# Back up the exact application trees before stopping an existing installation.
backup_install_directory "$INSTALL_BACKEND_DIR" "$INSTALL_TMP_DIR/backend-backup"
backup_install_directory "$INSTALL_FRONTEND_DIR" "$INSTALL_TMP_DIR/frontend-backup"
# A reinstall must not replace files while the old backend is still serving
# requests. The final service start must launch the newly installed code.
# Stop even an activating/auto-restarting unit, not only an active one.
if systemctl cat shieldpm.service >/dev/null 2>&1; then
    if systemctl is-active --quiet shieldpm; then
        INSTALL_SERVICE_WAS_RUNNING=true
    fi
    systemctl stop shieldpm
fi
INSTALL_ROLLBACK=true
echo ">>> Installing pre-built binaries..."
# The tarball structure already mirrors the final filesystem layout
if [ -d "usr" ]; then
    cp -r usr/* /usr/
fi

# 4. Copy Application Files
echo ">>> Copying application files..."
mkdir -p "$INSTALL_BACKEND_DIR" "$INSTALL_FRONTEND_DIR"
find "$INSTALL_BACKEND_DIR" -mindepth 1 -maxdepth 1 -exec rm -rf -- {} +
cp -a app/. "$INSTALL_BACKEND_DIR/"
find "$INSTALL_FRONTEND_DIR" -mindepth 1 -maxdepth 1 -exec rm -rf -- {} +
cp -a html/frontend/. "$INSTALL_FRONTEND_DIR/"
# Other bundled static pages retain their existing overlay behavior.
for static_path in html/*; do
    [ "$(basename "$static_path")" = frontend ] && continue
    cp -a "$static_path" /html/
done

# 5. Copy Rootfs Overlays (Systemd service, scripts, configs)
echo ">>> Installing system configs..."
if [ -d "rootfs" ]; then
    # Existing persistent data, including database credentials, must survive a reinstall.
    for overlay in rootfs/*; do
        [ "$(basename "$overlay")" = "data" ] && continue
        cp -r "$overlay" /
    done
    mkdir -p /data
    if [ ! -e /data/.env ] && [ -f rootfs/data/.env ]; then
        install -m 600 rootfs/data/.env /data/.env
    fi
fi

# 6. Permissions
echo ">>> Setting permissions..."
chmod +x /usr/local/nginx/sbin/nginx
chmod +x /usr/local/bin/*

# Create data directories
mkdir -p /data/shieldpm /data/nginx /data/tls /data/access /data/logs /data/tor
# chown -R shieldpm:shieldpm /app /data /html (Skipped - Running as root)

# Nginx needs special permissions to bind ports < 1024 without root
# setcap 'cap_net_bind_service=+ep' /usr/local/nginx/sbin/nginx

# 7. Libraries
echo ">>> Updating library paths..."
echo '/usr/local/lib' > /etc/ld.so.conf.d/shieldpm.conf
ldconfig

# 8. Symlinks
echo ">>> Creating symlinks..."
ln -sf /usr/local/nginx/sbin/nginx /usr/local/bin/nginx

# 9. Service Configuration
echo ">>> Configuring systemd service..."
# SPM_UID=$(id -u shieldpm)
# SPM_GID=$(id -g shieldpm)
SPM_UID=$(id -u root)
SPM_GID=$(id -g root)
echo "Configuring service to run as UID=$SPM_UID GID=$SPM_GID"

# Create /etc/default/shieldpm
echo "PUID=$SPM_UID" > /etc/default/shieldpm
echo "PGID=$SPM_GID" >> /etc/default/shieldpm

# Enable EnvironmentFile in systemd service
SERVICE_FILE=""
if [ -f "/etc/systemd/system/shieldpm.service" ]; then
    SERVICE_FILE="/etc/systemd/system/shieldpm.service"
elif [ -f "/usr/lib/systemd/system/shieldpm.service" ]; then
    SERVICE_FILE="/etc/systemd/system/shieldpm.service"
    cp "/usr/lib/systemd/system/shieldpm.service" "$SERVICE_FILE"
fi

if [ -n "$SERVICE_FILE" ]; then
    sed -i "s|# EnvironmentFile=-/etc/default/shieldpm|EnvironmentFile=-/etc/default/shieldpm|g" "$SERVICE_FILE"
    systemctl daemon-reload
    systemctl enable shieldpm.service
    echo "Service enabled. Run 'systemctl start shieldpm' to start."
else
    echo "WARNING: shieldpm.service not found."
fi

# 10. Database Configuration (Interactive)
ENV_FILE="/data/.env"
echo ""
echo "=== Database Configuration ==="
echo "Select the database engine for ShieldPM:"
echo "Using the database choice prepared before the service stop."

# Ensure .env exists
if [ ! -f "$ENV_FILE" ]; then
    cp "/rootfs/data/.env" "$ENV_FILE" 2>/dev/null || true
    # If copy failed (because we are inside install script where rootfs is likely already at /), try /data/.env
    if [ ! -f "$ENV_FILE" ]; then
        echo "Creating default .env..."
        touch "$ENV_FILE"
    fi
fi

# Write shell-compatible values atomically; passwords must never become shell code.
set_env_value() {
    python3 - "$ENV_FILE" "$1" "$2" <<'PY'
import os
from pathlib import Path
import re
import shlex
import sys
import tempfile

path = Path(sys.argv[1])
key, value = sys.argv[2:]
# Keep this literal-only parser identical in both standalone installer helpers.
def environment_entries(content, managed):
    lines = re.findall(r"[^\n]*\n|[^\n]+", content)
    assignment = re.compile(r"^[ \t]*(?:export[ \t]+)?([A-Za-z_][A-Za-z0-9_]*)=")
    comment = re.compile(r"^([ \t]*)#[ \t]?")
    entries = []
    start = 0
    while start < len(lines):
        first = lines[start]
        marker = comment.match(first)
        commented = marker is not None
        plain = marker[1] + first[marker.end():] if marker else first
        match = assignment.match(plain)
        if commented and (not match or not managed(match[1])):
            entries.append((None, False, first, first))
            start += 1
            continue
        if not match:
            if first.strip():
                raise ValueError(f"Unsupported .env syntax at line {start + 1}")
            entries.append((None, False, first, first))
            start += 1
            continue
        key = match[1]
        quote = None
        trailing = False
        unquoted = []
        index = start
        complete = False
        while index < len(lines):
            line = lines[index]
            if commented:
                marker = comment.match(line)
                if marker is None:
                    raise ValueError(f"Incomplete commented .env assignment at line {start + 1}")
                line = marker[1] + line[marker.end():]
            unquoted.append(line)
            cursor = match.end() if index == start else 0
            continuation = False
            while cursor < len(line):
                char = line[cursor]
                if char == "\x00":
                    raise ValueError(f"Unsupported .env syntax at line {start + 1}")
                if quote == "'":
                    if char == "'":
                        quote = None
                    cursor += 1
                    continue
                if char == "\\":
                    if trailing and (cursor + 1 == len(line) or line[cursor + 1] != "\n"):
                        raise ValueError(f"Unsupported .env syntax at line {start + 1}")
                    if cursor + 1 == len(line):
                        raise ValueError(f"Incomplete .env escape at line {start + 1}")
                    if line[cursor + 1] == "\n":
                        continuation = True
                        break
                    cursor += 2
                    continue
                if quote == '"':
                    if char == '"':
                        quote = None
                    elif char in "$`":
                        raise ValueError(f"Dynamic .env syntax at line {start + 1} is unsupported")
                    cursor += 1
                    continue
                if char == "\n":
                    complete = True
                    break
                if trailing:
                    if char == "#":
                        complete = True
                        break
                    if char not in " \t\r":
                        raise ValueError(f"Unsupported .env syntax at line {start + 1}")
                elif char in " \t":
                    trailing = True
                elif char in "'\"":
                    quote = char
                elif char in "$`;&|<>()":
                    raise ValueError(f"Dynamic .env syntax at line {start + 1} is unsupported")
                cursor += 1
            if complete or (quote is None and not continuation):
                break
            index += 1
        if quote is not None or continuation:
            raise ValueError(f"Incomplete .env assignment at line {start + 1}")
        raw = "".join(lines[start:index + 1])
        entries.append((key, commented, raw, "".join(unquoted)))
        start = index + 1
    return entries

if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", key):
    sys.exit("Invalid environment key")
try:
    entries = environment_entries(path.read_bytes().decode("utf-8"), lambda candidate: candidate == key)
except (ValueError, UnicodeError) as error:
    sys.exit("Invalid .env encoding" if isinstance(error, UnicodeError) else str(error))
content = "".join(raw for candidate, _commented, raw, _plain in entries if candidate != key)
if content and not content.endswith("\n"):
    content += "\n"
content += f"{key}={shlex.quote(value)}\n"
descriptor, temporary = tempfile.mkstemp(prefix=".shieldpm-env-", dir=path.parent)
try:
    with os.fdopen(descriptor, "w") as handle:
        handle.write(content)
    os.replace(temporary, path)
finally:
    if os.path.exists(temporary):
        os.unlink(temporary)
PY
}

# Select exactly one provider, including shell exports and indented assignments.
# Keep disabled credentials as comments so switching back preserves custom paths.
# The deprecated DB_SQLITE_FILE must stay disabled; SQLite uses the fixed runtime path.
configure_database_environment() {
    python3 - "$ENV_FILE" "$1" <<'PY'
import os
from pathlib import Path
import re
import sys
import tempfile

path = Path(sys.argv[1])
selected = sys.argv[2]
# Keep this literal-only parser identical in both standalone installer helpers.
def environment_entries(content, managed):
    lines = re.findall(r"[^\n]*\n|[^\n]+", content)
    assignment = re.compile(r"^[ \t]*(?:export[ \t]+)?([A-Za-z_][A-Za-z0-9_]*)=")
    comment = re.compile(r"^([ \t]*)#[ \t]?")
    entries = []
    start = 0
    while start < len(lines):
        first = lines[start]
        marker = comment.match(first)
        commented = marker is not None
        plain = marker[1] + first[marker.end():] if marker else first
        match = assignment.match(plain)
        if commented and (not match or not managed(match[1])):
            entries.append((None, False, first, first))
            start += 1
            continue
        if not match:
            if first.strip():
                raise ValueError(f"Unsupported .env syntax at line {start + 1}")
            entries.append((None, False, first, first))
            start += 1
            continue
        key = match[1]
        quote = None
        trailing = False
        unquoted = []
        index = start
        complete = False
        while index < len(lines):
            line = lines[index]
            if commented:
                marker = comment.match(line)
                if marker is None:
                    raise ValueError(f"Incomplete commented .env assignment at line {start + 1}")
                line = marker[1] + line[marker.end():]
            unquoted.append(line)
            cursor = match.end() if index == start else 0
            continuation = False
            while cursor < len(line):
                char = line[cursor]
                if char == "\x00":
                    raise ValueError(f"Unsupported .env syntax at line {start + 1}")
                if quote == "'":
                    if char == "'":
                        quote = None
                    cursor += 1
                    continue
                if char == "\\":
                    if trailing and (cursor + 1 == len(line) or line[cursor + 1] != "\n"):
                        raise ValueError(f"Unsupported .env syntax at line {start + 1}")
                    if cursor + 1 == len(line):
                        raise ValueError(f"Incomplete .env escape at line {start + 1}")
                    if line[cursor + 1] == "\n":
                        continuation = True
                        break
                    cursor += 2
                    continue
                if quote == '"':
                    if char == '"':
                        quote = None
                    elif char in "$`":
                        raise ValueError(f"Dynamic .env syntax at line {start + 1} is unsupported")
                    cursor += 1
                    continue
                if char == "\n":
                    complete = True
                    break
                if trailing:
                    if char == "#":
                        complete = True
                        break
                    if char not in " \t\r":
                        raise ValueError(f"Unsupported .env syntax at line {start + 1}")
                elif char in " \t":
                    trailing = True
                elif char in "'\"":
                    quote = char
                elif char in "$`;&|<>()":
                    raise ValueError(f"Dynamic .env syntax at line {start + 1} is unsupported")
                cursor += 1
            if complete or (quote is None and not continuation):
                break
            index += 1
        if quote is not None or continuation:
            raise ValueError(f"Incomplete .env assignment at line {start + 1}")
        raw = "".join(lines[start:index + 1])
        entries.append((key, commented, raw, "".join(unquoted)))
        start = index + 1
    return entries

if selected not in ("MYSQL", "POSTGRES", "SQLITE"):
    sys.exit("Invalid database provider")
provider = re.compile(r"DB_(MYSQL|POSTGRES|SQLITE)_[A-Z0-9_]+")
try:
    entries = environment_entries(path.read_bytes().decode("utf-8"), lambda key: provider.fullmatch(key) is not None)
except (ValueError, UnicodeError) as error:
    sys.exit("Invalid .env encoding" if isinstance(error, UnicodeError) else str(error))
output = []
for key, commented, raw, plain in entries:
    match = provider.fullmatch(key or "")
    if match is None:
        output.append(raw)
        continue
    active = match[1] == selected and key != "DB_SQLITE_FILE"
    if active:
        output.append(plain)
    elif commented:
        output.append(raw)
    else:
        output.append("".join("# " + line for line in re.findall(r"[^\n]*\n|[^\n]+", plain)))
content = "".join(output)
descriptor, temporary = tempfile.mkstemp(prefix=".shieldpm-env-", dir=path.parent)
try:
    with os.fdopen(descriptor, "w") as handle:
        handle.write(content)
    os.replace(temporary, path)
finally:
    if os.path.exists(temporary):
        os.unlink(temporary)
PY
}

# Function to prompt for DB credentials

if [ "$LEGACY_DATABASE" = false ]; then
case "$db_choice" in
    2)
        echo "--> Configuring for MySQL/MariaDB..."

        if [ "$INSTALL_LOCAL_DB" = true ]; then
             echo "--> Installing MariaDB Server & Client..."
             echo "--> Initializing MariaDB..."
             systemctl start mariadb
             # Create DB and User
             # Escape identifiers and string literals independently. Disable backslash
             # escapes for this session so passwords retain their literal bytes.
             MYSQL_NAME=${DB_NAME//\`/\`\`}
             MYSQL_USER=${DB_USER//\'/\'\'}
             MYSQL_PASS=${DB_PASS//\'/\'\'}
             mysql <<SQL
SET SESSION sql_mode = 'NO_BACKSLASH_ESCAPES';
CREATE DATABASE IF NOT EXISTS \`${MYSQL_NAME}\`;
CREATE USER IF NOT EXISTS '${MYSQL_USER}'@'localhost' IDENTIFIED BY '${MYSQL_PASS}';
ALTER USER '${MYSQL_USER}'@'localhost' IDENTIFIED BY '${MYSQL_PASS}';
GRANT ALL PRIVILEGES ON \`${MYSQL_NAME}\`.* TO '${MYSQL_USER}'@'localhost';
SQL
        else
             echo "--> Installing MariaDB Client only..."
        fi

        # Update .env
        configure_database_environment MYSQL

        # Set values
        set_env_value DB_MYSQL_HOST "$DB_HOST"
        set_env_value DB_MYSQL_PORT "$DB_PORT"
        set_env_value DB_MYSQL_USER "$DB_USER"
        set_env_value DB_MYSQL_PASSWORD "$DB_PASS"
        set_env_value DB_MYSQL_NAME "$DB_NAME"

        echo "  > MySQL configured in $ENV_FILE."
        ;;
    3)
        echo "--> Configuring for PostgreSQL..."

        if [ "$INSTALL_LOCAL_DB" = true ]; then
            echo "--> Installing PostgreSQL Server & Client..."
            echo "--> Initializing PostgreSQL..."
            systemctl start postgresql
            # Create DB and User
            runuser -u postgres -- psql --set=ON_ERROR_STOP=1 \
                --set=db_user="$DB_USER" --set=db_password="$DB_PASS" --set=db_name="$DB_NAME" <<'SQL'
SELECT format('CREATE ROLE %I LOGIN', :'db_user')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'db_user') \gexec
SELECT format('ALTER ROLE %I PASSWORD %L', :'db_user', :'db_password') \gexec
SELECT format('CREATE DATABASE %I OWNER %I', :'db_name', :'db_user')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'db_name') \gexec
SQL
        else
            echo "--> Installing PostgreSQL Client only..."
        fi

        # Update .env
        configure_database_environment POSTGRES

        # Set values
        set_env_value DB_POSTGRES_HOST "$DB_HOST"
        set_env_value DB_POSTGRES_PORT "$DB_PORT"
        set_env_value DB_POSTGRES_USER "$DB_USER"
        set_env_value DB_POSTGRES_PASSWORD "$DB_PASS"
        set_env_value DB_POSTGRES_NAME "$DB_NAME"

        echo "  > PostgreSQL configured in $ENV_FILE."
        ;;
    *)
        echo "--> Configuring for SQLite (Default)..."
        configure_database_environment SQLITE
        ;;
esac
fi

# 11. CrowdSec IPS (Optional)
echo ""
echo "=== CrowdSec IPS (Optional) ==="
echo "CrowdSec detects and blocks malicious traffic using community threat intelligence."
echo "The Nginx Bouncer is already built-in. This installs the CrowdSec Agent locally."
echo ""
# Choice was collected before stopping ShieldPM.

if [[ "$cs_choice" =~ ^[Yy]$ ]]; then
    echo "--> Installing CrowdSec Agent..."

    # Create acquis with native log paths (/data/nginx/ instead of Docker's /opt/shieldpm/nginx/)
    ACQUIS_DIR="/etc/crowdsec/acquis.d"
    mkdir -p "$ACQUIS_DIR"
    cat > "$ACQUIS_DIR/shieldpm.yaml" << 'ACQUIS_EOF'
filenames:
  - /data/nginx/json_access.log
  - /data/nginx/error.log
labels:
  type: shieldpm
ACQUIS_EOF

    # Install ShieldPM parser and collections
    echo "--> Installing CrowdSec parsers and collections..."

    # Download custom parser/collection from GitHub directly to target directories
    mkdir -p /etc/crowdsec/parsers/s01-parse/
    mkdir -p /etc/crowdsec/collections/

    cp "$INSTALL_SOURCE_DIR/rootfs/etc/crowdsec/parser.yaml" /etc/crowdsec/parsers/s01-parse/shieldpm.yaml
    cp "$INSTALL_SOURCE_DIR/rootfs/etc/crowdsec/collection.yaml" /etc/crowdsec/collections/shieldpm.yaml

    echo "  > Installed ShieldPM parser & collection"

    # Generate bouncer API key and auto-configure
    echo "--> Configuring CrowdSec Bouncer..."
    CS_API_KEY=$(cscli bouncers add shieldpm-bouncer -o raw 2>/dev/null || echo "")
    if [ -n "$CS_API_KEY" ]; then
        # Ensure crowdsec.conf exists (start.sh provisions it, but we run before first start)
        mkdir -p /data/crowdsec
        if [ ! -f /data/crowdsec/crowdsec.conf ]; then
            cp /usr/local/nginx/conf/conf.d/include/crowdsec.conf /data/crowdsec/crowdsec.conf 2>/dev/null || true
        fi
        if [ -f /data/crowdsec/crowdsec.conf ]; then
            sed -i "s|^API_KEY=.*|API_KEY=$CS_API_KEY|g" /data/crowdsec/crowdsec.conf
            sed -i "s|^API_URL=.*|API_URL=http://127.0.0.1:8080|g" /data/crowdsec/crowdsec.conf
            sed -i "s|^ENABLED.*|ENABLED=true|g" /data/crowdsec/crowdsec.conf
        fi
        echo "  > CrowdSec installed and configured!"
        chmod 600 /data/crowdsec/crowdsec.conf
    else
        echo "  > CrowdSec installed but bouncer key generation failed."
        echo "  > After startup, run: cscli bouncers add shieldpm-bouncer"
        echo "  > Then set API_KEY in /data/crowdsec/crowdsec.conf"
    fi

    systemctl enable crowdsec
    systemctl start crowdsec
    echo "  > CrowdSec Agent is running."
else
    echo "--> Skipping CrowdSec (can be installed later)."
fi

# 12. Shared GeoIP databases (automatic at service startup)
echo ""
echo "=== GeoIP Database Updates ==="
echo "ShieldPM checks the latest shedowe19/GeoLite.mmdb GitHub release at every service start."
echo "Country, City and ASN databases are installed in /data/nginx before configuration and services."
echo "No MaxMind account or download credentials are required for the default source."
echo "Set GEOIP_AUTO_UPDATE=false in /data/.env for offline or custom-managed databases."
echo "Enable NGINX_LOAD_GEOIP2_MODULE=true separately to use the Nginx lookups."
if [ -s /etc/GeoIP.conf ] || [ -s /etc/cron.d/geoipupdate ]; then
    echo "Existing MaxMind configuration and update jobs have been retained."
    echo "Use GEOIP_AUTO_UPDATE=false to keep those jobs responsible for the shared files."
fi

# 13. Anubis AI Firewall (Optional)
echo ""
echo "=== Anubis AI Firewall (Optional) ==="
echo "Anubis weighs the soul of incoming HTTP requests to stop AI crawlers."
echo "It runs as a sidecar proxy to filter traffic before it reaches Nginx."
echo ""
# Choice was collected before stopping ShieldPM.

if [[ "$anubis_choice" =~ ^[Yy]$ ]]; then
    echo "--> Installing Anubis..."

    install -m 755 "$INSTALL_TMP_DIR/anubis" /usr/local/bin/anubis
    set_env_value ANUBIS_ENABLED true

else
    echo "--> Skipping Anubis."
fi

# 14. OAuth2 Proxy (Optional)
echo ""
echo "=== OAuth2 Proxy (Optional) ==="
echo "OAuth2 Proxy protects your applications using an external OAuth2 provider."
echo "It handles authentication flow and passes user identity to the backend."
echo ""
# Choice was collected before stopping ShieldPM.

if [[ "$oauth2_choice" =~ ^[Yy]$ ]]; then
    echo "--> Installing OAuth2 Proxy..."

    install -m 755 "$INSTALL_TMP_DIR/oauth2-proxy" /usr/local/bin/oauth2-proxy

else
    echo "--> Skipping OAuth2 Proxy."
fi

# 15. OpenAppSec WAF (Optional)
echo ""
echo "=== OpenAppSec WAF (Optional) ==="
echo "OpenAppSec is an AI-based Web Application Firewall (WAF) that protects"
echo "against OWASP Top 10 threats using machine learning."
echo "The Nginx attachment module is already built-in."
echo ""
# Choice was collected before stopping ShieldPM.

if [[ "$oas_choice" =~ ^[Yy]$ ]]; then
    echo "--> Downloading OpenAppSec installer..."
    cd "$INSTALL_TMP_DIR"
    chmod +x open-appsec-install

    # Ask about cloud portal
    echo ""
    echo "  OpenAppSec can be managed via the Cloud Portal (https://my.openappsec.io)"
    echo "  or locally via a policy file. Cloud management requires a Deployment Profile Token."
    echo ""
    echo

    echo "--> Running OpenAppSec installer (agent only)..."
    # Run installer — ShieldPM already has the Nginx attachment module compiled in
    if [ -n "$OAS_AGENT_TOKEN" ]; then
        ./open-appsec-install --auto --token "$OAS_AGENT_TOKEN" || {
            echo "  > Automatic install failed, trying manual mode..."
            ./open-appsec-install --manual || {
                echo "ERROR: OpenAppSec installation failed. The Nginx module was not enabled." >&2
                exit 1
            }
        }
        echo "  > Connected to Cloud Portal with provided token."
    else
        ./open-appsec-install --auto || {
            echo "  > Automatic install failed, trying manual mode..."
            ./open-appsec-install --manual || {
                echo "ERROR: OpenAppSec installation failed. The Nginx module was not enabled." >&2
                exit 1
            }
        }

        # Create default local_policy.yaml for standalone mode
        APPSEC_CONF_DIR="/etc/cp/conf"
        mkdir -p "$APPSEC_CONF_DIR"
        if [ ! -f "$APPSEC_CONF_DIR/local_policy.yaml" ]; then
            cat > "$APPSEC_CONF_DIR/local_policy.yaml" << 'APPSEC_EOF'
# OpenAppSec Local Policy for ShieldPM
# Schema: v1beta1 (https://docs.openappsec.io/)
# Policies reference named practice and log-trigger resources.
policies:
  default:
    mode: detect-learn
    practices:
      - shieldpm-default-practice
    triggers:
      - shieldpm-log-trigger
practices:
  - name: shieldpm-default-practice
    web-attacks:
      override-mode: detect-learn
      minimum-confidence: medium
    anti-bot:
      override-mode: detect-learn
      injected-URIs: []
      validated-URIs: []
log-triggers:
  - name: shieldpm-log-trigger
    appsec-logging:
      detect-events: true
      prevent-events: true
      all-web-requests: false
    extended-logging:
      url-path: true
      url-query: true
      http-headers: false
      request-body: false
    log-destination:
      cloud: false
      stdout:
        format: json
APPSEC_EOF
            echo "  > Created default policy at $APPSEC_CONF_DIR/local_policy.yaml"
            echo "  > Default mode: detect-learn (logs only, does not block)"
            echo "  > Change to 'prevent-learn' to enable active blocking"
        fi
        if command -v open-appsec-ctl >/dev/null 2>&1; then
            if open-appsec-ctl --apply-policy; then
                echo "  > OpenAppSec policy applied"
            else
                echo "  > WARNING: open-appsec-ctl --apply-policy failed; check the agent and local_policy.yaml" >&2
            fi
        else
            echo "  > open-appsec-ctl not found; apply the policy after the agent starts"
        fi
    fi

    # Ask about Advanced ML Model
    echo ""
    echo "  OpenAppSec offers an Advanced ML Model with improved detection accuracy."
    echo "  Download it from: https://my.openappsec.io or https://downloads.openappsec.io"
    echo ""

    if [ -n "$OAS_MODEL_PATH" ] && [ -f "$OAS_MODEL_PATH" ]; then
        mkdir -p /advanced-model /etc/cp/conf/waap
        cp "$OAS_MODEL_PATH" /advanced-model/open-appsec-advanced-model.tgz
        echo "  > Advanced Model stored at /advanced-model/open-appsec-advanced-model.tgz"
        if command -v open-appsec-ctl >/dev/null 2>&1; then
            open-appsec-ctl --stop-agent >/dev/null 2>&1 || true
            if tar -xzf /advanced-model/open-appsec-advanced-model.tgz -C /etc/cp/conf/waap; then
                echo "  > Advanced Model extracted to /etc/cp/conf/waap"
            else
                echo "  > WARNING: could not extract the Advanced Model" >&2
            fi
            open-appsec-ctl --start-agent >/dev/null 2>&1 || echo "  > WARNING: could not start the OpenAppSec agent" >&2
            open-appsec-ctl --status 2>/dev/null | grep -i "model" || true
        else
            echo "  > open-appsec-ctl not found; extract the model after the agent starts:"
            echo "    tar -xzf /advanced-model/open-appsec-advanced-model.tgz -C /etc/cp/conf/waap"
        fi
    elif [ -n "$OAS_MODEL_PATH" ]; then
        echo "  > File not found: $OAS_MODEL_PATH - skipping Advanced Model."
    fi

    # Enable the Nginx module in .env
    set_env_value NGINX_LOAD_OPENAPPSEC_ATTACHMENT_MODULE true

    echo "  > OpenAppSec Agent installed!"
    echo "  > Manage with: open-appsec-ctl"
    if [ -z "$OAS_AGENT_TOKEN" ]; then
        echo "  > Policy file: /etc/cp/conf/local_policy.yaml"
        echo "  > Apply changes: open-appsec-ctl --apply-policy"
    else
        echo "  > Cloud Portal: https://my.openappsec.io"
    fi

    rm -f "$INSTALL_TMP_DIR/open-appsec-install"
else
    echo "--> Skipping OpenAppSec (can be installed later)."
fi

echo "=== Starting ShieldPM ==="
echo "--> Starting service to run initial migrations..."
# Older code must never be restored automatically after the new schema can run.
INSTALL_ROLLBACK=false
INSTALL_MIGRATIONS_STARTED=true
systemctl start shieldpm

echo "--> Waiting for the backend and initial database migrations..."
# The startup GeoIP preparation may use 240s; retain 120s for backend readiness.
INSTALL_HEALTH_DEADLINE=$((SECONDS + 360))
while ! curl --fail --silent --show-error --max-time 2 --unix-socket /run/shieldpm/shieldpm.sock \
    http://localhost/ 2>/dev/null | jq -e '.status == "OK"' >/dev/null; do
    if ((SECONDS >= INSTALL_HEALTH_DEADLINE)); then
        echo "ERROR: ShieldPM did not become healthy within 360 seconds. Check journalctl -u shieldpm."
        exit 1
    fi
    sleep 1
done

echo "=== Installation Complete ==="
echo "ShieldPM is installed. A system reboot is recommended to apply all changes."
read -p "Reboot now? [y/N] " -n 1 -r
echo
if [[ $REPLY =~ ^[Yy]$ ]]; then
    reboot
else
    echo "Please reboot manually to ensure all services start correctly."
    echo "Access ShieldPM at http://<your-ip>:81"
fi
