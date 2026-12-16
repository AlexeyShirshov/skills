"""Regression guards: CHECK's evidence lives in the cycle's `.pdca` evidence root.

A cycle once ended with the only raw log in a scratch directory outside the project
(`/tmp/opencode`): `pdca-check` reads `.pdca/**` only, could not reach it, and the
evidence had to be re-gathered.  The contract now closes that hole in three linked
places, and these static guards keep all three honest:

* the base §Workspace and durable status is the single source — an explicit
  `evidence_root` in every DO dispatch, and evidence persisted there instead of a
  scratch-only copy;
* `pdca-executor` receives the root and persists full logs under it, while
  temporary scratch outside `.pdca/` stays allowed beside the persisted copy;
* the driver's DO transport names the root and defers the rule to the base, which refuses
  scratch-only evidence and a pointer CHECK cannot read.

Mirror parity is not retested here: `sync_role_assets.py --check` is the
authoritative guard (asserted in ``test_role_assets.py``).

A **product file** itself is never relocated into `.pdca/`; separate artefacts
live under the root only when the chosen method needs them.

Run:
    python3 -m unittest discover -s tests/pdca -p 'test_*.py' -v
"""

from __future__ import annotations

import re
import unittest
from pathlib import Path

SKILL_DIR = Path(__file__).resolve().parents[2] / "skills/pdca"
REPO = Path(__file__).resolve().parents[2]
BASE = SKILL_DIR / "SKILL.md"
EXECUTOR = SKILL_DIR / "assets/opencode-agents/pdca-executor.md"
CHECK_ASSET = SKILL_DIR / "assets/opencode-agents/pdca-check.md"
CHECK_REF = SKILL_DIR / "references/check.md"
DRIVER_REF = SKILL_DIR / "references/driver.md"


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def norm(text: str) -> str:
    return re.sub(r"\s+", " ", text.replace("`", "").replace("*", "")).strip().lower()


def raw_section(text: str, start_marker: str, end_marker: str) -> str:
    start = text.index(start_marker)
    end = text.index(end_marker, start + len(start_marker))
    return text[start:end]


def section(text: str, start_marker: str, end_marker: str) -> str:
    return norm(raw_section(text, start_marker, end_marker))


def paragraph(text: str, starts_with: str) -> str:
    for part in re.split(r"\n\s*\n", text):
        if norm(part).startswith(starts_with):
            return norm(part)
    raise AssertionError("no paragraph starting with %r" % starts_with)


def bullet(text: str, marker: str) -> str:
    """One bullet of a tight list: from `marker` to the next top-level bullet."""
    start = text.index(marker)
    rest = text[start + len(marker):]
    end = re.search(r"\n- ", rest)
    return norm(marker + (rest[:end.start()] if end else rest))


class EvidenceOnlyAcceptanceTest(unittest.TestCase):

    def test_refresh_observations_by_dependency_not_manifest(self) -> None:
        identity = section(read(CHECK_REF), "## Candidate identity", "## Assess the criteria")
        self.assertIn("relevant hashes", identity)
        self.assertIn("only for changed files and dependent claims", identity)
        self.assertIn("never relabel stale quotes", identity)
        self.assertIn("refreshed or reused", norm(read(SKILL_DIR / "references/handoff.md")))
        counters = section(read(BASE), "### State machine and counters", "### Phase contracts")
        self.assertIn("increment only when a corrective do actually starts", counters)
        self.assertIn("repairing receipts is evidence work, even at n=3", counters)

    def test_exact_indirect_proof_preserves_the_requirement(self) -> None:
        plan = section(read(SKILL_DIR / "references/plan.md"), "### Observability before freeze", "### Key assumptions")
        self.assertIn("independent check in this cycle", plan)
        self.assertIn("preserve the frozen report, candidate, revision, attempts and spent allowances", plan)
        proof = paragraph(read(CHECK_REF), "equivalent proof")
        self.assertIn("record the deviation", proof)
        self.assertIn("no failing case fits the observations", proof)
        self.assertIn("respect any required method or artifact", proof)
        mapping = paragraph(read(SKILL_DIR.parent / "pdca-dotnet/SKILL.md"), "if discovery and results")
        self.assertIn("unique display name", mapping)
        self.assertIn("full one-to-one coverage", mapping)
        self.assertIn("collisions or missing links", mapping)

    def test_behavior_is_accepted_on_execution_not_source(self) -> None:
        rule = paragraph(read(CHECK_REF), "check is acceptance")
        self.assertIn("not a general code review", rule)
        self.assertIn("tests or direct execution", rule)
        self.assertIn("source text and a successful build alone do not prove behavior", rule)
        plan = norm(read(SKILL_DIR / "references/plan.md"))
        self.assertIn("observable outcomes under relevant conditions", plan)

    def test_product_files_are_not_copied_or_required(self) -> None:
        rule = section(read(CHECK_REF), "## Evidence packaging", "## Candidate identity")
        self.assertIn("do not copy or stage changed product files or diffs", rule)
        self.assertIn("check neither requests changed files", rule)
        self.assertIn("do not request file copies or direct product access", norm(read(CHECK_ASSET)))
        integration = norm(read(SKILL_DIR.parent / "pdca-collection/SKILL.md"))
        self.assertIn("do not stage file copies or diffs for check", integration)
        self.assertNotIn("snapshot/", integration)

    def test_large_generated_outputs_use_machine_evidence(self) -> None:
        rule = paragraph(read(CHECK_REF), "do not inline a file inventory")
        self.assertIn("machine check that runs against the candidate in place", rule)
        self.assertIn("files expected and examined", rule)
        self.assertIn("sampling is not proof of full coverage", rule)


class BaseContractTest(unittest.TestCase):
    """The evidence-root rule has one home: the base workspace section."""

    def setUp(self) -> None:
        self.text = read(BASE)
        self.window = ("### Workspace and durable status", "### Effort and time policy")
        self.workspace = section(self.text, *self.window)

    def test_workspace_defines_the_explicit_evidence_root(self) -> None:
        for token in (
            "evidence root",
            "evidence_root",
            "every do dispatch",
            "check-directed re-gather",
            "contract default .pdca/<task>/rv<k>/",
            "attempts under attempts/",
        ):
            with self.subTest(token=token):
                self.assertIn(token, self.workspace)

    def test_evidence_is_persisted_even_when_scratch_is_used(self) -> None:
        for token in (
            "persisted there",
            "full logs",
            "temporary scratch files may live outside .pdca/",
            "never the only source",
            "written under evidence_root before do returns",
        ):
            with self.subTest(token=token):
                self.assertIn(token, self.workspace)

    def test_the_persistence_reason_is_checks_scoped_read(self) -> None:
        # Without this clause the rule looks arbitrary and gets "simplified" away.
        raw = re.sub(r"\s+", " ", raw_section(self.text, *self.window))
        self.assertIn("so CHECK can read the proof within its evidence scope", raw)

    def test_originals_stay_put_and_only_proof_is_packaged(self) -> None:
        self.assertIn("the product files themselves stay wherever the task puts them", self.workspace)
        self.assertIn("evidence never relocates an original", self.workspace)
        self.assertIn("package only proof of the result, not copies of product changes", self.workspace)

    def test_plan_to_do_handoff_carries_the_root(self) -> None:
        text = paragraph(self.text, "plan → do")
        self.assertIn("evidence_root", text)
        self.assertIn("§workspace and durable status", text)

    def test_check_to_do_regather_lands_in_the_root(self) -> None:
        check = section(self.text, "#### CHECK", "#### ACT")
        start = check.index("- check → do")
        end = check.index("- check → plan", start)
        regather = check[start:end]
        self.assertIn("re-gathered into the cycle's evidence_root", regather)
        self.assertIn("not a counted defect or attempt", regather)

    def test_check_may_gather_twice_without_replacing_corrective_do(self) -> None:
        check = norm(read(CHECK_REF))
        self.assertIn("two gathers per proving action per revision", norm(self.text))
        self.assertIn("apply the two-round allowance to each proving action", check)
        self.assertIn("route newly identified proving work", check)
        self.assertIn("do not renew the allowance", check)
        self.assertIn("run a temporary verification probe on the frozen candidate", check)
        self.assertIn("test required as part of the deliverable is missing, route corrective do", check)

    def test_run_bullet_points_at_the_root_not_at_scratch(self) -> None:
        evidence = section(self.text, "### Evidence over assertion", "### Workspace and durable")
        self.assertIn("path under the cycle's evidence_root", evidence)


class ExecutorAssetTest(unittest.TestCase):
    """`pdca-executor` must receive the root and persist what CHECK will read."""

    def setUp(self) -> None:
        self.text = read(EXECUTOR)
        self.low = norm(self.text)
        self.rule = bullet(self.text, "- **Evidence, not assertion.**")

    def test_brief_input_names_the_evidence_root(self) -> None:
        inputs = section(self.text, "## Inputs (what the brief contains)", "## Rules")
        for token in ("evidence_root", ".pdca/<task>/rv<k>/"):
            with self.subTest(token=token):
                self.assertIn(token, inputs)

    def test_multiline_python_uses_a_file_in_every_shell(self) -> None:
        rule = bullet(self.text, "- **Python in ")
        for token in ("any shell", "multiline or quote-heavy", "file-editing tool",
                      ".py file under evidence_root", "quoted script path",
                      "do not use bash heredocs or powershell here-strings",
                      "only for simple one-liners"):
            with self.subTest(token=token):
                self.assertIn(token, rule)
        self.assertNotRegex(rule, r"python3? -\s*<<|\|\s*python3? -(?!\w)")

    def test_python_scanner_errors_switch_to_a_file(self) -> None:
        recovery = bullet(self.text, "- **Shell scanner errors.**")
        for token in ("heredoc", "invalid-structure", "unterminated-quote",
                      "check for partial effects",
                      "for inline python, switch to a script file"):
            with self.subTest(token=token):
                self.assertIn(token, recovery)

    def test_powershell_quotes_regex_and_separates_search_from_read(self) -> None:
        rule = bullet(self.text, "- **PowerShell commands.**")
        for token in ("single outer quotes", "rg regexes", r'\"',
                      "separate calls for searching and reading files", "grep and read"):
            with self.subTest(token=token):
                self.assertIn(token, rule)
        recovery = bullet(self.text, "- **Shell scanner errors.**")
        self.assertIn("replace the rejected form with separate tool calls or correctly quoted commands",
                      recovery)

    def test_full_logs_are_persisted_and_scratch_is_only_scratch(self) -> None:
        for token in (
            "persist evidence under the cycle's evidence_root",
            "exists only in scratch outside .pdca/",
            "is not evidence",
            "the run is then re-gathered",
        ):
            with self.subTest(token=token):
                self.assertIn(token, self.rule)

    def test_scratch_is_allowed_beside_the_persisted_copy(self) -> None:
        self.assertIn(
            "scratch outside .pdca/ is allowed beside the persisted copy, not instead of it",
            self.rule,
        )
        self.assertNotIn("do not write outside .pdca/", self.low)

    def test_originals_stay_put_and_targeted_evidence_is_persisted(self) -> None:
        self.assertIn(
            "the product files themselves stay where the task puts them",
            self.rule,
        )
        self.assertIn("run checks against the original candidate", self.rule)
        self.assertIn("not copies or diffs of changed files", self.rule)

    def test_missing_root_falls_back_to_the_contract_default(self) -> None:
        self.assertIn("falls back to the contract default", self.rule)
        self.assertIn("never an ad-hoc directory", self.rule)

    def test_output_contract_reports_the_persisted_path(self) -> None:
        output = section(self.text, "## Output contract", "Do not send diffs")
        self.assertIn("log path under evidence_root", output)


class DriverDispatchTest(unittest.TestCase):
    """The driver's DO transport names the root; the base owns the rule and both refusals."""

    def setUp(self) -> None:
        self.text = read(DRIVER_REF)
        self.base = read(BASE)
        self.transport = section(self.text, "## Dispatch transport", "## Read scope")
        self.workspace = section(self.base, "### Workspace and durable status", "### Effort and time policy")

    def test_driver_do_transport_names_the_root(self) -> None:
        do = bullet(self.text, "- **DO**")
        for token in (
            "frozen plan by exact reference",
            "the cycle's evidence_root",
            "phase-specific deltas",
        ):
            with self.subTest(token=token):
                self.assertIn(token, do)

    def test_driver_defers_the_root_rule_to_its_owner(self) -> None:
        owners = section(self.text, "| Rule | Owner |", "## Entry adoption")
        self.assertIn("evidence root", owners)
        self.assertIn("§workspace and durable status", owners)
        # The procedure (which dispatch, which default, why) is not restated in the driver.
        self.assertNotIn("contract default .pdca/<task>/rv<k>/", self.transport)

    def test_sibling_worktree_receipt_is_routed_in_the_receivers_workspace(self) -> None:
        rule = section(self.text, "**Worktree-local dispatch.**", "**Role transport.**")
        for token in (
            "before preparation or do",
            "candidate or act retrospective",
            "shell workdir does not set a checker's location",
            "resend the unchanged reference",
            "do not copy evidence to another checkout, widen permissions or restart do",
        ):
            with self.subTest(token=token):
                self.assertIn(token, rule)

    def test_one_rule_covers_initial_follow_up_and_regather(self) -> None:
        for token in (
            "every do dispatch",
            "the initial one",
            "a follow-up",
            "check-directed re-gather",
            ".pdca/<task>/rv<k>/",
        ):
            with self.subTest(token=token):
                self.assertIn(token, self.workspace)
        # It is a single rule, not a second paragraph that can drift from the first.
        self.assertEqual(1, norm(self.base).count("every do dispatch"))

    def test_scratch_only_evidence_is_not_a_handoff(self) -> None:
        for token in (
            "temporary scratch files may live outside .pdca/",
            "never the only source",
            "written under evidence_root before do returns",
        ):
            with self.subTest(token=token):
                self.assertIn(token, self.workspace)

    def test_a_pointer_check_cannot_read_is_not_a_handoff(self) -> None:
        self.assertIn("a reference the role cannot reach is not a handoff", self.workspace)
        self.assertIn("package only proof of the result", self.workspace)


class SingleSourceTest(unittest.TestCase):
    """One policy: no second copy of the layout, no widened CHECK read."""

    def test_layout_tree_keeps_the_evidence_dir(self) -> None:
        text = read(BASE)
        start = text.index("```text\n.pdca/")
        layout = norm(text[start:text.index("\n```", start)])
        self.assertIn("<task>/rv<k>/", layout)
        self.assertIn("evidence", layout)
        self.assertNotIn("status path", layout)

    def test_check_read_scope_stays_pdca_only(self) -> None:
        # The persistence rule exists *because* CHECK cannot read outside `.pdca/`;
        # widening this read would silently retire the reason.
        text = read(CHECK_ASSET)
        frontmatter = text[3:text.find("\n---", 3)]
        read_block = re.search(r"^  read:\n((?:    .*\n)+)", frontmatter, re.MULTILINE)
        self.assertIsNotNone(read_block, "pdca-check must keep an explicit read map")
        allowed = re.findall(r'"([^"]+)":\s*allow', read_block.group(1))
        self.assertEqual([".pdca/**"], allowed)


if __name__ == "__main__":
    unittest.main()
