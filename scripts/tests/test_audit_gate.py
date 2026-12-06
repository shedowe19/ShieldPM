"""The dependency audit gate must block High/Critical and fail closed."""

import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

REPO = Path(__file__).resolve().parents[2]
SCRIPT = REPO / "scripts/ci/audit-dependencies.mjs"


def advisory(severity, module, title="test advisory"):
    return {
        "type": "auditAdvisory",
        "data": {
            "resolution": {"path": f"root>{module}"},
            "advisory": {
                "id": 1,
                "severity": severity,
                "module_name": module,
                "title": title,
                "patched_versions": ">=1.0.1",
            },
        },
    }


class AuditGateTests(unittest.TestCase):
    def run_gate(self, events):
        with tempfile.TemporaryDirectory() as temporary:
            report = Path(temporary) / "audit.ndjson"
            report.write_text("\n".join(json.dumps(event) for event in events) + "\n")
            return subprocess.run(
                [shutil.which("node"), str(SCRIPT), "fixture", str(report)],
                text=True,
                capture_output=True,
            )

    def test_blocks_high_and_critical_advisories(self):
        for severity in ("high", "critical"):
            with self.subTest(severity=severity):
                result = self.run_gate(
                    [
                        {"type": "auditSummary", "data": {"vulnerabilities": {severity: 1}}},
                        advisory(severity, "example-package"),
                    ]
                )
                self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
                self.assertIn("BLOCKING", result.stderr)
                self.assertIn("example-package", result.stderr)

    def test_allows_lower_severities(self):
        result = self.run_gate(
            [
                {"type": "auditSummary", "data": {"vulnerabilities": {"moderate": 1}}},
                advisory("moderate", "example-package"),
            ]
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("dependency_audit=PASS", result.stdout)

    def test_fails_closed_without_a_summary(self):
        result = self.run_gate([advisory("low", "example-package")])
        self.assertEqual(result.returncode, 1)
        self.assertIn("refusing to pass", result.stderr)


if __name__ == "__main__":
    unittest.main()
