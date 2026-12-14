"""Collection-specific closure and scope, plus inherited ACT handoff."""
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class CollectionRetrospectiveTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        skill = (ROOT / "skills/pdca-collection/SKILL.md").read_text()
        cls.body = skill.split("#### Collection retrospective\n", 1)[1].split("\n## ", 1)[0]

    def require(self, *fragments):
        for fragment in fragments:
            self.assertIn(fragment, self.body)

    def test_collection_has_a_separate_lessons_section(self):
        self.require("`## Lessons learned` as `pending` at creation", "preserves the raw report",
                     "read-only parent `pdca-check` in retrospective mode", "Executor stores")

    def test_every_terminal_outcome_closes_the_parent_retrospective(self):
        self.require("Once per actually completed invocation", "after freezing the result",
                     "accepted, partial, blocked/incomplete, STOP, early failure or refusal",
                     "Create the authorized record on early closure", "no new CHECK, attempt")

    def test_reentry_appends_without_overwriting_completed_lessons(self):
        self.require("linked to closure in `## Progress log`", "appending on authorized re-entry")

    def test_parent_only_scope_excludes_child_lessons(self):
        self.require("collection instructions, parent status and own orchestration evidence",
                     "barrier, grouping, handoffs, integration/verification routing, bookkeeping",
                     "never aggregate child lessons or evaluate domain results",
                     "Parent-child interactions may evidence a parent defect")

    def test_intermediate_boundaries_do_not_duplicate_it(self):
        self.require("approval wait, pause/checkpoint, session end, child closure or failed probe alone does not complete the parent",
                     "no extra parent retrospective runs per item, group or phase")

    def test_independent_of_an_item_act(self):
        self.require("Item ACT retains its inherited retrospective")

    def test_missing_retrospective_is_an_explicit_closure_blocker(self):
        self.require("Missing dispatch/report/destination leaves `pending` and an explicit closure blocker",
                     "preserve the substantive outcome", "or substitute analysis")

    def test_retrospective_handoff_is_not_a_candidate_check(self):
        self.require("§Retrospective (mandatory, ACT)", "only the full ACT retrospective section", "not `check.md`")
        act = (ROOT / "skills/pdca/references/act.md").read_text()
        self.assertIn("\n## Retrospective (mandatory, ACT)\n", act)

    def test_docs_preserve_result_and_append_in_both_languages(self):
        for path, fragments in {
            "docs/pdca-collection.md": ("parent-only retrospective", "append the new report", "not task results or child lessons"),
            "docs/ru/pdca-collection.md": ("родительскую ретроспективу", "не заменяя прежние записи", "не уроки дочерних циклов"),
        }.items():
            text = (ROOT / path).read_text()
            for fragment in ("`## Lessons learned`", "CHECK: not run", "closure blocker", *fragments):
                self.assertIn(fragment, text)
