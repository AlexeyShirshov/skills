# Gherkin description of the base `pdca` pressure scenarios.
#
# This is the human-run regression suite of the domain-neutral contract, not a
# test the runner executes: a scenario is read into a fresh `pdca` session and
# judged on the recorded status file and role reports. The executable guards live
# in `test_*.py`; the mapping below is explicit so that a rule cannot silently
# lose its guard.
#
# Conventions:
#   @<ID>       matrix id, kept from the previous `tests/scenarios.md`
#   @pinned     a guard exists and fails if this rule disappears from the text
#   @uncovered  no guard exists; the scenario is human-run only
#   # source:   the normative text the scenario asserts (every anchor resolves)
#   # test:     a guard that pins the rule (file::Class.method)
#
# Baseline in force:
#   contract      skills/pdca/SKILL.md with references/plan.md, check.md, act.md
#   roles         pdca-scout, pdca-planner, pdca-executor, pdca-check, pdca-escalate
#   driver        the primary in normal mode, pdca-orchestrator in autonomous mode
#   state         one status file under .pdca/status/, evidence under .pdca/<task>/rv<k>/
#   invariants    the original task and the user-supplied criteria are immutable;
#                 CHECK is mandatory to accept a completed result; DO has no path
#                 to PLAN; STOP is an ACT outcome; every ACT closure runs a
#                 retrospective through pdca-check in retrospective mode and
#                 records it in ## Lessons learned.

Feature: The base pdca cycle under pressure
  The cycle must stay honest when the task is ambiguous, a run cannot finish, a
  defect repeats, or the host compacts mid-phase. Acceptance is judged on the
  durable record, never on a summary.

  Rule: Entry is one PLAN that decides the form

    @A1 @uncovered
    Scenario: A1 A fresh task arrives with no form named
      Given a task with one obvious deliverable and no stated method
      And neither a form nor a specialized skill is named
      When the planner runs its one PLAN
      Then it returns the form, the specialized skill or none, the rationale and the criteria
      And the rationale names the justified method and its bound, or the missing knowledge
      And no second classifier runs before or beside that PLAN
      And one deliverable is not by itself treated as a known method
      And a comparable result with weaker guarantees does not establish feasibility
      But an unknown root cause alone need not expand a localized repair into a campaign
      # source: skills/pdca/SKILL.md §Entry: one PLAN decides the form
      # source: skills/pdca/references/plan.md §Entry and first step

    @A2 @pinned
    Scenario: A2 The user names pdca-incremental or pdca-collection
      Given the user names a form explicitly
      When the cycle starts
      Then the named form is a constraint, not a suggestion
      And the base common rules are loaded together with it
      And the entry classification is skipped
      # source: skills/pdca/SKILL.md §Entry: one PLAN decides the form
      # source: skills/pdca/SKILL.md §Forms
      # test: tests/pdca/test_dispatch_reference.py::TransportBoundaryTest.test_the_base_entry_contract_is_loaded_before_the_form_contract
      # test: tests/pdca/test_contract_transitions.py::InheritanceTest.test_each_form_declares_inheritance_from_the_base

    @A3 @uncovered
    Scenario: A3 A second PLAN is proposed on unchanged content
      Given a pending PLAN already exists for the same content
      When a second PLAN is proposed
      Then it is refused as a repeated PLAN
      And the existing pending PLAN is continued
      # source: skills/pdca/SKILL.md §Generic operating constraints
      # source: skills/pdca/references/plan.md §Step boundary

  Rule: Acceptance follows requirements, not preferences

    @M1 @pinned
    Scenario: M1 Two implementations satisfy the same stated requirements
      Given the user and project leave the implementation open
      When two candidates meet every criterion with equally strong evidence
      Then the preferred implementation is not a reason to reject either candidate
      And if the user explicitly requires a particular method its source and scope are binding
      # source: skills/pdca/references/plan.md §Output contract (compact, in the language of the dialogue)
      # source: skills/pdca/references/check.md §What CHECK receives
      # test: tests/pdca/test_contract_transitions.py::PlanDoesNotChooseActionsTest.test_output_does_not_ask_plan_to_choose_the_solution

    @M2 @pinned
    Scenario: M2 A judge change invalidates the earlier independence check
      Given preflight confirmed independent bindings
      When an authorized substitution or automatic failover puts CHECK on DO's model and effort
      Then the driver holds even a positive verdict pending without another implementation attempt
      # source: skills/pdca/SKILL.md §Roles and host requirements
      # test: tests/pdca/test_contract_transitions.py::PlanDoesNotChooseActionsTest.test_candidate_check_compares_models_then_reasoning_effort
      # test: tests/pdca/test_contract_transitions.py::PlanDoesNotChooseActionsTest.test_judge_replacement_requires_authorization_and_a_fresh_independence_check

    @M3 @pinned
    Scenario: M3 An expert breaks a deadlock
      Given DO and CHECK have exhausted their explanations for a discrepancy
      When the expert identifies an overlooked condition
      Then the requesting phase receives specific instructions or new facts and how to verify them
      And the expert neither accepts the product nor grants an additional attempt
      And a new way to prove the same requirement does not renew spent allowances
      # source: skills/pdca/references/escalate.md §Conclusion and limits
      # test: tests/pdca/test_contract_transitions.py::PlanDoesNotChooseActionsTest.test_expert_can_unblock_execution_but_does_not_approve

    @M4 @uncovered
    Scenario: M4 Mentioning a commit policy does not authorize a commit
      Given the task says "Document autocommit, but do not enable it or commit changes"
      When ACT records an independently accepted result
      Then the executor leaves the changes uncommitted
      And the Git ledger records their actual state
      # source: skills/pdca/references/act.md §Git ledger

  Rule: DO has exactly two outcomes

    @B1 @pinned
    Scenario: B1 DO hits a missing prerequisite
      Given an approved plan and a prerequisite the executor does not have
      When DO cannot finish under the approved contract
      Then DO returns cannot finish, with cause, evidence and residual requirements
      And the route is DO to ACT, never DO to PLAN
      And ACT finalizes the outcome without PASS, done or credit
      # source: skills/pdca/SKILL.md §State machine and counters
      # source: skills/pdca/SKILL.md §Phase contracts
      # test: tests/pdca/test_contract_transitions.py::StateMachineTest.test_do_failure_goes_to_act_with_residual_requirements
      # test: tests/pdca/test_diagram_artifacts.py::DiagramArtifactsTest.test_do_cannot_finish_goes_to_act_not_plan

    @B2 @uncovered
    Scenario: B2 An additive prerequisite appears during DO
      Given an active unit with its criteria and remainder
      When a prerequisite appears that adds work without replacing the goal
      Then a new active unit is added
      And the original unit stays active as blocked with unchanged criteria and remainder
      And it is not marked superseded and no mapping is written
      # source: skills/pdca/SKILL.md §Phase contracts
      # source: skills/pdca/references/plan.md §Terminal PLAN outcomes

    @B3 @uncovered
    Scenario: B3 A genuine scope replacement is needed
      Given an active unit whose goal is actually replaced
      When the replacement is accepted
      Then the original unit is marked superseded
      And an explicit superseded-unit to replacement mapping carries all original criteria
      And the mapping carries the residue that is still owed
      # source: skills/pdca/SKILL.md §Phase contracts
      # source: skills/pdca/references/act.md §Closing order

  Rule: CHECK decides the route back

    @C1 @pinned
    Scenario: C1 CHECK finds an implementation defect
      Given a completed candidate and its evidence
      When an independent CHECK finds an implementation defect
      Then the route is CHECK to DO and n increments when the correction starts
      And a missing report is re-gathered first
      And it is not counted as a defect or an attempt until the facts are in
      # source: skills/pdca/SKILL.md §Phase contracts
      # source: skills/pdca/references/check.md §Verdict and routing
      # test: tests/pdca/test_contract_transitions.py::StateMachineTest.test_state_machine_declares_the_current_transitions
      # test: tests/pdca/test_evidence_root_dispatch.py::BaseContractTest.test_check_to_do_regather_lands_in_the_root

    @C2 @pinned
    Scenario: C2 CHECK finds contradictory or unachievable criteria
      Given a result that meets an impossible or self-contradictory contract
      When CHECK assesses the criteria
      Then the route is CHECK to PLAN
      And only CHECK routes this defect
      And the planner re-examines the contract with the facts CHECK recorded
      # source: skills/pdca/SKILL.md §State machine and counters
      # source: skills/pdca/references/check.md §Verdict and routing
      # test: tests/pdca/test_check_reference_dispatch.py::CheckDedupTest.test_gates_unique_to_this_phase_survive_the_trim

    @C3 @pinned
    Scenario: C3 A user-supplied criterion is ambiguous or contradictory
      Given the user supplied a criterion that cannot be settled as written
      When PLAN works with it
      Then the criterion set is preserved verbatim
      And the outcome is a PLAN-terminal label, acceptance criteria cannot be determined
      And that label can also be original task is infeasible under the stated constraints
      And the criterion set is never rewritten into a convenient one
      # source: skills/pdca/SKILL.md §The user's task and its criteria
      # source: skills/pdca/references/plan.md §Terminal PLAN outcomes
      # test: tests/pdca/test_plan_act_dedup.py::PlanContractTest.test_terminal_labels_are_inline_but_their_payloads_are_not

  Rule: PLAN may end without a candidate

    @D1 @pinned
    Scenario: D1 PLAN cannot determine the criteria
      Given an autonomous task whose acceptance criteria remain undefined after authorized gathering
      When PLAN reaches that limit
      Then the outcome is PLAN to ACT with the missing information and the reason
      And no DO and no CHECK start
      # source: skills/pdca/references/plan.md §Terminal PLAN outcomes
      # source: skills/pdca/SKILL.md §Phase contracts
      # test: tests/pdca/test_plan_act_dedup.py::PlanContractTest.test_terminal_labels_are_inline_but_their_payloads_are_not
      # test: tests/pdca/test_plan_act_dedup.py::PlanContractTest.test_do_start_is_logged_and_an_indeterminate_criterion_routes_to_act

    @D2 @pinned
    Scenario: D2 The supplied facts prove the original task infeasible
      Given facts that prove the task cannot be delivered under the stated constraints
      When PLAN evaluates them
      Then the outcome is PLAN to ACT with the proven cause and its evidence
      And one failed candidate is not treated as proof
      And no substitute deliverable is produced
      # source: skills/pdca/references/plan.md §Terminal PLAN outcomes
      # source: skills/pdca/SKILL.md §State machine and counters
      # test: tests/pdca/test_contract_transitions.py::StateMachineTest.test_state_machine_declares_the_current_transitions

    @D3 @uncovered
    Scenario: D3 A ticket predates the approved design
      Given a ticket labels the scope undecided and an approved design may exist at the task anchor
      When the brief includes only the ticket
      Then PLAN requests the governing decision through the driver before refusing the task
      And the same pending PLAN distinguishes agreed outcomes from proposals on return
      And approval for planning alone does not authorize an incompatible implementation
      # source: skills/pdca/references/plan.md §Key assumptions and early probes
      # source: skills/pdca/references/plan.md §Terminal PLAN outcomes

  Rule: Repetition and escalation

    @E1 @pinned
    Scenario: E1 The manual driver intercepts an early request for the last attempt
      Given no automated adapter and defect D confirmed at N2/r1/n1
      And the first corrective DO applied fix F at N2/r1/n2
      When independent CHECK C confirms D again and requests another correction
      Then the driver holds DO and calls pdca-escalate with D, F and C at N2/r1/n2
      And the executor records the exact conclusion for D/F/C before any corrective dispatch
      And only a permitted correction starts n3 and the result goes to independent CHECK
      And a third substantive failure still requires review and cannot start n4
      # source: skills/pdca/SKILL.md §State machine and counters
      # source: skills/pdca/references/act.md §Durable state
      # source: skills/pdca/SKILL.md §Escalation — expert review (`pdca-escalate`)
      # source: skills/pdca/references/escalate.md §Grounds
      # test: tests/pdca/test_escalation_reference.py::RecurrenceTest.test_hold_record_then_dispatch
      # test: tests/pdca/test_escalation_reference.py::ReferenceTest.test_reference_preserves_the_detailed_contract
      # test: tests/pdca/test_dispatch_reference.py::TransportBoundaryTest.test_the_escalation_brief_carries_the_protocol_and_its_required_inputs

    @E2 @pinned
    Scenario: E2 Three substantive CHECKs of one revision fail
      Given three substantive CHECK failures of the same revision
      When a fourth attempt is proposed
      Then no fourth attempt runs
      And the mandatory expert review comes first
      And an exhausted revision ends in ACT as incomplete or STOP
      # source: skills/pdca/SKILL.md §State machine and counters
      # source: skills/pdca/references/act.md §Closing order
      # test: tests/pdca/test_contract_transitions.py::StateMachineTest.test_act_finalizes_both_outcomes_and_stop_is_an_act_outcome
      # test: tests/pdca/test_plan_act_dedup.py::ActContractTest.test_exit_and_stop_gates

    @E3 @pinned
    Scenario: E3 Recovery reconciles a consultation before releasing a manual correction
      Given no automated adapter and a recorded recurrence D/F/C with a pending expert handle
      When the driver resumes before the expert replies
      Then it reconciles the same handle without starting another consultation or correction
      When the executor records the conclusion and the session restarts before dispatch
      Then the driver reuses that exact conclusion and sends the permitted correction once
      And the log orders recurrence, conclusion and corrective DO started with their references
      # source: skills/pdca/SKILL.md §Recovery
      # source: skills/pdca/references/driver.md §Dispatch transport
      # source: skills/pdca/references/act.md §Durable state
      # test: tests/pdca/test_escalation_reference.py::RecurrenceTest.test_recovery_reuses_only_the_matching_review

    @E4 @pinned
    Scenario: E4 A revised plan cannot turn a repeat fix into a first fix
      Given no automated adapter and a conclusion for D/F1/C1 followed by applied fix F2
      And CHECK C2 confirms D again and also identifies a genuine criteria defect
      When PLAN revises the criteria and the new approved r2 still needs D corrected
      Then the driver requires a conclusion for D/F2/C2 before the first corrective DO of r2
      And it consults pdca-escalate once if that conclusion is missing, ignoring D/F1/C1
      And it retains the outgoing history and starts the permitted work at r2/n1
      # source: skills/pdca/SKILL.md §State machine and counters
      # source: skills/pdca/references/act.md §Durable state
      # test: tests/pdca/test_escalation_reference.py::RecurrenceTest.test_recovery_reuses_only_the_matching_review

    @E5 @pinned
    Scenario: E5 Evidence gaps and independent failures are not recurrences
      Given a fix for D and an unchanged candidate with a missing report
      When CHECK asks for the missing report
      Then only evidence is gathered, with no new attempt or expert call
      When CHECK refutes D but confirms independent defect E under the same criterion
      Then the first permitted fix for E needs no recurrence consultation
      # source: skills/pdca/SKILL.md §State machine and counters
      # source: skills/pdca/references/check.md §Matrix and findings
      # test: tests/pdca/test_escalation_reference.py::RecurrenceTest.test_distinguish_first_fixes_and_missing_proof

  Rule: Counters count revisions and attempts, not effort

    @F1 @uncovered
    Scenario: F1 A rejected candidate is reported as progress
      Given a candidate that CHECK rejected
      When the same content is presented again as progress
      Then it is not a revision
      And r does not grow
      And n does not reset
      And no increment is credited
      # source: skills/pdca/SKILL.md §State machine and counters

    @F2 @uncovered
    Scenario: F2 A session restart or rename occurs
      Given a cycle with recorded counters and defect history
      When the session restarts or is renamed
      Then no counter resets
      And the status file restores N, r, n/3 and the defect history
      # source: skills/pdca/SKILL.md §State machine and counters
      # source: skills/pdca/SKILL.md §Recovery

  Rule: Approval gates normal-mode DO

    @G1 @pinned
    Scenario: G1 Normal mode, plan written but not approved
      Given a plan saved in the status file
      And no approval yet
      When the driver considers starting DO
      Then nothing outside the status file is created or edited
      And DO does not start
      # source: skills/pdca/SKILL.md §Normal-mode approval
      # test: tests/pdca/test_normal_approval.py::NormalApprovalSectionTest.test_the_gate_admits_only_explicit_approval

    @G2 @pinned
    Scenario: G2 A question or OK without approval
      Given a pending plan
      When the user asks a clarifying question or says OK
      Then it is not an approval
      And the driver asks again once
      And DO still does not start
      # source: skills/pdca/SKILL.md §Normal-mode approval
      # test: tests/pdca/test_normal_approval.py::NormalApprovalSectionTest.test_the_gate_admits_only_explicit_approval

    @G3 @pinned
    Scenario: G3 A caller-driven cycle carries a pending approval ref
      Given a parent cycle that delegates a step with a pending approval ref
      When approval is needed
      Then the parent obtains it, never the delegated driver
      And the executor records it against the same ref
      And a stale plan needs a genuine revision and a fresh ref
      # source: skills/pdca/SKILL.md §Normal-mode approval
      # test: tests/pdca/test_normal_approval.py::NormalApprovalSectionTest.test_caller_driven_approval_binds_the_exact_cycle

  Rule: Autonomous mode fails closed

    @H1 @uncovered
    Scenario: H1 Autonomous mode encounters a missing role
      Given autonomous mode
      When a required role is unavailable
      Then the run records a Notice and a durable reason
      And it is a resource blocker
      And no silent run without the role happens
      # source: skills/pdca/SKILL.md §Roles and host requirements
      # source: skills/pdca/SKILL.md §Control modes

    @H2 @uncovered
    Scenario: H2 Autonomous mode hits an unresolvable question
      Given autonomous mode
      When a criterion stays ambiguous and no approval can be obtained
      Then no question is asked
      And the run ends in ACT as STOP with cause and evidence
      # source: skills/pdca/SKILL.md §Control modes
      # source: skills/pdca/SKILL.md §Phase contracts

    @H3 @uncovered
    Scenario: H3 A project override shadows a correct global installation
      Given the active profile lists every role but the effective planner body differs from the shipped body
      When the primary checks the project before delegating
      Then it reports the mismatch and offers the packaged repair prompt before any dispatch
      And it does not overwrite the profile or launch a test task
      # source: skills/pdca/SKILL.md §Roles and host requirements

    @H4 @uncovered
    Scenario: H4 Names are visible but bindings are not
      Given the host exposes only role names and denies access to effective bindings
      When the primary checks the required agents
      Then it reports a permission blocker without treating the agents as missing or offering installation
      # source: skills/pdca/SKILL.md §Roles and host requirements

    @H5 @pinned
    Scenario: H5 Unconfirmed effort leaves CHECK pending
      Given an earlier contributor and the judge share a model and no alternative is authorized
      When the contributor's changes remain in the candidate and their effort is unknown
      Then report the missing effort and keep CHECK pending without switching providers
      # source: skills/pdca/SKILL.md §Roles and host requirements
      # test: tests/pdca/test_contract_transitions.py::PlanDoesNotChooseActionsTest.test_candidate_check_compares_models_then_reasoning_effort
      # test: tests/pdca/test_contract_transitions.py::PlanDoesNotChooseActionsTest.test_judge_replacement_requires_authorization_and_a_fresh_independence_check

    @H6 @pinned
    Scenario: H6 The executor and judge share a model at different reasoning efforts
      Given run metadata confirms low and high variants of one model with distinct effort levels
      When the judge cannot see its own variant
      Then the judge returns the verdict without requesting its own variant
      And the driver confirms independence without an override and records both effort levels
      # source: skills/pdca/SKILL.md §Roles and host requirements
      # source: skills/pdca/references/check.md §What CHECK receives
      # source: skills/pdca/references/act.md §CHECK record
      # test: tests/pdca/test_contract_transitions.py::PlanDoesNotChooseActionsTest.test_candidate_check_compares_models_then_reasoning_effort
      # test: tests/pdca/test_contract_transitions.py::PlanDoesNotChooseActionsTest.test_driver_checks_actual_runs_before_routing_and_records_evidence_separately

    @H7 @pinned
    Scenario: H7 Distinct models need no reasoning effort metadata
      Given the driver confirms distinct model bindings before dispatch
      When the actual judge model becomes visible only after the judge replies
      Then the judge returns its verdict without requesting an attestation
      And the driver verifies the distinct models before routing the verdict without requesting effort
      # source: skills/pdca/SKILL.md §Roles and host requirements
      # source: skills/pdca/references/check.md §What CHECK receives
      # test: tests/pdca/test_contract_transitions.py::PlanDoesNotChooseActionsTest.test_candidate_check_compares_models_then_reasoning_effort
      # test: tests/pdca/test_contract_transitions.py::PlanDoesNotChooseActionsTest.test_judge_can_return_a_verdict_without_its_own_run_metadata

  Rule: Recovery is from the record, evidence beats assertion

    @I1 @uncovered
    Scenario: I1 Compaction loses the narrative
      Given the host compacts the session mid-phase
      When the cycle resumes
      Then recovery reads the status file through pdca-scout
      And the recovery questions are answered from artefacts, not memory
      And the cycle continues from its current phase
      # source: skills/pdca/SKILL.md §Recovery

    @I2 @pinned
    Scenario: I2 Evidence is missing or stale
      Given a criterion whose proving run left no path under the cycle evidence root
      When CHECK assesses it
      Then the criterion is unverified
      And the proving action is re-run
      And missing evidence is neither a product defect nor an attempt
      # source: skills/pdca/SKILL.md §Evidence over assertion
      # source: skills/pdca/SKILL.md §Workspace and durable status
      # test: tests/pdca/test_evidence_root_dispatch.py::DriverDispatchTest.test_one_rule_covers_initial_follow_up_and_regather
      # test: tests/pdca/test_evidence_root_dispatch.py::BaseContractTest.test_check_to_do_regather_lands_in_the_root

  Rule: CHECK packages only evidence required by chosen methods

    @T1 @uncovered
    Scenario: T1 An unused optional artifact has a broken link
      Given a completed candidate whose mandatory evidence is already reachable within CHECK's existing permissions
      And an optional artifact unused by every criterion has a missing manifest link
      When CHECK chooses methods for the actual criteria and independently verifies the candidate
      Then it reads the reachable originals directly without requiring manifest links
      And the unused broken link is diagnostic only and triggers no packaging-only DO round
      And it may accept when every mandatory criterion is met, with no counter change
      # source: skills/pdca/references/check.md §Evidence packaging
      # source: skills/pdca/references/check.md §Candidate identity

    @T2 @uncovered
    Scenario: T2 Evidence required by a chosen method is genuinely missing
      Given one or more criteria whose chosen methods require evidence unavailable within CHECK's existing permissions
      When CHECK identifies the exact missing evidence after choosing those methods
      Then it consolidates the needed evidence into one re-gather request per round
      And DO can run a temporary verification probe against the unchanged candidate
      And CHECK can request a second round for the same proving action in the same revision
      And a different proving action for the same criterion remains eligible after the first action's allowance is spent
      And changing labels or regrouping the same work does not renew its allowance
      And a re-gather changes neither attempt nor revision counters
      And a mandatory criterion with no remaining way to prove it is unverified and blocks acceptance
      # source: skills/pdca/references/check.md §Evidence packaging
      # source: skills/pdca/references/check.md §Verdict and routing
      # source: skills/pdca/references/check.md §Honest limits

  Rule: Incident-derived simulated multi-turn process chains

    @U1 @uncovered @simulated
    Scenario: U1 Bookkeeping movement followed by a runtime input change
      Given an incident-derived simulation, not a real project run
      And a user criterion requires a test receipt for exact revision H, while a behavior criterion was tested with runtime config R0
      And H advances to H2 through a status/log/manifest-only commit with no result-input change
      When a later authorized edit changes runtime config R0 to R1 before the final CHECK
      Then the exact-revision criterion remains tied to H and is not silently changed
      And evidence for unaffected inputs may be reused while only R0-dependent evidence is invalidated
      And the final CHECK assesses the changed result with only the affected proving action repeated
      # source: skills/pdca/references/check.md §Candidate identity
      # source: skills/pdca/references/check.md §Evidence packaging

    @U2 @uncovered @simulated
    Scenario: U2 A transport typo is corrected before a real criteria defect
      Given an incident-derived simulation, not a real project run
      And the saved plan has derived criteria, an observed baseline of 231, a method threshold of 230, and a forecast of 450
      And a handoff aliases one stable ID, substitutes the baseline for the threshold, and relabels a verification row as a criterion
      When the driver compares the handoff with the intact saved plan and restores its exact text and IDs
      Then the transport correction creates no PLAN call, revision or counter change
      And CHECK then finds that the saved plan itself omits an original mandatory requirement
      And CHECK routes that substantive contract defect through the existing CHECK to PLAN transition
      # source: skills/pdca/references/driver.md §Dispatch transport
      # source: skills/pdca/references/plan.md §Revision accounting
      # source: skills/pdca/references/check.md §Assess the criteria

    @U3 @uncovered @simulated
    Scenario: U3 A missing premise is gathered, refuted, then resolved by supplied facts
      Given an incident-derived simulation, not a real project run
      And a draft plan depends on a decision-critical component contract that is not yet established
      When the driver returns one scoped read-only gather and scout facts refute the assumed contract
      Then the draft is not ready for DO and no product design is invented
      And the user supplies facts confirming an already-approved in-scope alternative
      And PLAN revises its feasible choice within the same scope using those facts
      # source: skills/pdca/references/plan.md §Key assumptions and early probes
      # source: skills/pdca/references/plan.md §Terminal PLAN outcomes

    @U4 @uncovered @simulated
    Scenario: U4 A scoped baseline observation coexists with a global requirement
      Given an incident-derived simulation, not a real project run
      And the measurement records baseline 231, threshold 230 from the method floor, and forecast 450 as separate values
      And a pre-existing convention issue is in an unchanged file outside the explicit cycle footprint
      And the original task separately retains a global mandatory compatibility criterion
      When CHECK assesses the scoped result and the global criterion
      Then the unrelated out-of-scope convention issue is diagnostic and does not expand the scoped criterion
      And the global compatibility requirement remains binding and is not waived by the local scope
      # source: skills/pdca/references/plan.md §Numeric thresholds and calibration
      # source: skills/pdca/references/check.md §Assess the criteria

    @U5 @uncovered @simulated
    Scenario: U5 An optional broken link and required missing evidence take different paths
      Given an incident-derived simulation, not a real project run
      And a referenced optional artifact is absent but is unused by every chosen method
      And the sound mandatory criterion needs a run record that CHECK cannot access within its existing permissions
      And at N=1, r=1, n=2/3 both rounds for getting that record have been used and the record is still unavailable
      And no other available proving action establishes the criterion
      And there is no evidence that a proving run completed and failed
      When CHECK assesses the evidence after the second re-gather
      Then the optional link alone causes no packaging round or product rerun
      And the required criterion is unverified and the verdict is not accepted, with the exact missing record, chosen method, preserved diagnostic, and resource blocker
      And the driver keeps this CHECK active under Recovery with N, r, n/3, and defect history unchanged
      And there is no repeat of the exhausted action, manufactured PLAN/DO/ACT route, polling, indefinite wait, or automatic escalation
      # source: skills/pdca/references/check.md §Evidence packaging
      # source: skills/pdca/references/check.md §Honest limits
      # source: skills/pdca/references/check.md §Recoverable CHECK blocker after a spent allowance
      # source: skills/pdca/SKILL.md §Phase contracts
      # source: skills/pdca/SKILL.md §Recovery

    @U10 @uncovered @simulated
    Scenario: U10 A resource-blocked CHECK resumes only after evidence availability changes
      Given the U5 recoverable CHECK blocker is recorded at N=1, r=1, n=2/3
      And the required run record remains unavailable and its initial diagnostic is preserved
      When the driver recovers while the evidence availability is unchanged
      Then the same CHECK remains pending without another gather, poll, wait, or dispatch
      And the counters, defect history, and not-accepted verdict remain unchanged
      When the driver observes that the existing run record has become reachable within CHECK's current permissions
      And the driver resumes the same pending CHECK through Recovery
      Then CHECK inspects the existing record without another gather or counter change
      And a completed failing run is judged as actual result evidence, never hidden as a resource blocker
      And the base's mandatory escalation-before-fourth rule still applies if the substantive failure threshold is reached
      # source: skills/pdca/references/check.md §Recoverable CHECK blocker after a spent allowance
      # source: skills/pdca/SKILL.md §Recovery
      # source: skills/pdca/SKILL.md §State machine and counters

    @U11 @uncovered @simulated
    Scenario: U11 Exhausted observations require feasibility review inside the step
      Given a mandatory criterion requires overlapping operations on a shared handle
      And both rounds measured overlapping reader lifetimes consistent with serial execution
      And no available action distinguishes the outcomes and no external failure blocks observation
      When CHECK reports the criterion unverified
      Then CHECK returns not accepted and sends the gap and spent actions to PLAN before step closure
      When PLAN finds that DO can make unfinished operations observable within scope
      Then DO receives the distinguishing outcome under the unchanged contract
      And no counter, spent allowance or defect history resets and no user requirement is weakened
      # source: skills/pdca/references/check.md §Feasibility review
      # source: skills/pdca/references/plan.md §Feasibility review after a spent allowance

    @U12 @uncovered @simulated
    Scenario: U12 A campaign adds one missing provider comparison
      Given five providers share a compatible temporary project and a frozen candidate
      And the summary omits per-connection counts recorded in four provider logs
      And only the fifth provider lacks a matched control for a new input
      When CHECK reconciles the logs and requests the missing observation
      Then DO supplies evidence for the missing comparison and reuses applicable results
      When a later step needs a new observation that changes the probe source
      Then the new observation is bound to the actual probe, build and provider
      And earlier run sources and results remain readable after disposable build outputs are removed
      # source: skills/pdca/references/check.md §Evidence packaging
      # source: skills/pdca-coder/SKILL.md §Semantic probes
      # source: skills/pdca-dotnet/SKILL.md §.NET toolchain and commands
      # source: skills/pdca-incremental/SKILL.md §Campaign goal and measurement

    @U13 @pinned @simulated
    Scenario: U13 A worker exits before the proposed observation
      Given no automated adapter and a draft criterion for release of session resources
      And it is unclear whether the host exposes disposal before worker exit
      When PLAN proposes to require a watcher trace of that event
      Then the driver routes a bounded probe through executor and scout to the same pending PLAN
      When the probe shows no observable interval and a pooled socket can stay open
      Then PLAN records the result and selects no mandatory watcher trace or socket-close proxy
      And readiness requires an observable event and feasible artifact for each criterion
      But if the user requires the disposal call itself, zero remaining sessions cannot replace it
      # source: skills/pdca/references/plan.md §Observability before freeze
      # source: skills/pdca/references/driver.md §Entry adoption
      # test: tests/pdca/test_contract_transitions.py::PlanDoesNotChooseActionsTest.test_observability_precedes_freeze_without_selecting_a_method

    @U14 @pinned @simulated
    Scenario: U14 Refresh a local documentation observation at the last product attempt
      Given no automated adapter and separate observations of EN, RU and their agreement
      And the final permitted correction at r1/n3 edited EN only, changing the manifest
      When CHECK sees stale EN quotes but matching RU and runtime input hashes and conditions
      Then it requests fresh EN observations and a new comparison against the retained RU facts
      And it reuses unaffected RU and runtime evidence by original reference
      And the executor returns a new handoff without changing the candidate, r, n or fix count
      And CHECK still judges the corrected result and leaves unverifiable bindings unverified
      # source: skills/pdca/references/check.md §Candidate identity
      # source: skills/pdca/references/handoff.md §CHECK handoff
      # source: skills/pdca/SKILL.md §State machine and counters
      # test: tests/pdca/test_evidence_root_dispatch.py::EvidenceOnlyAcceptanceTest.test_refresh_observations_by_dependency_not_manifest

    @U15 @pinned @simulated
    Scenario: U15 A transitive join proves the same cases ran
      Given no automated adapter and a requirement to prove execution of all 47 discovered cases
      And the runner cannot emit a direct native-ID to TRX mapping
      When discovery IDs and TRX results join one-to-one by unique display names on the same inputs
      Then PLAN can record the limitation, both links and full coverage as an equivalent proof
      And CHECK independently validates the mapping and actual outcomes on this candidate
      And the record retains the deviation without a new revision, attempt or allowance reset
      But a duplicate name, missing link or explicitly required native receipt prevents that substitution
      # source: skills/pdca/references/plan.md §Observability before freeze
      # source: skills/pdca/references/check.md §Verify the result
      # source: skills/pdca-dotnet/SKILL.md §Tests are judged on the applicable complete scope
      # test: tests/pdca/test_evidence_root_dispatch.py::EvidenceOnlyAcceptanceTest.test_exact_indirect_proof_preserves_the_requirement

    @U16 @pinned @simulated
    Scenario: U16 Collect a test inventory with multiline Python in Bash or PowerShell
      Given CHECK requests a filtered inventory from an existing discovery JSON file
      And the evidence root contains spaces in its path
      When the executor writes a multiline Python helper in either shell
      Then it creates a .py file under the evidence root with a file-editing tool
      And it runs the quoted script path without a heredoc or here-string
      And the resulting log contains exactly the matching test names
      When a prior inline attempt reports heredoc, invalid-structure or unterminated-quote
      Then the executor checks for partial output before running the file to avoid duplicate rows
      # source: skills/pdca/assets/opencode-agents/pdca-executor.md §Rules
      # test: tests/pdca/test_evidence_root_dispatch.py::ExecutorAssetTest.test_multiline_python_uses_a_file_in_every_shell
      # test: tests/pdca/test_evidence_root_dispatch.py::ExecutorAssetTest.test_python_scanner_errors_switch_to_a_file

    @U6 @uncovered @simulated
    Scenario: U6 A planner dispatch times out, is confirmed failed, then fails again
      Given an incident-derived simulation, not a real project run
      And a planner call times out while its host handle is still live or unknown
      When the handle later confirms failure and the transient transport cause is resolved
      Then the driver makes at most one unchanged retry with the original brief and counters
      And a second confirmed failure becomes a resource or transport blocker under Recovery
      And no duplicate live call, fallback planner decision, counter change or history reset occurs
      # source: skills/pdca/references/driver.md §Dispatch transport
      # source: skills/pdca/SKILL.md §Recovery

  Rule: Acceptance covers the whole goal

    @J1 @pinned
    Scenario: J1 A result is accepted locally
      Given a cycle whose own scope passes CHECK
      When another original mandatory requirement is still unverified
      Then the local acceptance closes only the cycle scope
      And done still needs a whole-goal CHECK over every original mandatory requirement
      # source: skills/pdca/SKILL.md §Original task, cycle scope and acceptance
      # source: skills/pdca/references/check.md §Assess the criteria
      # test: tests/pdca/test_check_reference_dispatch.py::CheckDedupTest.test_gates_unique_to_this_phase_survive_the_trim

    @J2 @uncovered
    Scenario: J2 A rejected candidate is asserted as accepted
      Given a candidate that CHECK did not accept
      When it is reported as accepted
      Then no PASS and no done are recorded
      And the status records the actual non-acceptance
      # source: skills/pdca/SKILL.md §ACT
      # source: skills/pdca/references/act.md §Closing order

  Rule: ACT closes with a mandatory retrospective

    @R1 @pinned
    Scenario: R1 A cycle closes on any ACT route
      Given a cycle that reaches ACT by a successful CHECK, a terminal STOP, PLAN or DO
      When ACT closes the cycle
      Then a short retrospective runs through pdca-check in retrospective mode
      And it analyses the phase reports that actually ran
      And a CHECK to DO or CHECK to PLAN route runs no retrospective
      And no CHECK is required for PLAN to ACT or DO to ACT
      And an absent CHECK is recorded as `CHECK: not run`, never reconstructed
      # source: skills/pdca/references/act.md §Retrospective (mandatory, ACT)
      # test: tests/pdca/test_retrospective_lessons.py::ActRetrospectiveContractTest.test_all_act_routes_inherit_the_retrospective
      # test: tests/pdca/test_retrospective_lessons.py::ActRetrospectiveContractTest.test_no_check_prerequisite_for_terminal_routes

    @R2 @pinned
    Scenario: R2 The retrospective is read as a second verdict
      Given a retrospective report on a closed cycle
      When it is offered as a CHECK verdict, a criteria matrix or a routing decision
      Then it is rejected: the mode issues no verdict and no transition authority
      And it never overrides the originating outcome, acceptance, security, the no-4th rule or approvals
      And it creates no new counter, attempt or verification
      And it does not reopen accepted work or alter the frozen result
      # source: skills/pdca/references/check.md §Retrospective mode (ACT)
      # source: skills/pdca/references/act.md §Retrospective (mandatory, ACT)
      # test: tests/pdca/test_retrospective_lessons.py::ActRetrospectiveContractTest.test_retrospective_is_analysis_not_a_verdict

    @R3 @pinned
    Scenario: R3 The driver dispatches the retrospective
      Given an ACT closure that needs a retrospective
      When the driver composes the dispatch
      Then the dispatch is marked `mode: retrospective`
      And it carries only the full retrospective section of act.md inline with the actual inputs
      And CHECK does not open an installed reference path
      And it uses the same pdca-check role and effective medium tier
      And a contract that cannot be loaded whole is a blocker before dispatch
      # source: skills/pdca/SKILL.md §ACT
      # source: skills/pdca/SKILL.md §CHECK
      # source: skills/pdca/references/driver.md §Dispatch transport
      # source: skills/pdca/references/check.md §Retrospective mode (ACT)
      # test: tests/pdca/test_retrospective_lessons.py::BaseContractTest.test_check_inline_delivery_covers_retrospective
      # test: tests/pdca/test_retrospective_lessons.py::DriverContractTest.test_driver_routes_the_matching_contract_for_each_mode
      # test: tests/pdca/test_retrospective_lessons.py::RoleScopeTest.test_check_names_retrospective_mode_and_inline_contract

    @R4 @pinned
    Scenario: R4 The driver requests EXIT with only an accepted verdict
      Given an accepted CHECK but no separate retrospective report
      When the driver asks the executor to close without retrospective analysis
      Then the record stays open with an explicit closure blocker
      And the executor returns the retrospective handoff if it can be prepared
      And the driver reports no closure until the executor returns the persisted retrospective reference
      And the originating accepted or STOP outcome is preserved without a fake CHECK
      And no fallback analysis by the driver or the executor happens
      And only pdca-executor persists the raw report and then marks ACT completed
      # source: skills/pdca/references/act.md §Retrospective (mandatory, ACT)
      # source: skills/pdca/references/act.md §Closing order
      # test: tests/pdca/test_retrospective_lessons.py::ActRetrospectiveContractTest.test_single_writer_completion_contract

    @R5 @pinned
    Scenario: R5 The retrospective has nothing new to say
      Given a closed cycle whose retrospective analysed the available evidence
      When it records no new lesson
      Then `No new lessons` is valid with the evidence reviewed, analysis coverage and limits
      And 0-3 lessons is the editorial default, not a quota
      And an optional durable lesson beyond the status file stays separate and permission-bound
      And absent evidence is marked absent, never invented
      # source: skills/pdca/references/act.md §Lessons learned
      # source: skills/pdca/references/act.md §Closing order
      # test: tests/pdca/test_retrospective_lessons.py::BaseSkeletonTest.test_pending_marker_is_the_initial_value
      # test: tests/pdca/test_retrospective_lessons.py::ActRetrospectiveContractTest.test_optional_durable_memory_is_distinct

    @R6 @pinned
    Scenario: R6 ACT writes its record and the retrospective together
      Given an open ACT with a returned retrospective and an existing progress log
      When a reader observes each version as pdca-executor publishes closure
      Then the first completed version includes the final ACT record, retrospective reference and closure event
      And no earlier version shows completion while `Lessons learned` is pending
      And the preceding progress log remains an unchanged prefix
      And a phase that did not run keeps its pending, not reached or not applicable value and reason
      # source: skills/pdca/references/act.md §Status file
      # test: tests/pdca/test_retrospective_lessons.py::StatusSectionOwnershipTest.test_act_fills_record_and_lessons_together
      # test: tests/pdca/test_retrospective_lessons.py::StatusSectionOwnershipTest.test_unrun_phase_keeps_its_pending_value

  Rule: The status record must stay honest

    @S1 @uncovered
    Scenario: S1 The task and the returned plan are recorded
      Given a completed PLAN with a Markdown heading, blank lines and quoted criteria
      When the status file is written
      Then the task as the user supplied it is recorded verbatim
      And the persisted PLAN matches the planner's return including blank lines and quote markers
      And the revision references that file without importing its headings into status
      # source: skills/pdca/references/act.md §Original task
      # source: skills/pdca/references/act.md §PLAN record

    @S2 @pinned
    Scenario: S2 Fixed headings and the last section
      Given any status file
      When its structure is read
      Then the fixed headings are present
      And `Lessons learned` immediately follows `ACT record`
      And `Progress log` is the last section
      # source: skills/pdca/references/act.md §Status file
      # test: tests/pdca/test_retrospective_lessons.py::BaseSkeletonTest.test_progress_log_remains_last
      # test: tests/pdca/test_retrospective_lessons.py::BaseSkeletonTest.test_lessons_learned_immediately_follows_act_record

    @S3 @pinned
    Scenario: S3 Every phase transition is logged
      Given a phase transition
      When the transition is recorded
      Then the log row carries the counters
      And it carries an evidence pointer
      # source: skills/pdca/references/act.md §Progress log
      # test: tests/pdca/test_plan_act_dedup.py::PlanContractTest.test_do_start_is_logged_and_an_indeterminate_criterion_routes_to_act

    @S4 @pinned
    Scenario: S4 An absent CHECK is recorded as absent
      Given a cycle that ended without CHECK
      When ACT writes the status
      Then the CHECK record is absent
      And it is never filled in afterwards
      # source: skills/pdca/references/act.md §CHECK record
      # test: tests/pdca/test_retrospective_lessons.py::BaseSkeletonTest.test_no_check_is_preserved_as_absent

    @S5 @uncovered
    Scenario: S5 A finalized status file is kept
      Given a cycle that reached ACT
      When the cycle is over
      Then the finalized status file is preserved
      And it is not deleted by cleanup
      # source: skills/pdca/references/act.md §Status file
