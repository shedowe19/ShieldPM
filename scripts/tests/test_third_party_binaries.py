"""Pin and verify the Anubis/OAuth2 downloads without touching the network."""

from pathlib import Path
import hashlib
import subprocess
import tempfile
import unittest

REPO = Path(__file__).resolve().parents[2]
HELPER = REPO / "rootfs/usr/local/bin/third-party-binaries.sh"
DOCKERFILE = REPO / "Dockerfile"
INSTALLER = REPO / "scripts/install.sh"
CADDYFILE = REPO / "caddy/Dockerfile"


class ThirdPartyBinaryTests(unittest.TestCase):
    def shell(self, program, *arguments):
        return subprocess.run(
            ["bash", "-c", '. "$1"; shift; ' + program, "test", str(HELPER), *map(str, arguments)],
            text=True,
            capture_output=True,
        )

    def test_every_supported_architecture_has_a_pinned_sha256(self):
        for artifact in ("anubis", "oauth2-proxy"):
            for arch in ("amd64", "arm64"):
                with self.subTest(artifact=artifact, arch=arch):
                    result = self.shell('third_party_sha256 "$1" "$2"', artifact, arch)
                    self.assertEqual(result.returncode, 0, result.stderr)
                    digest = result.stdout.strip()
                    self.assertRegex(digest, r"^[0-9a-f]{64}$")

    def test_unknown_artifact_or_architecture_fails_closed(self):
        result = self.shell('third_party_sha256 anubis riscv64')
        self.assertNotEqual(result.returncode, 0)

    def test_generic_verification_accepts_and_rejects_fixtures(self):
        with tempfile.TemporaryDirectory() as temporary:
            fixture = Path(temporary) / "artifact.tar.gz"
            fixture.write_bytes(b"fixture")
            digest = hashlib.sha256(fixture.read_bytes()).hexdigest()
            result = self.shell('verify_file_sha256 "$1" "$2" fixture', fixture, digest)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn("Verified fixture SHA-256", result.stdout)

            result = self.shell('verify_file_sha256 "$1" "$2" fixture', fixture, "0" * 64)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("SHA-256 mismatch", result.stderr)
            self.assertFalse(fixture.exists())

    def test_installer_and_docker_verify_the_pinned_downloads(self):
        installer = INSTALLER.read_text()
        dockerfile = DOCKERFILE.read_text()
        for source in (installer, dockerfile):
            self.assertIn("third-party-binaries.sh", source)
            self.assertIn("THIRD_PARTY_ANUBIS_VERSION", source)
            self.assertIn("THIRD_PARTY_OAUTH2_PROXY_VERSION", source)
            self.assertIn("verify_third_party_sha256", source)
        self.assertRegex(
            CADDYFILE.read_text(),
            r"FROM caddy:2\.11\.4@sha256:[0-9a-f]{64}",
        )


if __name__ == "__main__":
    unittest.main()
