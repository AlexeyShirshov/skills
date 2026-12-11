"""Keep maintainer tooling out of the directories copied by skills installers."""

import unittest
from pathlib import Path


SKILLS = Path(__file__).resolve().parents[2] / "skills"
FAMILY = ("pdca", "pdca-coder", "pdca-collection", "pdca-dotnet", "pdca-incremental")
SCRIPT_SUFFIXES = {".py", ".sh", ".bash", ".ps1", ".cmd", ".bat", ".js", ".mjs", ".cjs", ".ts"}


class SkillPayloadTest(unittest.TestCase):
    def test_install_roots_contain_no_scripts(self):
        for name in FAMILY:
            with self.subTest(skill=name):
                skill = SKILLS / name
                self.assertTrue((skill / "SKILL.md").is_file())
                for path in skill.rglob("*"):
                    if not path.is_file() or "__pycache__" in path.parts:
                        continue
                    relative = path.relative_to(skill)
                    self.assertNotIn("scripts", relative.parts, str(relative))
                    self.assertNotIn(path.suffix, SCRIPT_SUFFIXES, str(relative))
                self.assertEqual(
                    [],
                    [
                        path.relative_to(skill).as_posix()
                        for path in (skill / "tests").rglob("*")
                        if path.is_file() and "__pycache__" not in path.parts
                    ],
                )
