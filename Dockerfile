# ==========================================
# Stage 1: Build Frontend
# ==========================================
ARG DEBIAN_IMAGE=debian:trixie-slim@sha256:3a39a0592364683e6bab97937b72cad5a8fa6dcbbee90edb3bb48c7f8e94f258
# Supply an immutable base reference:
#   --build-arg SHIELDPM_NGINX_IMAGE=ghcr.io/shedowe19/shieldpm-nginx@sha256:<64 hex>
# CI resolves the current image tag to its digest before every build. A mutable
# tag is deliberately not accepted as a default here.
ARG SHIELDPM_NGINX_IMAGE

FROM --platform="$BUILDPLATFORM" ${DEBIAN_IMAGE} AS frontend
SHELL ["/bin/bash", "-eo", "pipefail", "-c"]
ARG NODE_ENV=production
COPY scripts/setup-node-apt.sh /usr/local/bin/setup-node-apt.sh
RUN bash /usr/local/bin/setup-node-apt.sh && \
    apt-get install -y --no-install-recommends nodejs && \
    if command -v corepack >/dev/null 2>&1; then corepack install --global yarn@1.22.22; else npm install --global --allow-scripts=yarn yarn@1.22.22; fi && \
    node --version | grep -E '^v26\.' && \
    rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY frontend/package.json frontend/yarn.lock frontend/.yarnrc ./
RUN yarn install --frozen-lockfile --production=false
COPY frontend /app
# The host editor previews the same block-page template used by the backend.
COPY backend/templates/ip-blocked.html /backend/templates/ip-blocked.html
RUN yarn tsc && \
    yarn vite build


# ==========================================
# Stage 2: Build Backend
# ==========================================
FROM ${DEBIAN_IMAGE} AS backend
SHELL ["/bin/bash", "-eo", "pipefail", "-c"]
ARG NODE_ENV=production
ARG TARGETARCH
COPY scripts/setup-node-apt.sh /usr/local/bin/setup-node-apt.sh
RUN bash /usr/local/bin/setup-node-apt.sh && \
    apt-get install -y --no-install-recommends nodejs && \
    if command -v corepack >/dev/null 2>&1; then corepack install --global yarn@1.22.22; else npm install --global --allow-scripts=yarn yarn@1.22.22; fi && \
    node --version | grep -E '^v26\.'

# Native build tools are independent of the backend source and lockfile.
# hadolint ignore=DL3016
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates binutils file curl make g++ python3 && \
    rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Pinned helper binaries change only with this Dockerfile and the checksum
# manifest, so keep them in their own layer instead of re-downloading them for
# every source change. An unknown architecture fails closed.
COPY rootfs/usr/local/bin/third-party-binaries.sh /usr/local/bin/third-party-binaries.sh
RUN . /usr/local/bin/third-party-binaries.sh && \
    curl -fL "https://github.com/TecharoHQ/anubis/releases/download/v${THIRD_PARTY_ANUBIS_VERSION}/anubis-${THIRD_PARTY_ANUBIS_VERSION}-linux-${TARGETARCH}.tar.gz" -o /tmp/anubis.tar.gz && \
    verify_third_party_sha256 /tmp/anubis.tar.gz anubis "${TARGETARCH}" && \
    tar -xzf /tmp/anubis.tar.gz -C /app --strip-components=2 "anubis-${THIRD_PARTY_ANUBIS_VERSION}-linux-${TARGETARCH}/bin/anubis" && \
    rm /tmp/anubis.tar.gz && \
    chmod +x /app/anubis && \
    curl -fL "https://github.com/oauth2-proxy/oauth2-proxy/releases/download/v${THIRD_PARTY_OAUTH2_PROXY_VERSION}/oauth2-proxy-v${THIRD_PARTY_OAUTH2_PROXY_VERSION}.linux-${TARGETARCH}.tar.gz" -o "/tmp/oauth2-proxy-v${THIRD_PARTY_OAUTH2_PROXY_VERSION}.linux-${TARGETARCH}.tar.gz" && \
    verify_third_party_sha256 "/tmp/oauth2-proxy-v${THIRD_PARTY_OAUTH2_PROXY_VERSION}.linux-${TARGETARCH}.tar.gz" oauth2-proxy "${TARGETARCH}" && \
    tar -xzf "/tmp/oauth2-proxy-v${THIRD_PARTY_OAUTH2_PROXY_VERSION}.linux-${TARGETARCH}.tar.gz" -C /app --strip-components=1 "oauth2-proxy-v${THIRD_PARTY_OAUTH2_PROXY_VERSION}.linux-${TARGETARCH}/oauth2-proxy" && \
    rm "/tmp/oauth2-proxy-v${THIRD_PARTY_OAUTH2_PROXY_VERSION}.linux-${TARGETARCH}.tar.gz" && \
    chmod +x /app/oauth2-proxy

# Install dependencies before the source tree: editing backend code must not
# invalidate the dependency layer. A package.json/yarn.lock change still does.
COPY backend/package.json backend/yarn.lock backend/.yarnrc.yml ./
RUN yarn install --frozen-lockfile --production=true && \
    yarn cache clean && \
    find node_modules -name "*.map" -delete && \
    rm -rf node_modules/better-sqlite3/deps/sqlite3 && \
    find /app/node_modules -name "*.node" -type f -exec strip -s {} \; && \
    find /app/node_modules -name "*.node" -type f -exec file {} \;

# Copy the source last so this layer alone is invalidated by code changes.
COPY backend /app


# ==========================================
# Final Stage
# ==========================================
FROM ${SHIELDPM_NGINX_IMAGE}
SHELL ["/bin/bash", "-eo", "pipefail", "-c"]
ENV NODE_ENV=production GEOIP_AUTO_UPDATE=true
COPY scripts/setup-node-apt.sh /usr/local/bin/setup-node-apt.sh
RUN bash /usr/local/bin/setup-node-apt.sh && \
    apt-get install -y --no-install-recommends nodejs && \
    node --version | grep -E '^v26\.' && \
    rm -rf /var/lib/apt/lists/*


# --- Copy Artifacts ---

# From Backend & Frontend
COPY --from=backend  /app      /app
COPY LICENSE THIRD-PARTY-NOTICES.md /app/
COPY --from=backend  /app/anubis /usr/local/bin/anubis
COPY --from=backend  /app/oauth2-proxy /usr/local/bin/oauth2-proxy
COPY --from=frontend /app/dist /html/frontend

# Static Files
COPY rootfs /

# Terminal assets are bundled from the pinned frontend dependencies instead of
# a mutable CDN. Keep this list in sync with rootfs/html/terminal/index.html.
COPY --from=frontend /app/node_modules/@xterm/xterm/lib/xterm.js /html/terminal/vendor/xterm.js
COPY --from=frontend /app/node_modules/@xterm/xterm/css/xterm.css /html/terminal/vendor/xterm.css
COPY --from=frontend /app/node_modules/@xterm/addon-fit/lib/addon-fit.js /html/terminal/vendor/addon-fit.js
COPY --from=frontend /app/node_modules/@xterm/addon-web-links/lib/addon-web-links.js /html/terminal/vendor/addon-web-links.js

# --- Runtime dependencies: GeoIP updates and WireGuard ---
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    libmaxminddb0 \
    mariadb-client \
    postgresql-client \
    wireguard-tools \
    iproute2 \
    iptables \
    wireguard-go \
    procps \
    && rm -rf /var/lib/apt/lists/*

# --- Setup ---
WORKDIR /app
RUN echo "exit 101" > /usr/sbin/policy-rc.d && chmod +x /usr/sbin/policy-rc.d && \
    # Helper Scripts
    # NOTE: These scripts are specific to ShieldPM logic, so we keep pulling them here or bundled in backend
    # If they are generic, they could move to base, but they seem app-specific or small enough.
    # We'll re-download them to be safe, or if they were in base we wouldn't need to.
    # The base image already has certbot-ocsp-fetcher and nginxbeautifier.
    # So we only need to link the app specific scripts.
    #
    # Symlinks & Permissions
    ln -s /app/password-reset.js /usr/local/bin/password-reset.js && \
    ln -s /app/sqlite-vaccum.js /usr/local/bin/sqlite-vaccum.js && \
    ln -s /app/index.js /usr/local/bin/index.js && \
    chmod +x /usr/local/bin/* && \
    mkdir -p /var/log/nginx && \
    find /tmp -mindepth 1 -delete

ENTRYPOINT ["tini", "-g", "--", "entrypoint.sh"]
HEALTHCHECK --start-period=300s CMD ["healthcheck.sh"]
