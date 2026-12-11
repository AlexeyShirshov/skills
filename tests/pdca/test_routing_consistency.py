"""Structural guards for the `pdca` skill: runner copies, asset sets, permissions.

The family ships the **same** dispatcher (`pdca-orchestrator`) in every skill, one role
set per package, and role assets that carry only a `# tier:` label — never a model id and
never a widened permission.  These are the source-side facts this module pins:

* five skills, five byte-identical runner copies;
* the asset set and tier of every package (base = six roles, the overlays add the
  security auditor, the forms ship only the runner);
* read-only roles stay read-only, the escalation `bash` allowlist stays inspection-only,
  and the executor stays the only role with `edit`/`bash`.

Host parity lives in the `opencode-config` repository.  The live host is **not** migrated to
the family architecture (it still ships the variant-routing orchestrator and the full-copy
role briefs), so every host-facing class is an explicit skip with that reason rather than a
silent pass.  Profile binding and the curated-skill list are migration-independent and stay
live.

Run:
    python3 -m unittest discover -s tests/pdca -p 'test_*.py' -v
"""

from __future__ import annotations

import json
import os
import re
import unittest
from pathlib import Path

SKILL_DIR = Path(__file__).resolve().parents[2] / "skills/pdca"
REPO_ROOT = Path(__file__).resolve().parents[2]
FAMILY = SKILL_DIR.parent

BASE = SKILL_DIR / "SKILL.md"
FAMILY_SKILLS = ("pdca", "pdca-coder", "pdca-collection", "pdca-dotnet", "pdca-incremental")

ROLE_TIER = {
    "pdca-planner": "medium",
    "pdca-check": "medium",
    "pdca-escalate": "strong",
    "pdca-executor": "cheap",
    "pdca-scout": "cheap",
    "pdca-orchestrator": "cheap",
    "pdca-security-auditor": "medium",
}
# Asset set per package: the base owns the six roles; the overlays add the security
# auditor; the forms ship only the shared runner.
BASE_ASSETS = ("pdca-planner", "pdca-check", "pdca-escalate", "pdca-executor",
               "pdca-scout", "pdca-orchestrator")
OVERLAY_ASSETS = BASE_ASSETS + ("pdca-security-auditor",)
ASSET_SETS = {
    "pdca": BASE_ASSETS,
    "pdca-coder": OVERLAY_ASSETS,
    "pdca-dotnet": OVERLAY_ASSETS,
    "pdca-collection": ("pdca-orchestrator",),
    "pdca-incremental": ("pdca-orchestrator",),
}

# Roles that must never write. The executor is the only write-capable role.
READ_ONLY_ROLES = ("pdca-planner", "pdca-check", "pdca-escalate", "pdca-scout",
                   "pdca-security-auditor", "pdca-orchestrator")

# The dispatcher's subagent allowlist: the family roles only. Host or project
# specialists are declared by the project overlay, never by the shared contract.
RUNNER_ALLOWLIST = {
    "pdca-planner", "pdca-executor", "pdca-check", "pdca-escalate",
    "pdca-scout", "pdca-security-auditor",
}

# Read-only git subcommands that may appear in an inspection allowlist.
GIT_INSPECTION = frozenset(
    ("status", "log", "diff", "show", "blame", "ls-files", "grep", "rev-parse", "branch")
)
INSPECTION_STEMS = frozenset(("cd", "ls", "cat", "sed", "head", "tail", "wc", "stat", "file"))
WRITE_STEMS = frozenset(
    ("build", "make", "test", "run", "pytest", "tox", "npm", "yarn", "pnpm", "cargo",
     "gradle", "mvn", "go", "python", "python3", "bash", "sh", "exec", "sudo", "install",
     "cp", "mv", "rm", "touch", "mkdir", "tee", "dd", "git")
)

# Host config lives in the `opencode-config` repo, not in this one.
HOST_REPO = Path(os.environ["OPENCODE_CONFIG_REPO"]) if os.environ.get("OPENCODE_CONFIG_REPO") else None
CONFIG = (HOST_REPO / "config") if HOST_REPO else None
HOST_AVAILABLE = bool(CONFIG) and CONFIG.is_dir()
SKIP_HOST = "host config not available — set OPENCODE_CONFIG_REPO=/path/to/opencode-config"
SKIP_HOST_NOT_MIGRATED = (
    "live host is not migrated to the family architecture (variant-routing orchestrator, "
    "full-copy role briefs); parity is re-enabled after deployment"
)



def host_not_migrated() -> bool:
    """True while the installed host still carries the retired variant-routing runner.

    The migration is observable in the host itself, so parity returns automatically once
    the host is redeployed — the skip is a fact, not a permanent exemption.
    """
    if not HOST_AVAILABLE:
        return False
    runner = HOST_DIR / "pdca-orchestrator.md"
    return runner.is_file() and "selected_variant" in read(runner)


HOST_DIR = (CONFIG / "agents") if CONFIG else None
PROFILES = (CONFIG / "profiles") if CONFIG else None
SKILLS_KEEP = (CONFIG / "skills-keep.txt") if CONFIG else None


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def asset_path(skill: str, role: str) -> Path:
    return FAMILY / skill / "assets/opencode-agents" / ("%s.md" % role)


def _parse_block(block: str) -> dict:
    """Tiny indentation parser for the flat/nested frontmatter subset used here."""
    root: dict = {}
    stack: list = [(-1, root)]
    for raw in block.splitlines():
        if not raw.strip() or raw.lstrip().startswith("#"):
            continue
        indent = len(raw) - len(raw.lstrip(" "))
        key, _, val = raw.strip().partition(":")
        key = key.strip().strip('"').strip("'")
        val = val.strip().strip('"').strip("'")
        while stack and indent <= stack[-1][0]:
            stack.pop()
        if val == "":
            stack[-1][1][key] = {}
            stack.append((indent, stack[-1][1][key]))
        else:
            stack[-1][1][key] = val
    return root


def frontmatter(path: Path) -> dict:
    text = read(path)
    if not text.startswith("---"):
        raise AssertionError("%s: no frontmatter" % path)
    end = text.find("\n---", 3)
    return _parse_block(text[3:end])


def permission(path: Path) -> dict:
    data = frontmatter(path)
    node = data.get("permission")
    if not isinstance(node, dict) or not node:
        raise AssertionError("%s: expected a non-empty `permission:` map" % path)
    return node


V2_ACTION = {"task": "subagent", "bash": "shell", "write": "edit", "patch": "edit"}


def _front_lines(path: Path) -> list[str]:
    text = read(path)
    end = text.find("\n---", 3)
    return text[3:end].splitlines()


def v1_rules(path: Path) -> set[tuple[str, str, str]]:
    """Flatten the V1 `permission:` map into (action, resource, effect) triples."""
    rules: set[tuple[str, str, str]] = set()
    in_perm = False
    action = ""
    for line in _front_lines(path):
        if line.startswith("permission:"):
            in_perm = True
            continue
        if not in_perm:
            continue
        if line and not line.startswith(" ") and not line.startswith("#"):
            break
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        indent = len(line) - len(line.lstrip())
        key, _, val = line.strip().partition(":")
        key = key.strip().strip('"').strip("'")
        val = val.strip().strip('"').strip("'")
        if indent == 2:
            if val:
                action = ""
                rules.add((V2_ACTION.get(key, key), "*", val))
            else:
                action = key
        elif indent == 4 and action:
            rules.add((V2_ACTION.get(action, action), key, val))
    return rules


def v2_rules(path: Path) -> set[tuple[str, str, str]]:
    """Read the V2 `permissions:` list into the same (action, resource, effect) triples."""
    rules: set[tuple[str, str, str]] = set()
    in_perm = False
    current: dict[str, str] = {}
    for line in _front_lines(path):
        stripped = line.strip()
        if stripped.startswith("permissions:"):
            in_perm = True
            continue
        if not in_perm:
            continue
        if line and not line.startswith(" ") and not line.startswith("#"):
            break
        if not stripped or stripped.startswith("#"):
            continue
        if stripped.startswith("- "):
            if current:
                rules.add((current["action"], current["resource"], current["effect"]))
            current = {}
            stripped = stripped[2:]
        key, _, val = stripped.partition(":")
        current[key.strip()] = val.strip().strip('"').strip("'")
    if current:
        rules.add((current["action"], current["resource"], current["effect"]))
    return rules


def tier_of(path: Path) -> str:
    match = re.search(r"^# tier: (\w+)$", read(path), re.M)
    return match.group(1) if match else ""


def load_jsonc(path: Path) -> dict:
    text = read(path)
    lines = [ln for ln in text.splitlines() if not ln.lstrip().startswith("//")]
    text = re.sub(r",(\s*[}\]])", r"\1", "\n".join(lines))
    return json.loads(text)


def pdca_disabled(cfg: dict) -> bool:
    """True when a profile opts out of the whole PDCA family.

    Such a profile denies both the `pdca*` skills (the contract cannot be loaded) and
    the `pdca*` subagents (no family role can be launched), so no role ever inherits
    the primary's model here.
    """
    rules = cfg.get("permissions")
    if not isinstance(rules, list):
        return False

    def denies(action: str) -> bool:
        return any(
            isinstance(rule, dict)
            and rule.get("action") == action
            and rule.get("effect") == "deny"
            and str(rule.get("resource", "")).startswith("pdca")
            for rule in rules
        )

    return denies("skill") and denies("subagent")


class RunnerAssetTest(unittest.TestCase):
    """One dispatcher, shipped identically in every package."""

    def test_runner_is_shipped_in_every_skill(self):
        for skill in FAMILY_SKILLS:
            with self.subTest(skill=skill):
                path = asset_path(skill, "pdca-orchestrator")
                self.assertTrue(path.is_file(), "%s: runner asset missing" % skill)
                self.assertEqual("pdca-orchestrator", frontmatter(path).get("name"))

    def test_runner_copies_are_byte_identical(self):
        copies = {s: asset_path(s, "pdca-orchestrator").read_bytes() for s in FAMILY_SKILLS}
        expected = copies["pdca"]
        for skill, body in copies.items():
            with self.subTest(skill=skill):
                self.assertEqual(expected, body, "%s: runner copy drifted" % skill)

    def test_runner_is_cheap_and_carries_no_model(self):
        raw = read(asset_path("pdca", "pdca-orchestrator"))
        self.assertRegex(raw, r"(?m)^# tier: cheap\s*$")
        self.assertNotRegex(raw, r"(?m)^\s*model\s*:")

    def test_runner_is_a_dispatcher_not_a_worker(self):
        perm = permission(asset_path("pdca", "pdca-orchestrator"))
        for action in ("edit", "write", "bash"):
            with self.subTest(action=action):
                self.assertEqual("deny", perm.get(action), "runner must not %s" % action)

    def test_runner_task_is_default_deny_with_the_family_allowlist(self):
        task = permission(asset_path("pdca", "pdca-orchestrator")).get("task")
        self.assertIsInstance(task, dict, "runner: no `task` map")
        self.assertEqual("deny", task.get("*"))
        allowed = {name for name, effect in task.items() if effect == "allow"}
        self.assertEqual(RUNNER_ALLOWLIST, allowed, "runner role allowlist drifted")

    def test_runner_never_reaches_general_or_explore(self):
        task = permission(asset_path("pdca", "pdca-orchestrator")).get("task", {})
        for agent in ("general", "explore"):
            with self.subTest(agent=agent):
                self.assertNotIn(agent, task)

class AssetSetTest(unittest.TestCase):
    def test_asset_set_and_tier_per_package(self):
        for skill, expected in ASSET_SETS.items():
            shipped = sorted(p.stem for p in (FAMILY / skill / "assets/opencode-agents").glob("*.md"))
            with self.subTest(skill=skill):
                self.assertEqual(sorted(expected), shipped)
                for role in expected:
                    self.assertEqual(ROLE_TIER[role], tier_of(asset_path(skill, role)),
                                     "%s/%s: tier drifted" % (skill, role))

    def test_no_asset_declares_a_model(self):
        for skill in FAMILY_SKILLS:
            for path in sorted((FAMILY / skill / "assets/opencode-agents").glob("*.md")):
                with self.subTest(asset=str(path.relative_to(FAMILY))):
                    self.assertNotRegex(read(path), r"(?m)^\s*model\s*:")

    def test_assets_carry_both_permission_forms_kept_equivalent(self):
        # V1 reads `permission:`; V2 reads `permissions:`. A V2-only asset would
        # silently drop the restrictions on a V1 host, and a drifted pair is worse.
        for skill in FAMILY_SKILLS:
            for path in sorted((FAMILY / skill / "assets/opencode-agents").glob("*.md")):
                data = frontmatter(path)
                with self.subTest(asset=str(path.relative_to(FAMILY))):
                    self.assertIn("permission", data)
                    self.assertIn("permissions", data)
                    self.assertEqual(
                        v1_rules(path), v2_rules(path),
                        "the V1 map and the V2 list express different policies",
                    )


class SourcePermissionBoundaryTest(unittest.TestCase):
    """No permission widening: the read-only roles stay read-only in every package."""

    def test_read_only_roles_never_grant_edit_or_write(self):
        for skill in FAMILY_SKILLS:
            for role in READ_ONLY_ROLES:
                path = asset_path(skill, role)
                if not path.is_file():
                    continue
                perm = permission(path)
                with self.subTest(skill=skill, role=role):
                    for action in ("edit", "write"):
                        self.assertNotEqual("allow", perm.get(action),
                                            "%s/%s must not grant `%s`" % (skill, role, action))

    def test_planner_is_default_deny(self):
        for skill in FAMILY_SKILLS:
            path = asset_path(skill, "pdca-planner")
            if not path.is_file():
                continue
            with self.subTest(skill=skill):
                perm = permission(path)
                self.assertEqual("deny", perm.get("*"))
                self.assertEqual(
                    {"read", "external_directory"}, set(perm) - {"*"},
                    "the planner may grant only the plan-reference reads",
                )
                self.assertIn(("read", "*/pdca/references/plan.md", "allow"), v1_rules(path))
                self.assertIn(("*", "*", "deny"), v2_rules(path))
                self.assertNotIn(("edit", "*", "allow"), v2_rules(path))
                self.assertNotIn(("shell", "*", "allow"), v2_rules(path))

    def test_check_reads_only_the_cycle_evidence(self):
        # The common CHECK template is exactly the cycle state dir: no .NET/tool output
        # roots and no product source. Overlay copies are byte-identical, so none may
        # widen or narrow the shared template; a host adapter may narrow it separately.
        for skill in FAMILY_SKILLS:
            path = asset_path(skill, "pdca-check")
            if not path.is_file():
                continue
            perm = permission(path)
            with self.subTest(skill=skill):
                self.assertEqual("deny", perm.get("*"))
                for action in ("read", "glob", "list"):
                    node = perm.get(action)
                    self.assertIsInstance(node, dict, "check: no scoped `%s` map" % action)
                    allowed = {pattern for pattern, effect in node.items()
                               if effect == "allow"}
                    self.assertEqual({".pdca/**"}, allowed,
                                     "check: `%s` widens the generic evidence scope" % action)
                self.assertNotIn("bash", perm, "check must not run commands")

    def test_inspection_roles_keep_a_read_only_bash_allowlist(self):
        for skill in FAMILY_SKILLS:
            for role in ("pdca-escalate", "pdca-scout", "pdca-security-auditor"):
                path = asset_path(skill, role)
                if not path.is_file():
                    continue
                node = permission(path).get("bash")
                if not isinstance(node, dict):
                    continue
                with self.subTest(skill=skill, role=role):
                    self.assertEqual("deny", node.get("*"), "%s: bash must default to deny" % role)
                    for pattern, effect in node.items():
                        if effect != "allow" or pattern == "*":
                            continue
                        stem = pattern.split()[0].rstrip("*")
                        if stem == "git":
                            sub = pattern.split()[1].rstrip("*") if len(pattern.split()) > 1 else ""
                            self.assertIn(sub, GIT_INSPECTION,
                                          "`%s` is not a read-only git subcommand" % pattern)
                            continue
                        self.assertIn(stem, INSPECTION_STEMS,
                                      "`%s` is not an inspection command" % pattern)
                        self.assertNotIn(stem, WRITE_STEMS)

    def test_security_auditors_allow_only_git_metadata_in_both_permission_formats(self):
        patterns = (
            "git status --short",
            "git status --short -- *",
            "git diff --no-ext-diff --no-textconv --name-only",
            "git diff --no-ext-diff --no-textconv --name-only -- *",
            "git ls-files",
            "git ls-files -- *",
        )
        expected = {("shell", "*", "deny")} | {
            ("shell", pattern, "allow") for pattern in patterns
        }
        for skill in ("pdca-coder", "pdca-dotnet"):
            path = asset_path(skill, "pdca-security-auditor")
            for rules in (v1_rules, v2_rules):
                with self.subTest(skill=skill, format=rules.__name__):
                    self.assertEqual(expected, {rule for rule in rules(path) if rule[0] == "shell"})

    def test_dotnet_auditor_denies_raw_credential_configuration_in_both_permission_formats(self):
        path = asset_path("pdca-dotnet", "pdca-security-auditor")
        for rules in (v1_rules, v2_rules):
            with self.subTest(format=rules.__name__):
                self.assertIn(("read", "*appsettings*.json", "deny"), rules(path))
                self.assertIn(("read", "*secrets.json", "deny"), rules(path))

    def test_executor_is_the_only_writer(self):
        for skill in FAMILY_SKILLS:
            path = asset_path(skill, "pdca-executor")
            if not path.is_file():
                continue
            perm = permission(path)
            with self.subTest(skill=skill):
                self.assertEqual("allow", perm.get("edit"))
                self.assertEqual("allow", perm.get("bash"))


class SkillFrontmatterTest(unittest.TestCase):
    def test_base_frontmatter_name_is_pdca(self):
        text = read(BASE)
        end = text.find("\n---", 3)
        self.assertEqual("pdca", _parse_block(text[3:end]).get("name"))


@unittest.skipIf(host_not_migrated(), SKIP_HOST_NOT_MIGRATED)
@unittest.skipUnless(HOST_AVAILABLE, SKIP_HOST)
class HostRoleParityTest(unittest.TestCase):
    """Host briefs vs the skill assets (blocked on the host migration)."""

    def test_four_host_agents_exist(self):
        for name in ("pdca-planner", "pdca-executor", "pdca-check", "pdca-escalate"):
            with self.subTest(role=name):
                self.assertTrue((HOST_DIR / ("%s.md" % name)).is_file())

    def test_host_briefs_carry_the_tier_and_no_model(self):
        for name, tier in ROLE_TIER.items():
            path = HOST_DIR / ("%s.md" % name)
            with self.subTest(role=name):
                if not path.is_file():
                    self.skipTest("%s not installed" % name)
                self.assertEqual(tier, tier_of(path))
                self.assertNotRegex(read(path), r"(?m)^\s*model\s*:")


@unittest.skipIf(host_not_migrated(), SKIP_HOST_NOT_MIGRATED)
@unittest.skipUnless(HOST_AVAILABLE, SKIP_HOST)
class HostPermissionRoutingTest(unittest.TestCase):
    """Host-installed agents obey the same boundaries (blocked on the migration)."""

    def test_read_only_roles_stay_read_only(self):
        for role in READ_ONLY_ROLES:
            path = HOST_DIR / ("%s.md" % role)
            if not path.is_file():
                continue
            perm = permission(path)
            with self.subTest(role=role):
                for action in ("edit", "write"):
                    self.assertNotEqual("allow", perm.get(action))


@unittest.skipUnless(HOST_AVAILABLE, SKIP_HOST)
class ProfileBindingTest(unittest.TestCase):
    """Every role the family names is bound to a model by the host profiles."""

    BOUND = ("pdca-planner", "pdca-check", "pdca-escalate", "pdca-executor",
             "pdca-orchestrator")
    RETIRED = ("planner", "check", "escalate", "security-auditor")

    def test_both_profiles_bind_every_role(self):
        """A profile either binds every role or opts out of PDCA as a whole.

        A bound role never inherits the primary's (expensive) model. A profile that
        denies the `pdca*` skills **and** the `pdca*` subagents cannot run the family
        at all, so the inheritance risk does not exist there and bindings are not
        required. Half-states — some roles bound, some not, no explicit opt-out —
        stay failures.
        """
        for profile in ("deepseek.jsonc", "gp.jsonc"):
            cfg = load_jsonc(PROFILES / profile)
            agents = cfg.get("agent") or {}
            bound = [role for role in self.BOUND if (agents.get(role) or {}).get("model")]
            if pdca_disabled(cfg):
                with self.subTest(profile=profile):
                    self.assertEqual(
                        [], bound,
                        "%s: PDCA is disabled in this profile, so no role may be bound"
                        % profile)
                continue
            for role in self.BOUND:
                with self.subTest(profile=profile, role=role):
                    self.assertTrue((agents.get(role) or {}).get("model"),
                                    "%s: %s has no model (and the profile does not disable PDCA)"
                                    % (profile, role))

    def test_retired_bare_roles_have_no_binding_and_no_agent_file(self):
        for profile in ("deepseek.jsonc", "gp.jsonc"):
            agents = load_jsonc(PROFILES / profile)["agent"]
            for role in self.RETIRED:
                with self.subTest(profile=profile, role=role):
                    self.assertNotIn(role, agents)
                    self.assertFalse((HOST_DIR / ("%s.md" % role)).exists())


@unittest.skipUnless(HOST_AVAILABLE, SKIP_HOST)
class AdditiveIntegrationTest(unittest.TestCase):
    def test_family_skills_are_not_in_the_always_on_pack(self):
        lines = {
            ln.strip() for ln in read(SKILLS_KEEP).splitlines()
            if ln.strip() and not ln.lstrip().startswith("#")
        }
        for name in FAMILY_SKILLS:
            with self.subTest(skill=name):
                self.assertNotIn(name, lines)


class OverlaySelectionTest(unittest.TestCase):
    """An overlay is hidden from host auto-selection, never forbidden to PLAN.

    Defect guarded: the `pdca-dotnet` description read "User-invoked — runs only when the user
    explicitly names it".  The planner treats a skill description as routing evidence, so it read
    that as a prohibition and routed a .NET task to the coder overlay.  A description must say who
    selects the overlay, the plan reference must say that auto-selection flags are not routing, and
    the base contract must say the same for the flags themselves.
    """

    OVERLAYS = ("pdca-coder", "pdca-dotnet")
    # Wording that reserves the skill for an explicit user invocation.
    RESERVED = re.compile(
        r"user[- ]invoked|only when the user explicitly names|"
        r"только когда пользователь|только по явному требованию",
        re.I,
    )
    LIMIT = 1024  # the host refuses a longer skill description

    def description(self, name: str) -> str:
        return frontmatter(FAMILY / name / "SKILL.md").get("description", "")

    def test_overlay_descriptions_do_not_reserve_the_skill_for_the_user(self) -> None:
        for name in self.OVERLAYS:
            with self.subTest(skill=name):
                description = self.description(name)
                self.assertTrue(description, "%s has no description" % name)
                self.assertIsNone(self.RESERVED.search(description), description)
                self.assertIn("PLAN", description, "%s does not name its selector" % name)

    def test_dotnet_is_selected_by_plan_and_inherits_the_coder_overlay(self) -> None:
        dotnet = self.description("pdca-dotnet")
        coder = self.description("pdca-coder")
        self.assertIn("pdca-coder", dotnet)
        self.assertIn("pdca-dotnet", coder)
        self.assertIn(".NET", dotnet)

    def test_descriptions_stay_within_the_host_limit(self) -> None:
        for name in FAMILY_SKILLS:
            with self.subTest(skill=name):
                description = self.description(name)
                self.assertTrue(description, "%s has no description" % name)
                self.assertLessEqual(len(description), self.LIMIT)

    def test_plan_reference_says_autoselection_is_not_routing(self) -> None:
        plan = " ".join(read(SKILL_DIR / "references/plan.md").split())
        self.assertIn("not a prohibition and not a routing signal", plan)
        self.assertIn("autoinvoke", plan)
        # the .NET route must be stated where the planner decides
        self.assertIn("`coder+.NET`", plan)

    def test_base_skill_says_a_hidden_overlay_is_not_forbidden(self) -> None:
        base = " ".join(read(BASE).split())
        self.assertIn("never forbid the base PLAN from selecting one", base)


if __name__ == "__main__":
    unittest.main()
