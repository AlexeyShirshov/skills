"""Regression guards: the campaign's own retrospective and the per-step one.

The campaign form inherits the base skeleton demoted under each step, so its
``#### Lessons learned`` is pending at step creation and finished in ACT,
including a terminal STOP.  The container also carries a distinct top-level
``## Lessons learned``: the final retrospective of the campaign skill's *own*
invocation, for every terminal outcome, kept apart from the step records and
not aggregated from them.  No new role, log, phase or counter is introduced.

Run:
    python3 -m unittest discover -s tests/pdca-incremental -p 'test_*.py' -v
"""

from __future__ import annotations

import re
import unittest
from pathlib import Path

SKILL_DIR = Path(__file__).resolve().parents[2] / "skills/pdca-incremental"
SKILL = SKILL_DIR / "SKILL.md"
ACT = SKILL_DIR.parent / "pdca/references/act.md"
DOC = SKILL_DIR.parents[1] / "docs/pdca-incremental.md"
DOC_RU = SKILL_DIR.parents[1] / "docs/ru/pdca-incremental.md"
GUIDE = SKILL_DIR.parents[1] / "docs/pdca-guide.md"
GUIDE_RU = SKILL_DIR.parents[1] / "docs/ru/pdca-guide.md"

CONTAINER_ORDER = (
    "## Campaign state",
    "## Original task",
    "## Preparation record",
    "## Baseline record",
    "## Checkpoint",
    "## Step records",
    "## Campaign outcome",
    "## Lessons learned",
    "## Progress log",
)


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def norm(text: str) -> str:
    return re.sub(r"\s+", " ", text.replace("`", "").replace("*", "")).strip().lower()


def container_headings(text: str) -> list[str]:
    """The fixed section order, read from the first fenced text block listing it."""
    blocks = re.findall(r"```text\n(.*?)```", text, re.DOTALL)
    for block in blocks:
        lines = [
            re.split(r"\s{2,}#", line.strip())[0].strip()
            for line in block.splitlines()
            if line.strip()
        ]
        if lines and lines[0].startswith("## Campaign state"):
            return lines
    return []


def guide_container_headings(text: str) -> list[str]:
    """The section order from the guide's inline enumeration of the container."""
    match = re.search(r"—\s*((?:`## [^`]+`(?:,\s*)?)+)", text)
    if not match:
        return []
    return [f"## {name.strip()}" for name in re.findall(r"`## ([^`]+)`", match.group(1))]


class IncrementalRetrospectiveTest(unittest.TestCase):
    def setUp(self) -> None:
        self.text = read(SKILL)
        self.body = norm(self.text)

    def test_per_step_act_runs_the_base_retrospective(self) -> None:
        self.assertIn("per-step act (including terminal stop) closes its own pending #### lessons learned", self.body)
        self.assertIn("in the same file", self.body)
        self.assertIn("scope withdrawal without a candidate or verdict is an exception", self.body)
        self.assertIn("references/act.md §retrospective (mandatory, act)", self.body)
        self.assertIn("in retrospective mode with only that complete section inline", self.body)
        self.assertIn("not check.md", self.body)
        self.assertIn("inline the complete ../pdca/references/check.md", self.body)

    def test_shared_event_log_remains_single(self) -> None:
        self.assertIn("base status skeleton", self.body)
        self.assertIn("demoted under each ### step <id>", self.body)
        self.assertIn("exactly one event log, ## progress log, last", self.body)
        self.assertIn("the demoted #### progress log points to it", self.body)
        self.assertIn("no per-step files, parallel todo or duplicate chronology", self.body)

    def test_container_carries_a_distinct_top_level_lessons_section(self) -> None:
        for path in (SKILL, DOC, DOC_RU):
            with self.subTest(path=path.name):
                order = container_headings(read(path))
                self.assertEqual(list(CONTAINER_ORDER), order)
                self.assertEqual(
                    order.index("## Lessons learned"),
                    order.index("## Campaign outcome") + 1,
                )
                self.assertLess(
                    order.index("## Lessons learned"), order.index("## Progress log")
                )

    def test_guide_documents_the_same_section_order(self) -> None:
        for path in (GUIDE, GUIDE_RU):
            with self.subTest(path=path.name):
                self.assertEqual(
                    list(CONTAINER_ORDER), guide_container_headings(read(path))
                )

    def test_campaign_level_retrospective_covers_every_outcome(self) -> None:
        trigger = self.body.split("trigger once per actually completed invocation:", 1)[1].split("checkpoints,", 1)[0]
        for token in ("met", "limited", "unreachable", "blocked", "stopped",
                      "pre-step refusal/failure", "no invented step or check",
                      "independently completed preparation-only dispatch returning preparation_handoff"):
            with self.subTest(token=token):
                self.assertIn(token, trigger)

    def test_pause_and_open_invocation_are_not_completion(self) -> None:
        exclusions = self.body.split("checkpoints, pauses, approval waits", 1)[1].split("resume of a paused invocation", 1)[0]
        for token in ("session endings alone", "step closure", "preparation continuing into execution", "not completion"):
            self.assertIn(token, exclusions)
        self.assertIn("uses the same pending slot", self.body)
        self.assertIn("status: running with disposition: paused", self.body)

    def test_preparation_only_lessons_live_in_the_preparation_document(self) -> None:
        prep = self.body.split("for preparation-only completion persist", 1)[1].split("## campaign cycle", 1)[0]
        for token in ("## lessons learned", "immutable preparation document", "same authorized preparation_ref",
                      "no standalone path, log or runtime status", "freeze the substantive result first",
                      "authorized new revision", "never mutate the published one",
                      "retain the result and ready state", "neither readiness nor execution approval",
                      "not copied into later runtime status"):
            with self.subTest(token=token):
                self.assertIn(token, prep)

    def test_reentry_appends_without_overwriting_completed_lessons(self) -> None:
        self.assertIn("on authorized re-entry append to the same section", self.body)
        self.assertIn("retaining prior entries and linking the existing log's closure event", self.body)

    def test_parent_only_scope_excludes_child_lessons(self) -> None:
        for token in ("own invocation", "preparation, bootstrap, step routing/handoffs, bookkeeping, counters, recovery",
                      "evidenced instruction defects", "shared parent-only evidence and output rules",
                      "do not aggregate or assess child results"):
            self.assertIn(token, self.body)
        shared = self.shared_retrospective()
        self.assertRegex(shared, r"parent.{0,100}(?:only|scope)|own (?:invocation|operation|process)")
        self.assertRegex(shared, r"no[^.]{0,100}(?:verdict|verification)")
        self.assertIn("pdca-check", shared)

    def test_failed_dispatch_fails_closed(self) -> None:
        self.assertIn("shared pending/closure-blocker rule with no fallback analysis", self.body)
        self.assertIn("closure blocker", self.shared_retrospective())

    def shared_retrospective(self) -> str:
        return norm(read(ACT).split("## Retrospective (mandatory, ACT)", 1)[1].split("\n## ", 1)[0])


class IncrementalDocsTest(unittest.TestCase):
    """Both languages document the demoted per-step and the parent retrospective."""

    def test_docs_carry_the_step_lesson(self) -> None:
        for path in (DOC, DOC_RU):
            body = norm(read(path))
            with self.subTest(path=path.name):
                self.assertIn("#### lessons learned", body)
                self.assertIn("check: not run", body)
                self.assertIn("retrospective", body)

    def test_docs_carry_the_campaign_level_lesson(self) -> None:
        for path in (DOC, DOC_RU):
            body = norm(read(path))
            with self.subTest(path=path.name):
                self.assertIn("## lessons learned", body)
                self.assertIn("closure blocker", body)
        en = norm(read(DOC))
        ru = norm(read(DOC_RU))
        with self.subTest(path=DOC.name):
            self.assertIn("final retrospective of its own invocation", en)
            self.assertIn("preparation-only dispatch", en)
            self.assertIn("preparation document revision", en)
            self.assertIn("for a genuinely completed preparation-only dispatch only, the final ## lessons learned metadata", en)
            self.assertIn("published under the same authorized preparation_ref path as the preparation result", en)
            self.assertIn("completed lesson entries are kept", en)
            self.assertIn("not task results", en)
        with self.subTest(path=DOC_RU.name):
            self.assertIn("финальная ретроспектива собственного вызова", ru)
            self.assertIn("диспетчеризации только с подготовкой", ru)
            self.assertIn("ревизии документа подготовки", ru)
            self.assertIn("только для действительно завершённой диспетчеризации с одной подготовкой", ru)
            self.assertIn("по тому же разрешённому пути", ru)
            self.assertIn("завершённые записи уроков сохраняются", ru)
            self.assertIn("не результаты задачи", ru)


if __name__ == "__main__":
    unittest.main()
