#!/usr/bin/env bash
# Pinned third-party binaries shared by the Docker build and the native installer.
#
# Versions and SHA-256 digests must move together. Update both here, run the
# download through `verify_third_party_sha256`, and record the change in
# SECURITY-SUPPLYCHAIN.md. An unknown artifact or architecture fails closed.

# shellcheck disable=SC2034 # Sourced by the Dockerfile and install.sh.
THIRD_PARTY_ANUBIS_VERSION="1.27.0"
# shellcheck disable=SC2034 # Sourced by the Dockerfile and install.sh.
THIRD_PARTY_OAUTH2_PROXY_VERSION="7.15.3"

third_party_sha256() {
    local artifact=$1 arch=$2
    case "$artifact:$arch" in
        anubis:amd64) printf '%s\n' "092f92b1710ee2eb208f019733f6ce06cbc041884272340bea13635a4515c357" ;;
        anubis:arm64) printf '%s\n' "3091be707f9454d172cbe611f36ea74046701d735b4a574c99cee6e41884ecb1" ;;
        oauth2-proxy:amd64) printf '%s\n' "0ae5a43adde4d6c5081ba018e70a76041f496377b12a173da36b419082dd1ab6" ;;
        oauth2-proxy:arm64) printf '%s\n' "62452322a71e958d4d6911f799bc07921212a5f3bc45e39b63746e422d52ea33" ;;
        *) return 1 ;;
    esac
}

verify_file_sha256() {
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

verify_third_party_sha256() {
    local file=$1 artifact=$2 arch=$3 expected
    if ! expected=$(third_party_sha256 "$artifact" "$arch"); then
        echo "ERROR: no pinned SHA-256 for $artifact on $arch." >&2
        return 1
    fi
    verify_file_sha256 "$file" "$expected" "$artifact ($arch)"
}
