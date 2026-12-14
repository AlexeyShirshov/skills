"""The cheap child-cycle dispatcher ships with the skill.

The `pdca-collection` runner (`pdca-orchestrator`) is a portable asset, not a host
artifact: a fresh install must be able to run collection groups without writing
its own dispatcher. These guards are structural only — they parse the asset
frontmatter; they never execute an agent.
"""

from __future__ import annotations

import re
import unittest
from pathlib import Path

SKILL_DIR = Path(__file__).resolve().parents[2] / "skills/pdca-collection"
ASSET = SKILL_DIR / "assets/opencode-agents/pdca-orchestrator.md"
FAMILY = SKILL_DIR.parent
DRIVER_REF = FAMILY / "pdca/references/driver.md"
INCREMENTAL = FAMILY / "pdca-incremental/SKILL.md"
FAMILY_ROLES = (
    "pdca-planner", "pdca-executor", "pdca-check", "pdca-escalate",
    "pdca-scout", "pdca-security-auditor",
)


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def flatten(text: str) -> str:
    """Whitespace-insensitive view: re-wrapping a paragraph is not a policy change."""
    return " ".join(text.split())


def _section(text: str, start_marker: str, end_marker: str) -> str:
    """One named section of an owner file; a renamed heading raises instead of passing."""
    start = text.index(start_marker)
    end = text.index(end_marker, start + len(start_marker))
    return text[start:end]


class RunnerAssetTest(unittest.TestCase):
    def test_runner_asset_is_shipped(self):
        self.assertTrue(ASSET.is_file(), "assets/opencode-agents/pdca-orchestrator.md missing")
        raw = read(ASSET)
        self.assertRegex(raw, r"(?m)^name: pdca-orchestrator\s*$")
        self.assertRegex(raw, r"(?m)^mode: subagent\s*$")

    def test_runner_is_cheap_and_carries_no_model(self):
        raw = read(ASSET)
        self.assertRegex(raw, r"(?m)^# tier: cheap\s*$")
        self.assertNotRegex(raw, r"(?m)^\s*model\s*:")

    def test_runner_is_a_dispatcher_not_a_worker(self):
        raw = read(ASSET)
        self.assertRegex(raw, r"(?m)^\s*edit: deny\s*$")
        self.assertRegex(raw, r"(?m)^\s*(bash|shell): deny\s*$")
        self.assertRegex(raw, r"(?m)^\s*write: deny\s*$")

    def test_runner_dispatches_every_family_role(self):
        raw = read(ASSET)
        for role in FAMILY_ROLES:
            with self.subTest(role=role):
                self.assertRegex(raw, r"(?m)^\s*%s: allow\s*$" % re.escape(role))

    def test_runner_keeps_the_subagent_default_deny(self):
        raw = read(ASSET)
        self.assertRegex(raw, r'(?ms)^\s*task:\n\s+"?\*"?:\s*deny$')

    def test_runner_declares_the_form_and_the_family_contexts(self):
        # One canonical runner serves every form; the item form (`form=cycle` /
        # `form=campaign`) plus the dispatch selection rule are explicit inputs,
        # never a second agent layer.
        raw = read(ASSET)
        for token in ("form=cycle", "form=campaign", "campaign-control",
                      "cycle-control", "collection-lane"):
            with self.subTest(token=token):
                self.assertIn(token, raw, f"asset lacks the scope token {token!r}")
        self.assertIn("dispatch", raw)
        self.assertTrue(
            "fail closed" in raw or "fail-closed" in raw,
            "asset must fail closed on an unresolvable contract",
        )

    def test_runner_carries_no_legacy_routing_fields(self):
        raw = read(ASSET)
        for legacy in ("execution_kind", "selected_variant"):
            with self.subTest(legacy=legacy):
                self.assertNotIn(
                    legacy, raw,
                    f"the asset still routes on the removed field {legacy!r}",
                )

    def test_runner_holds_the_campaign_inline_and_routes_the_stop(self):
        raw = read(ASSET)
        flat = flatten(raw)
        self.assertIn("inline in your own session", raw)
        self.assertIn("The next step starts **only on the planner's decision**", flat)
        # The STOP is routed, not taken: the asset keeps the inline ownership and the
        # boundary itself is owned by the loaded incremental contract, which the driver
        # reference names. Assert the pointer, then the same semantics in the owner.
        self.assertIn("an incomplete/STOP finalization → ACT", raw)
        self.assertIn("read `references/driver.md` in full", flat)
        driver = flatten(read(DRIVER_REF))
        self.assertIn("§Step boundary", driver)
        boundary = flatten(
            _section(read(INCREMENTAL), "### Step boundary", "### Executor handover")
        )
        self.assertIn("pre-approved completion condition: PASS routes to ACT STOP", boundary)
        self.assertIn("After CHECK, **one** planner call", boundary)
        self.assertIn("A separate final CHECK is not a step, a second PLAN", boundary)

    def test_runner_adds_no_agent_layers_and_keeps_the_family_roles(self):
        raw = read(ASSET)
        self.assertIn(
            "campaign-control",
            raw,
            "the campaign context and the no-extra-layer rule are one boundary",
        )
        for layer in ("campaign-agent", "cycle-agent"):
            with self.subTest(layer=layer):
                self.assertNotIn(layer, raw, f"asset must not add the layer {layer!r}")
        self.assertNotRegex(raw, r"(?m)^\s*model\s*:")
        for role in ("pdca-planner", "pdca-executor", "pdca-check",
                     "pdca-escalate", "pdca-scout"):
            with self.subTest(role=role):
                self.assertIn(role, raw)


if __name__ == "__main__":
    unittest.main()
