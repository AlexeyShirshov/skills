"""The .NET overlay inherits the base evidence root and adds no path of its own.

The base contract owns `.pdca/<task>/rv<k>/` and the persistence rule. The
overlay stores proof there and builds the original candidate in its checkout.

Run:
    python3 -m unittest discover -s tests/pdca-dotnet -p 'test_*.py' -v
"""

from __future__ import annotations

import re
import unittest
from pathlib import Path

SKILL = Path(__file__).resolve().parents[2] / "skills/pdca-dotnet" / "SKILL.md"


def norm(text: str) -> str:
    return re.sub(r"\s+", " ", text.replace("`", "")).strip()


class EvidenceInheritanceTest(unittest.TestCase):
    def setUp(self) -> None:
        self.raw = SKILL.read_text(encoding="utf-8")
        self.text = norm(self.raw).lower()

    def test_dispatchable_evidence_sections_have_unique_headings_and_bodies(self) -> None:
        for heading in (
            "## .NET toolchain and commands",
            "### Tests are judged on the applicable complete scope",
            "### Coverage comparison and report reuse",
            "### Freeze order and line endings",
            "### Integration lane",
            "### Test host safety (DO and CHECK)",
        ):
            with self.subTest(heading=heading):
                lines = self.raw.splitlines()
                self.assertEqual(1, lines.count(heading))
                next_line = next(line for line in lines[lines.index(heading) + 1:] if line.strip())
                self.assertFalse(next_line.startswith("#"), "section has no introductory evidence")

    def test_overlay_declares_no_evidence_path_of_its_own(self) -> None:
        for token in (
            "no separate counter, gate, status record or evidence path",
            "in the base evidence_root and current cycle record",
        ):
            with self.subTest(token=token):
                self.assertIn(token, self.text)

    def test_build_evidence_is_persisted_without_copying_the_candidate(self) -> None:
        self.assertIn("build the original candidate in its checkout", self.text)
        self.assertIn("persist evidence, not a project copy", self.text)
        self.assertIn("keep product files in place", self.text)
        self.assertIn("record candidate identity in place", self.text)
        self.assertNotIn("byte copy", self.text)

    def test_the_old_mandated_path_wording_does_not_return(self) -> None:
        self.assertNotIn("or mandated evidence path", self.text)


if __name__ == "__main__":
    unittest.main()
