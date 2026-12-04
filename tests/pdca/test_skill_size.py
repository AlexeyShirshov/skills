"""Keep every repository SKILL.md below 50,000 bytes for the skill loader."""

from __future__ import annotations

import os
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LIMIT_BYTES = 50_000


class SkillSizeTest(unittest.TestCase):
    def test_each_skill_stays_under_50kb(self) -> None:
        # Include new skills before staging, but ignore installed dependencies.
        files = subprocess.check_output(
            [
                "git", "ls-files", "-z", "--cached", "--others", "--exclude-standard",
                "--", ":(glob)**/SKILL.md",
            ],
            cwd=ROOT,
        )
        paths = (ROOT / name for name in os.fsdecode(files).split("\0") if name)
        skills = [path for path in paths if path.is_file()]  # Omit local deletions.
        self.assertTrue(skills, "No SKILL.md files found")
        for skill in skills:
            with self.subTest(skill=skill.relative_to(ROOT).as_posix()):
                self.assertLess(skill.stat().st_size, LIMIT_BYTES)


if __name__ == "__main__":
    unittest.main()
