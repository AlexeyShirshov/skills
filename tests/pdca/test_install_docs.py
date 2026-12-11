"""Install docs: the checkout commands cover the whole family and copy full skills.

The family is exactly five skills (`skills/pdca*/SKILL.md`): the base/entry `pdca`, the
two overlays (`pdca-coder`, `pdca-dotnet`) and the two forms (`pdca-collection`,
`pdca-incremental`).  `pdca-entry` was deleted, so an install command, an `npx` list or a
prose sentence that still mentions it is a stale artefact — a fresh host would look for a
skill that no longer exists.

Guards two install defects:

* an install list (checkout `cp`, README `npx`) that silently drops one of the five;
* the install docs omitting the skill references that roles need at runtime.

The guards parse the shell commands and the explicit `npx skills add` list instead of
looking for a skill name anywhere in the text, and they match per sentence — no full
phrase snapshots, so the docs stay editable.

Run:
    python3 -m unittest discover -s tests/pdca -p 'test_*.py' -v
"""

from __future__ import annotations

import re
import shlex
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]

# Every skill the repository ships (a directory with a SKILL.md entry point).
SHIPPED = sorted(
    path.parent.name for path in REPO.glob("skills/pdca*/SKILL.md")
)
EXPECTED_SHIPPED = [
    "pdca", "pdca-coder", "pdca-collection", "pdca-dotnet", "pdca-incremental",
]

CHECKOUT_DOCS = ("README.md", "docs/install.md", "docs/ru/install.md")
INSTALL_FILES = ("docs/install.md", "docs/ru/install.md", "docs/install-prompt.md")

def read(rel: str) -> str:
    return (REPO / rel).read_text(encoding="utf-8")


def fenced_blocks(text: str) -> list[str]:
    return re.findall(r"```[a-zA-Z]*\n(.*?)```", text, re.S)


def shell_lines(text: str) -> list[list[str]]:
    """Split fenced blocks into `shlex`-parsed commands, joining `\\` continuations."""
    out: list[list[str]] = []
    for block in fenced_blocks(text):
        joined = re.sub(r"\\\s*\n", " ", block)
        for line in joined.splitlines():
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            try:
                out.append(shlex.split(line))
            except ValueError:
                continue
    return out


def copy_commands(text: str) -> list[tuple[list[str], str]]:
    """`(sources, destination)` for every `cp -r … <dest>` in the doc's fenced blocks."""
    found: list[tuple[list[str], str]] = []
    for argv in shell_lines(text):
        if not argv or argv[0] != "cp" or "-r" not in argv[1:]:
            continue
        operands = [part for part in argv[1:] if not part.startswith("-")]
        if len(operands) < 2:
            continue
        found.append((operands[:-1], operands[-1]))
    return found


def expand_sources(sources: list[str]) -> set[str]:
    """Resolve explicit paths and `skills/pdca*` globs to shipped skill ids."""
    covered: set[str] = set()
    for source in sources:
        if any(char in source for char in "*?["):
            matches = REPO.glob(source)
        else:
            matches = [REPO / source]
        for match in matches:
            if (match / "SKILL.md").is_file():
                covered.add(match.name)
    return covered


class ShippedFamilyTest(unittest.TestCase):
    def test_shipped_family_is_the_five_expected_skills(self) -> None:
        self.assertEqual(EXPECTED_SHIPPED, SHIPPED)

    def test_docs_do_not_mention_the_removed_umbrella(self) -> None:
        problems = [
            rel for rel in CHECKOUT_DOCS + INSTALL_FILES if "pdca-entry" in read(rel)
        ]
        self.assertEqual([], problems, "stale `pdca-entry` mention in %r" % (problems,))

    def test_readme_documents_installed_role_assets(self) -> None:
        # The install is not only SKILL.md: the roles and the runner travel with it.
        text = read("README.md")
        for role in ("pdca-orchestrator", "pdca-planner", "pdca-executor", "pdca-check"):
            with self.subTest(role=role):
                self.assertIn(role, text)


class CheckoutCommandTest(unittest.TestCase):
    def test_every_checkout_copy_command_covers_the_shipped_family(self) -> None:
        problems: list[str] = []
        commands = 0
        for rel in CHECKOUT_DOCS:
            for sources, dest in copy_commands(read(rel)):
                if not dest.rstrip("/").endswith("skills"):
                    continue
                commands += 1
                missing = sorted(set(SHIPPED) - expand_sources(sources))
                if missing:
                    problems.append(
                        "%s: cp to %s omits %s" % (rel, dest, ", ".join(missing))
                    )
        self.assertGreater(commands, 0, "no checkout copy command found in the docs")
        self.assertEqual([], problems, "\n".join(problems))

    def test_readme_explicit_install_list_covers_the_family(self) -> None:
        names = set()
        for block in fenced_blocks(read("README.md")):
            for line in block.splitlines():
                match = re.search(
                    r"npx\s+skills\s+add\s+\S+@([A-Za-z0-9._-]+)", line
                )
                if match:
                    names.add(match.group(1))
        self.assertTrue(names, "README has no explicit `npx skills add` list")
        self.assertEqual([], sorted(set(SHIPPED) - names), "README install list omits skills")


class RuntimeReferencesTest(unittest.TestCase):
    def test_install_docs_copy_references_with_the_skill(self) -> None:
        for rel in INSTALL_FILES:
            with self.subTest(file=rel):
                text = read(rel)
                self.assertIn("`references/`", text)
                self.assertNotRegex(text, r"\bpython(?:3)?\b[^\n]*\.pdca/scripts/")


if __name__ == "__main__":
    unittest.main()
