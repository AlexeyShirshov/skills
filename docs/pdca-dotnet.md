# `pdca-dotnet`: the .NET/C# overlay

For developers running PDCA on C#, F#, or VB, this overlay explains how to substantiate .NET results.
It inherits [the programming overlay](pdca-coder.md) and applies only to the .NET part of the work.
Project, host, and user requirements determine the mandatory tooling and methods.

## Build, test, and symbol evidence

Show that the tested artifacts match the candidate's compiled inputs, dependencies, and effective
settings, including relevant uncommitted changes. A commit ID alone is insufficient. If the project
requires line-ending normalization, the reported measurement must match the normalized inputs.
Keep the evidence, not a copy of the project. Report the configured runner, intended and actual
selection, and results. Zero selected tests do not constitute a pass. An analyzer result counts only
if the analyzer ran.

Where acceptance depends on a C# binding or rename impact, use a permitted method that can
establish it. Roslyn is one option. Text matches are candidates, not proof of binding or
completeness. If the required fact cannot be established, that criterion stays unverified.

## Integration and quantitative results

Honor the authorized integration scope, boundary, and provider configuration. Report missing
prerequisites and skips, and apply any skip budget to the complete applicable scope. A skipped
provider cannot establish behavior on that provider. Observe test-host resource limits in DO and
CHECK; an out-of-memory signal or timeout does not by itself establish the cause.

Compare coverage on the same measurement basis, binding each report to its own source, scope,
and denominator. A filtered branch report cannot replace a required complete gate. A controlled
mutant can show that a particular assertion detects a change, but it is not a full mutation score.
Reuse valid raw reports and summaries when their inputs remain equivalent.

Required API and generated documentation describe the actual signatures and behavior under
project policy. CHECK judges all applicable evidence independently. See the
[.NET overlay contract](../skills/pdca-dotnet/SKILL.md) and the [base cycle](pdca.md).
