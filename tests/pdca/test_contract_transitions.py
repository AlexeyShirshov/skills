"""Contract guards for the PDCA state machine, the PLAN/DO split and the forms.

These tests assert the *semantics* the family settled on, not prose snapshots:

* DO has exactly two outcomes — a completed candidate (→ CHECK) and "cannot finish"
  (→ ACT); there is no DO → PLAN path, not even through a candidate classifier;
* CHECK is mandatory only to accept a completed result; ACT finalizes both the
  accepted result and the honest `blocked`/`incomplete`/STOP outcome, and STOP is
  not a path beside ACT;
* PLAN defines the result contract and never prescribes DO's implementation
  actions or CHECK's verification method; the base reference no longer freezes
  implementation or verification commands;
* the incremental and collection forms inherit the base common contract instead of
  shipping a copied standalone contract, and the legacy copies are gone.

Run:
    python3 -m unittest discover -s tests/pdca -p 'test_contract_transitions.py' -v
"""

from __future__ import annotations

import re
import unittest
from pathlib import Path

SKILLS = Path(__file__).resolve().parents[2] / "skills"
BASE = SKILLS / "pdca"
SKILL = BASE / "SKILL.md"
PLAN_REF = BASE / "references/plan.md"
ASSETS = BASE / "assets/opencode-agents"
FORMS = {
    "pdca-incremental": SKILLS / "pdca-incremental",
    "pdca-collection": SKILLS / "pdca-collection",
}


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def norm(text: str) -> str:
    return " ".join(text.split())


def headings(path: Path) -> list[str]:
    return [
        re.sub(r"^[#]+\s+", "", line).replace("`", "").strip()
        for line in read(path).splitlines()
        if re.match(r"^#{2,4}\s+", line)
    ]


class StateMachineTest(unittest.TestCase):
    def test_state_machine_declares_the_current_transitions(self) -> None:
        block = norm(read(SKILL))
        for edge in (
            "DO → ACT (cannot finish)",
            "CHECK → DO (defect)",
            "CHECK → PLAN (contract)",
            "CHECK → ACT (STOP)",
            "PLAN → ACT (criteria undetermined | goal not measurable | requested result infeasible | requested result already established)",
        ):
            with self.subTest(edge=edge):
                self.assertIn(norm(edge), block)

    def test_no_do_to_plan_path_survives(self) -> None:
        skill = norm(read(SKILL))
        self.assertIn("**only CHECK returns to PLAN** (never DO)", skill)
        self.assertIn("does not rewrite the plan", skill)
        self.assertIn("does not return to PLAN", skill)
        # The planner's own transition rule lives in its phase reference, not in the agent asset.
        plan = norm(read(PLAN_REF))
        self.assertIn("DO never returns to PLAN", plan)
        self.assertIn("Only CHECK can send a contract defect back here", plan)
        planner = norm(read(ASSETS / "pdca-planner.md"))
        self.assertIn("plan_reference_path", planner)
        self.assertIn("§Output contract", planner)

    def test_check_is_mandatory_only_for_a_completed_result(self) -> None:
        skill = norm(read(SKILL))
        self.assertIn("**CHECK is mandatory to accept a completed result**", skill)
        self.assertIn(
            "never runs on a candidate DO reports as blocked or incomplete", skill
        )
        self.assertIn("a blocker report is not `done`", skill)

    def test_act_finalizes_both_outcomes_and_stop_is_an_act_outcome(self) -> None:
        skill = norm(read(SKILL))
        self.assertIn("**ACT finalizes**", skill)
        self.assertIn("STOP** is an **ACT outcome**", skill)
        self.assertNotIn("a **separate terminal path**", skill)
        self.assertIn("no bypass of the no-4th rule", skill)

    def test_do_failure_goes_to_act_with_residual_requirements(self) -> None:
        skill = norm(read(SKILL))
        self.assertIn("**DO → ACT** — DO cannot finish under the approved contract", skill)
        self.assertIn("residual `unmet`/`unverified` requirements", skill)
        self.assertIn("with no `PASS`, no `done` and no credit", skill)


class GitPolicyTest(unittest.TestCase):
    def test_push_scope_is_external_for_every_form_and_overlay(self) -> None:
        policy = norm(read(SKILL).partition("### Git policy")[2].split("\n### ", 1)[0])
        self.assertRegex(policy, r"project and host rules.*?push.*?remote and ref")
        self.assertIn("Commit or merge authorization alone does not authorize a push", policy)
        act = norm(read(BASE / "references/act.md"))
        self.assertIn("Push only the authorized tip to the specified remote and ref", act)
        self.assertIn("reconcile the remote tip before retrying", act)
        for path in SKILLS.glob("pdca*/SKILL.md"):
            with self.subTest(skill=path.parent.name):
                text = norm(read(path)).lower()
                self.assertNotRegex(text, r"\b(?:push never|never push(?:es)?|no push|push is forbidden)\b")
                if path.parent.name in (*FORMS, "pdca-coder"):
                    self.assertIn("§git policy", text)

    def test_phase_reports_do_not_override_git_policy_after_acceptance(self) -> None:
        handoff = norm(read(BASE / "references/handoff.md"))
        check = norm(read(BASE / "references/check.md").split("## Verdict and routing", 1)[1])
        plan = norm(read(PLAN_REF).split("## Step boundary", 1)[1].split("## Output contract", 1)[0])
        ledger = norm(read(BASE / "references/act.md").split("### Git ledger", 1)[1].split("\n### ", 1)[0])
        self.assertIn("freeze commit and push permissions separately", norm(read(PLAN_REF)))
        self.assertIn("frozen Git policy", handoff)
        self.assertRegex(check, r"commit or push.*?CHECK → PLAN.*?`record-only`")
        self.assertIn("restore the sourced policy", plan)
        self.assertIn("not an `authorization conflict`", plan)
        self.assertIn("preserve the report verbatim", ledger)
        self.assertIn("apply the frozen policy", ledger)
        self.assertIn("reuse a verified existing commit on recovery", ledger)


class PlanDoesNotChooseActionsTest(unittest.TestCase):
    def test_observability_precedes_freeze_without_selecting_a_method(self) -> None:
        plan = read(PLAN_REF)
        rule = norm(plan.split("### Observability before freeze", 1)[1].split("\n### ", 1)[0])
        self.assertIn("including a directly referenced requirement", rule)
        self.assertIn("bounded probe through the driver before freezing", rule)
        self.assertIn("Never freeze an unobservable signal", rule)
        self.assertIn("CHECK chooses the proof", rule)
        output = norm(plan.split("## Output contract", 1)[1].split("\n## ", 1)[0])
        self.assertIn("event, evidence artifact and feasibility basis", output)
        self.assertIn("observable event and feasible evidence artifact per criterion", norm(read(SKILL)))
        driver = norm(read(BASE / "references/driver.md"))
        self.assertRegex(driver, r"observability probe.*?`pdca-executor`.*?`pdca-scout`.*?pending PLAN")

    def test_plan_defines_the_result_contract_only(self) -> None:
        skill = norm(read(SKILL))
        self.assertIn(
            "It prescribes neither implementation actions or a step-by-step DO", skill
        )
        self.assertIn("the executor chooses the implementation", skill)
        self.assertIn("nor verification methods, evidence sources or commands", skill)

    def test_plan_reference_scopes_itself_to_the_result_contract(self) -> None:
        plan = norm(read(PLAN_REF))
        self.assertIn(
            "does not prescribe a manifest row, an evidence source, a verification method or a script",
            plan,
        )
        self.assertIn("no pre-DO condition depends on them", plan)
        self.assertIn("no field and no instruction in this file names a verification procedure", plan)
        self.assertIn("DO chooses the implementation", plan)

    def test_output_does_not_ask_plan_to_choose_the_solution(self) -> None:
        output = read(PLAN_REF).split("## Output contract", 1)[1].split("\n## ", 1)[0]
        self.assertNotRegex(output.lower(), r"minimal solution|alternatives with the chosen one")
        self.assertIn("stable ID and source", output)
        self.assertIn("never contains a unit decomposition", output)
        check = norm(read(BASE / "references/check.md"))
        self.assertIn("Accept equivalent solutions on equally strong evidence", check)
        self.assertIn("binding constraint; cite its source", check)

    def test_candidate_check_compares_models_then_reasoning_effort(self) -> None:
        roles = read(SKILL).split("**CHECK independence.**", 1)[1].split("#### Preflight", 1)[0]
        rule, preflight = roles.split("**Preflight — roles before work.", 1)
        check = read(BASE / "references/check.md").split("## What CHECK receives", 1)[1]
        rule = norm(rule.split("\n\n", 1)[0]).lower()
        self.assertIn("each producer", rule)
        self.assertIn("resolve aliases", rule)
        self.assertIn("different models suffice", rule)
        self.assertRegex(rule, r"same model[^.]*both[^.]*reasoning effort[^.]*differ")
        self.assertRegex(rule, r"variant names[^.]*only[^.]*configuration[^.]*distinct effort")
        self.assertRegex(rule, r"trusted run metadata or confirmed effective bindings[^.]*cannot see")
        self.assertRegex(rule, r"keep check pending[^.]*missing")
        self.assertIn("does not apply to plan or act retrospectives", rule)
        # CHECK cannot read the base skill, so the handoff must carry its rule.
        handoff = read(BASE / "references/handoff.md").split("`candidate`:", 1)[1]
        self.assertIn("**CHECK independence** paragraph", handoff.split("`retrospective`:", 1)[0])
        self.assertIn("inline CHECK independence rule", check)
        self.assertIn("return a resource blocker without a verdict", norm(check))
        self.assertIn("apply the same CHECK independence rule", norm(preflight))
        self.assertRegex(norm(preflight), r"DO and CHECK share a model.*?both effective reasoning effort")
        self.assertIn("Refresh on resume", norm(preflight))
        self.assertIn("Preserve pending work and counters", norm(preflight))

    def test_judge_replacement_requires_authorization_and_a_fresh_independence_check(self) -> None:
        rule = norm(read(SKILL).split("**CHECK independence.**", 1)[1].split("**Preflight", 1)[0])
        self.assertRegex(rule, r"configured `pdca-check`.*?model or provider only.*?preauthorized.*?explicit user")
        self.assertRegex(rule, r"substitution or automatic failover[^.]*actual runs[^.]*before accepting")
        orchestrator = norm(read(ASSETS / "pdca-orchestrator.md"))
        self.assertIn("CHECK independence under the base", orchestrator)

    def test_check_independence_requires_no_host_specific_lookup(self) -> None:
        rule = read(SKILL).split("**CHECK independence.**", 1)[1].split("**Preflight", 1)[0]
        check = read(BASE / "references/check.md").split("## Evidence packaging", 1)[0]
        self.assertNotRegex(rule + check, r"(?i)opencode|claude code|sqlite|#variant|adapters\.md")

    def test_shared_model_effort_evidence_reaches_the_verdict_and_record(self) -> None:
        for name, section in (
            ("driver", "Dispatch transport"),
            ("handoff", "CHECK handoff"),
            ("check", "Verdict and routing"),
            ("act", "CHECK record"),
        ):
            with self.subTest(reference=name):
                text = read(BASE / f"references/{name}.md").split(f"## {section}\n", 1)[1]
                self.assertIn("both effective reasoning effort levels", norm(text.split("\n## ", 1)[0]))

    def test_expert_can_unblock_execution_but_does_not_approve(self) -> None:
        expert = norm(read(ASSETS / "pdca-escalate.md"))
        self.assertIn("concrete instructions, new sourced data", expert)
        self.assertIn("how to tell if it worked", expert)
        contract = norm(read(BASE / "references/escalate.md"))
        self.assertIn("DO executes permitted instructions", contract)
        self.assertIn("CHECK evaluates the actual result independently", contract)
        self.assertIn("proving actions, rounds and outcomes", contract)
        self.assertIn("same PLAN revision and counters", contract)

    def test_do_handoff_carries_no_frozen_verification_procedure(self) -> None:
        skill = norm(read(SKILL))
        self.assertIn("no frozen verification procedure", skill)
        self.assertIn("Choosing, validating and running the verification is CHECK's work", skill)

    def test_planner_and_executor_assets_carry_the_scope(self) -> None:
        planner = norm(read(ASSETS / "pdca-planner.md"))
        plan = norm(read(PLAN_REF))
        executor = norm(read(ASSETS / "pdca-executor.md"))
        # The planner reads the procedure from its reference; the reference states the split.
        self.assertIn("plan_reference_path", planner)
        self.assertIn("PLAN fixes the **result contract**", plan)
        self.assertIn("DO chooses the implementation", plan)
        self.assertIn("Do not freeze a command, selector, test strategy or manifest row", plan)
        self.assertIn("DO's own implementation actions and commands are your choice", executor)


class InheritanceTest(unittest.TestCase):
    """The forms inherit the base common contract; the copied contracts are gone."""

    def test_legacy_common_contract_copies_are_gone(self) -> None:
        for name, root in FORMS.items():
            with self.subTest(form=name):
                self.assertFalse(
                    (root / "references/common-contract.md").exists(),
                    f"{name} still ships a copied common contract",
                )
                self.assertFalse(
                    (root / "references").exists(),
                    f"{name} still ships a local references directory",
                )

    def test_each_form_declares_inheritance_from_the_base(self) -> None:
        for name, root in FORMS.items():
            with self.subTest(form=name):
                skill = norm(read(root / "SKILL.md"))
                self.assertIn("inherit", skill.lower())
                self.assertIn("../pdca/SKILL.md", skill)
                self.assertIn("§Common cycle contract", skill)
                self.assertIn("skip", skill)
                self.assertIn("classification", skill)

    REQUIRED = {
        "pdca-incremental": (
            "Inheritance: the base contract is the single source of the shared rules",
            "Campaign goal and measurement",
            "Campaign invariants",
            "Campaign status",
            "Campaign cycle",
            "Step boundary",
            "Stop",
            "Strategic revision and recovery",
        ),
        "pdca-collection": (
            "Inheritance",
            "Batch terminology",
            "Items and execution ownership",
            "Capability preflight",
            "Collection (P / D / C / A)",
            "Lane execution and schedule revision",
            "Collection status record",
            "Approval barrier (normal mode)",
            "Fallback",
        ),
    }

    def test_form_sections_are_present(self) -> None:
        for name, sections in self.REQUIRED.items():
            known = headings(FORMS[name] / "SKILL.md")
            for section in sections:
                with self.subTest(form=name, section=section):
                    self.assertIn(section, known, f"{name} lacks §{section}")

    def test_forms_do_not_restate_the_common_counters(self) -> None:
        # Form-local numeric rules would drift from the base. They may name the
        # counters by reference, but not define a second budget or threshold.
        for name, root in FORMS.items():
            with self.subTest(form=name):
                skill = norm(read(root / "SKILL.md"))
                self.assertIn("§State machine and counters", skill)
                self.assertNotIn("four counters, do not mix them", skill.lower())
                self.assertNotIn("n/3 is the", skill.lower())

    def test_common_contract_citations_resolve(self) -> None:
        """Every contract citation must name a real section of its target."""
        problems: list[str] = []
        for name, root in FORMS.items():
            for path in sorted([root / "SKILL.md"]):
                text = read(path)
                for lineno, line in enumerate(text.splitlines(), 1):
                    for match in re.finditer(r"§([^\n`§]+)", line):
                        tail = match.group(1)
                        target = self._target(path, line[: match.start()])
                        if target is None or not target.is_file():
                            continue
                        if not self._in_scope(target):
                            continue
                        cleaned = self._clean(tail)
                        if cleaned is None:
                            continue
                        if not self._matches(cleaned, headings(target)):
                            problems.append(
                                f"{path.relative_to(SKILLS)}:{lineno}: "
                                f"§{cleaned!r} not in {target.name}"
                            )
        self.assertEqual([], problems, "\n".join(problems))

    @staticmethod
    def _in_scope(target: Path) -> bool:
        resolved = target.resolve()
        return (SKILLS / "pdca") in resolved.parents or resolved == SKILL

    @staticmethod
    def _clean(tail: str) -> str | None:
        cleaned = tail.strip().lstrip("`'\"( ").strip()
        cleaned = re.split(r",|;|\)|:|\s—\s", cleaned)[0].strip()
        cleaned = re.sub(r"\s+(gate\s+)?\d+$", "", cleaned).strip(" `'\"().")
        if not cleaned or re.fullmatch(r"[A-Z](\d+(\.\d+)?)?", cleaned):
            return None  # prose shorthand (§C, §D.3), not a section name
        return cleaned

    @staticmethod
    def _matches(cleaned: str, known: list[str]) -> bool:
        for candidate in known:
            if cleaned == candidate:
                return True
            if candidate.startswith(cleaned) and len(cleaned) >= 4:
                return True
            if cleaned.startswith(candidate) and len(candidate) >= 6:
                return True
        return False

    @staticmethod
    def _target(path: Path, before: str) -> Path | None:
        """Nearest target before the `§`: a cited file, else the current skill."""
        paths = list(re.finditer(r"`([^`]*?\.md)`", before))
        if paths:
            return (path.parent / paths[-1].group(1)).resolve()
        return path


class CampaignFailureSemanticsTest(unittest.TestCase):
    """A failed step blocks the campaign; it never reboots or credits itself."""

    def setUp(self) -> None:
        self.skill = norm(read(FORMS["pdca-incremental"] / "SKILL.md"))

    def test_failed_step_is_blocked_and_not_credited(self) -> None:
        for phrase in (
            "the step is **not credited**",
            "the campaign is **blocked**",
            "neither reboots the step, nor erases history, nor earns an increment, nor advances to the next step",
            "no accepted increment, no auto-replan",
        ):
            with self.subTest(phrase=phrase):
                self.assertIn(phrase, self.skill)

    def test_stop_table_keeps_the_blocked_row_honest(self) -> None:
        self.assertIn(
            "the current step's DO cannot finish under the contract", self.skill
        )
        self.assertIn(
            "cause, evidence, residual requirements; no accepted increment, no auto-replan",
            self.skill,
        )

    def test_pause_is_not_a_terminal_status(self) -> None:
        self.assertIn("disposition: paused", self.skill)
        self.assertIn("A pause is not an outcome and not a terminal status", self.skill)

    def test_step_boundary_is_one_planner_call(self) -> None:
        self.assertIn("**one** planner call decides", self.skill)
        # The decision procedure and its accounting are the planner's phase reference.
        self.assertIn("references/plan.md` §Step boundary", self.skill)
        plan = norm(read(PLAN_REF))
        self.assertIn("separate DECIDE → brief → STOP turns on unchanged content are a repeated PLAN", plan)
        self.assertIn("1 + number of steps", plan)


if __name__ == "__main__":
    unittest.main()
