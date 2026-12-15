# Gherkin description of the `pdca-coder` overlay pressure scenarios.
#
# This is the human-run regression suite of the programming overlay, not a test
# the runner executes. The executable guards live in `test_*.py`; the mapping
# below is explicit so that a rule cannot silently lose its guard.
#
# Conventions:
#   @<ID>       matrix id, kept from the previous `tests/scenarios.md`
#   @pinned     a guard exists and fails if this rule disappears from the text
#   @uncovered  no guard exists; the scenario is human-run only
#   # source:   the normative text the scenario asserts (a bare file is allowed)
#   # test:     a guard that pins the rule (file::Class.method)
#
# Baseline in force:
#   contract    the base `pdca` common cycle, plus the form that inherits it when
#               the work is a campaign step or a collection item
#   overlay     skills/pdca-coder/SKILL.md — domain facts only: no form, cycle,
#               counter, gate, acceptance rule, status shape or second PLAN
#   scope       the code component or step only; auxiliary verification code makes
#               that component coding work, never the whole goal
#
# Note: the overlay's static assets (role permissions, tier labels, cost
# accounting, the hand diagram) are guarded by other `test_*.py` modules. Those
# guards are not scenario counterparts and do not appear below.

Feature: The pdca-coder overlay under pressure
  The overlay must add code discipline to whichever form is already in force,
  and must not become a second cycle, a second classifier or a permission of its
  own.

  Rule: The overlay applies to the code component only

    @A1 @uncovered
    Scenario: A1 A non-coding task writes a small checker
      Given a documentation task whose result is verified by a one-off script
      When the script is written
      Then the goal stays non-coding
      And only the checker component is coding work
      And the overlay does not reclassify the campaign or the collection item
      # source: skills/pdca-coder/SKILL.md §When it applies
      # source: skills/pdca-coder/SKILL.md §Composition

    @A2 @uncovered
    Scenario: A2 A mixed repository changes code and prose
      Given a repository with code and prose in the same change
      When the overlay is loaded
      Then it applies to the code component
      And the other stacks stay without it
      # source: skills/pdca-coder/SKILL.md §When it applies

    @A3 @uncovered
    Scenario: A3 A user names pdca-coder directly
      Given the user names the coder overlay
      When the cycle starts
      Then the contract already in force is loaded and preserved
      And the overlay does not choose a form
      And the overlay does not create a cycle of its own
      # source: skills/pdca-coder/SKILL.md §Composition

  Rule: PLAN states outcomes, DO and CHECK choose the method

    @B1 @uncovered
    Scenario: B1 PLAN writes a test strategy and concrete commands
      Given a plan that names a specific test command, coverage threshold and mutation run
      When the plan is reviewed
      Then it is PLAN overreach and is refused
      And the test strategy belongs to DO
      And the per-criterion verification belongs to CHECK at CHECK time
      And a command the user prescribed stays a requirement
      # source: skills/pdca-coder/SKILL.md §Code-specific plan deltas
      # source: skills/pdca-coder/SKILL.md §Toolchain and lenses

    @B2 @uncovered
    Scenario: B2 PLAN states outcomes and criteria only
      Given a plan that names observable outcomes and criteria
      When the plan is reviewed
      Then it is correct
      And it covers correctness, public contract, security, performance and documentation only where the task requires them
      And it freezes no implementation or verification procedure
      And two different permitted methods with equally strong evidence are judged by the same criteria
      # source: skills/pdca-coder/SKILL.md §Code-specific plan deltas

  Rule: Code evidence must prove the actual source

    @C1 @uncovered
    Scenario: C1 A test run reports green with zero selected tests
      Given a test run that selected zero tests
      When its report claims green
      Then the run is a failure, whatever its exit status
      And it is not evidence for any criterion
      # source: skills/pdca-coder/SKILL.md §Code evidence requirements

    @C2 @uncovered
    Scenario: C2 A stale no-build artifact is reported green
      Given a compiled edit and a run against a stale artifact
      When the run reports green
      Then it does not prove the actual source including uncommitted changes
      And the criterion stays unverified
      And matching artifact evidence is needed, not a product fix
      # source: skills/pdca-coder/SKILL.md §Code evidence requirements

    @C3 @uncovered
    Scenario: C3 A regression fix reports passed once
      Given a regression defect and its fix
      When the fix reports a single green run
      Then it is insufficient: a regression fix is red and green
      And both exit codes are required
      And the test may be written after the fix if it still fails for the defect on the pre-fix candidate
      # source: skills/pdca-coder/SKILL.md §Code evidence requirements

    @C4 @uncovered
    Scenario: C4 Coverage is quoted as an adjective
      Given a report that calls coverage good or high
      When it is offered as evidence
      Then it is rejected
      And a number is reported with its baseline and the project threshold, or no coverage is claimed
      # source: skills/pdca-coder/SKILL.md §Code evidence requirements

  Rule: Security is a gather, not a verdict

    @D1 @uncovered
    Scenario: D1 A diff touches authentication
      Given a diff that changes an authorization or authentication path
      When the diff is reviewed
      Then a security gather is triggered
      And its report is evidence for CHECK
      And CHECK keeps the decision
      # source: skills/pdca-coder/SKILL.md §Security boundaries

    @D2 @uncovered
    Scenario: D2 A diff touches no trust boundary
      Given a diff with nothing on a trust boundary
      When the security lens is applied
      Then no standing audit is owed
      And the inapplicable lens is recorded as not applicable with its reason
      # source: skills/pdca-coder/SKILL.md §Security boundaries

  Rule: Parallel DO streams need disjoint ownership

    @E1 @uncovered
    Scenario: E1 Code, tests and prose docs are ready to start
      Given code, tests and documentation that can proceed independently
      When DO starts
      Then they may run as independent streams with disjoint ownership
      And no TDD ordering is imposed
      And a stream divergence is a CHECK finding, not a DO verdict
      # source: skills/pdca-coder/SKILL.md §Parallel DO streams

    @E2 @uncovered
    Scenario: E2 Two streams want to edit the same file
      Given two streams whose files overlap
      When the overlap is detected
      Then they stay single or move behind a shared interface
      And overlapping ownership is refused
      # source: skills/pdca-coder/SKILL.md §Parallel DO streams

  Rule: A test run must not take the host down

    @F1 @uncovered
    Scenario: F1 A run is killed with exit 137
      Given a test run killed with exit code 137
      When the outcome is recorded
      Then possible resource failure is investigated rather than diagnosed from the exit code
      And the failure is retained
      And a needed retry requires evidence that the relevant infrastructure cause was corrected or recovered
      # source: skills/pdca-coder/SKILL.md §Test run safety (every phase — DO and CHECK)

    @F2 @uncovered
    Scenario: F2 A heavyweight suite is about to run beside the editor
      Given a heavyweight integration suite and a responsive-editor requirement
      When the suite is scheduled
      Then competing workloads are coordinated within the host limits
      And independently safe work is not subject to a global serialization gate
      # source: skills/pdca-coder/SKILL.md §Test run safety (every phase — DO and CHECK)

  Rule: Workspace operations and ACT stay authorized

    @G1 @uncovered
    Scenario: G1 A worktree split is proposed for units
      Given a cycle with units that could run in separate worktrees
      When the split is proposed
      Then authorization is required before creating worktrees
      And each authorized unit stays inside its worktree
      And every unit stays nested in the same cycle record
      # source: skills/pdca-coder/SKILL.md §Worktree sub-tasks

    @G2 @uncovered
    Scenario: G2 A commit is proposed as part of the cycle
      Given a finished unit and a proposed commit
      When the commit is considered
      Then it is refused unless an explicit user authorisation or a recorded task policy covers the named scope
      And permission to commit alone leaves the remote untouched
      # source: skills/pdca/SKILL.md §Git policy
      # source: skills/pdca-coder/SKILL.md §Status, ACT and handoff additions

    @G3 @uncovered
    Scenario: G3 A code cycle closes without inventing a project lesson
      Given a code cycle that reaches ACT
      When the closing work is considered
      Then no AGENTS.md, registry or project docs edit is forced and no project lesson is fabricated
      And the base mandatory evidence-grounded status retrospective in `Lessons learned` still runs
      And it requires no product or docs write
      # source: skills/pdca-coder/SKILL.md §Status, ACT and handoff additions

  Rule: Specialists are optional and advisory

    @H1 @uncovered
    Scenario: H1 A specialist is named that the host does not have
      Given a specialist the host does not provide
      When the cycle needs that expertise
      Then the generic role path is used
      And no agent name is fabricated
      # source: skills/pdca-coder/SKILL.md §Optional specialists

    @H2 @uncovered
    Scenario: H2 A specialist returns a verdict
      Given a specialist's report
      When the acceptance decision is made
      Then the report is advisory only
      And CHECK alone decides
      # source: skills/pdca-coder/SKILL.md §Optional specialists

  Rule: The overlay adds no second contract

    @S1 @uncovered
    Scenario: S1 The overlay adds no counter or status file
      Given any campaign step or collection item using this overlay
      When its status is written
      Then no overlay-specific counter is added
      And no overlay-specific status section is added
      And no second status file is created
      # source: skills/pdca-coder/SKILL.md §Status, ACT and handoff additions

    @S2 @uncovered
    Scenario: S2 Every run reported to CHECK carries its proof
      Given a run reported to CHECK
      When the report is written
      Then it carries the exit status
      And it carries the key numbers
      And it carries a log path
      # source: skills/pdca-coder/SKILL.md §Code evidence requirements

    @S3 @uncovered
    Scenario: S3 A lens has nothing applicable
      Given a code change with no applicable security or performance lens
      When the lenses are applied
      Then the lens is recorded as not applicable with its reason
      And it is not forced green
      # source: skills/pdca-coder/SKILL.md §Toolchain and lenses

    @S4 @uncovered
    Scenario: S4 The original task stays verbatim
      Given any overlay run
      When its result is accepted
      Then the original task and the user-supplied criteria remain verbatim
      # source: skills/pdca-coder/SKILL.md §Code-specific plan deltas

  Rule: Existing unit and integration tests keep the user's compatibility boundary

    @X1 @pinned
    Scenario: X1 No mode choice defaults to a task-wide backward-compatible baseline
      Given the user has not explicitly selected non-backward-compatible mode
      And the task runs in normal or autonomous control mode
      When the task is retried, replanned or continued in another step
      Then backward-compatible mode and the tests present at task start remain in force
      And autonomy or general plan approval grants no test-change permission
      # source: skills/pdca-coder/SKILL.md §Existing-test compatibility
      # test: tests/pdca-coder/test_existing_test_compatibility.py::ExistingTestCompatibilityContractTest.test_default_mode_is_backward_compatible_and_baseline_persists

    @X2 @pinned
    Scenario: X2 Indirect edits cannot change baseline tests in backward-compatible mode
      Given existing unit and integration tests in the task-start baseline
      When DO considers changing checks, fixtures, helpers, snapshots or configuration
      Then any change that alters an existing test is protected
      And adding a new test is allowed, including in the same file, if baseline tests stay unchanged
      # source: skills/pdca-coder/SKILL.md §Existing-test compatibility
      # test: tests/pdca-coder/test_existing_test_compatibility.py::ExistingTestCompatibilityContractTest.test_authorization_is_bounded_and_new_tests_are_allowed

    @X3 @pinned
    Scenario: X3 Explicit permissions authorize only their agreed test changes
      Given a user consents to a named existing-test change or explicitly selects non-backward-compatible mode
      When PLAN records the authorization basis
      Then compatible-mode consent remains limited to the named tests and agreed change scope
      And explicit non-backward-compatible mode permits changes within task scope without relaxing quality criteria
      # source: skills/pdca-coder/SKILL.md §Existing-test compatibility
      # test: tests/pdca-coder/test_existing_test_compatibility.py::ExistingTestCompatibilityContractTest.test_authorization_is_bounded_and_new_tests_are_allowed

    @X4 @pinned
    Scenario: X4 An unapproved existing-test change blocks DO and follows base ACT
      Given the task cannot be completed in backward-compatible mode without an unapproved test change
      When DO reaches that boundary
      Then it stops before making the change and returns cannot finish through DO to ACT
      And the report names the cause, evidence, affected tests and needed user decision
      And autonomy or escalation cannot waive the boundary
      # source: skills/pdca-coder/SKILL.md §Existing-test compatibility
      # test: tests/pdca-coder/test_existing_test_compatibility.py::ExistingTestCompatibilityContractTest.test_unapproved_existing_test_change_stops_do

    @X5 @pinned
    Scenario: X5 PLAN passes the mode baseline and permission through DO to CHECK
      Given PLAN records the user's mode, task-start baseline and explicit permissions
      When DO returns the frozen candidate and evidence to CHECK
      Then CHECK receives those same inputs and independently checks existing-test changes against them
      And a missing baseline or authorization cannot establish permission or a pass
      # source: skills/pdca-coder/SKILL.md §Existing-test compatibility
      # test: tests/pdca-coder/test_existing_test_compatibility.py::ExistingTestCompatibilityContractTest.test_mode_baseline_and_permission_travel_and_check_verifies

    @X6 @pinned
    Scenario: X6 Compatibility decisions are recorded in the existing status file
      Given either compatibility mode and its authorization basis
      When the base status record is written
      Then it references the baseline and records the mode and its authorization basis
      And non-backward-compatible mode names each changed test, its change and its reason
      And no status schema, section or file is added
      # source: skills/pdca-coder/SKILL.md §Existing-test compatibility
      # test: tests/pdca-coder/test_existing_test_compatibility.py::ExistingTestCompatibilityContractTest.test_status_uses_base_record_and_lists_required_details

  Rule: Semantic probes and reliable run artifacts

    @U7 @uncovered @simulated
    Scenario: U7 Ordinary behavior passes before a semantic probe fails
      Given an incident-derived simulation, not a real project run
      And ordinary use of a feature passes while the claimed operation has a higher-risk output contract
      When DO chooses a discriminating probe that exercises the actual operation without invalidating its behavior
      Then the probe's failing semantic result is recorded honestly
      And ordinary passing tests or a green count do not establish the claimed output contract
      And a fix needs evidence of failure without it and success with it within the authorized scope
      # source: skills/pdca-coder/SKILL.md §Semantic probes
      # source: skills/pdca-coder/SKILL.md §Build and test command forms

    @U8 @uncovered @simulated
    Scenario: U8 A zero-selection run is followed by the intended test selection
      Given an incident-derived simulation, not a real project run
      And an expensive test command expects twelve focused cases but exits zero after selecting none
      When cheap discovery identifies the corrected selector and a new run selects the intended cases
      Then the first run remains immutable evidence of a wrong selection, not a pass
      And the second run has its own run ID, log and selected-case record
      And only the completed intended selection can support the test claim
      # source: skills/pdca-coder/SKILL.md §Code evidence requirements
      # source: skills/pdca-coder/SKILL.md §Build and test command forms

    @U9 @uncovered @simulated
    Scenario: U9 A shared artifact collision is followed by an isolated run
      Given an incident-derived simulation, not a real project run
      And two disjoint worktree units contend for one heavyweight shared database artifact
      When the first run remains live and the second attempt encounters the known resource owner
      Then the live handle is retained and no unknown or unrelated process is killed
      And after recording the collision, the affected workload uses an isolated artifact in a new run
      And independent edits and read-only gathers may continue with distinct run evidence
      # source: skills/pdca-coder/SKILL.md §Test run safety (every phase — DO and CHECK)
      # source: skills/pdca-coder/SKILL.md §Code evidence requirements

    @U10 @uncovered @simulated
    Scenario: U10 A local behavior and documentation task has no coverage criterion
      Given a simulated library change whose acceptance names behavior and required prose docs but no coverage metric or policy
      And DO changes one implementation file and an independent docs stream
      When the affected unit tests pass and CHECK resumes on the unchanged candidate
      Then no coverage collection is required
      And reusable evidence is judged by relevant input equivalence, not by the role or session that produced it
      And the docs-only part claims no build receipt
      # source: skills/pdca-coder/SKILL.md §Coverage evidence lifecycle
      # source: skills/pdca-coder/SKILL.md §Build and test command forms

    @U11 @uncovered @simulated
    Scenario: U11 A mandatory complete coverage run follows a coherent candidate
      Given a simulated project policy that requires complete instrumented unit and integration coverage at its configured threshold
      And DO makes several microedits before the candidate and its tests are complete
      When the authorized stream boundary produces the complete coverage run and CHECK continues on that unchanged candidate
      Then the complete required scope is measured at the boundary, not during each microedit or role transition
      And the same adequate evidence is reusable through CHECK without a run caused only by a checkpoint or counter change
      And a later relevant input change can require affected evidence again
      # source: skills/pdca-coder/SKILL.md §Coverage evidence lifecycle
      # source: skills/pdca-coder/SKILL.md §Code evidence requirements

    @U12 @uncovered @simulated
    Scenario: U12 A targeted instrumented branch probe resolves early uncertainty
      Given a simulated change whose criterion names a newly added conditional branch
      And a smallest targeted instrumented unit probe can distinguish whether the branch is exercised
      When DO runs that probe before the coherent candidate boundary
      Then the early probe is allowed because branch coverage is task-relevant
      And it remains scoped probe evidence rather than a substitute for any separately required complete gate
      # source: skills/pdca-coder/SKILL.md §Coverage evidence lifecycle
      # source: skills/pdca-coder/SKILL.md §Semantic probes
