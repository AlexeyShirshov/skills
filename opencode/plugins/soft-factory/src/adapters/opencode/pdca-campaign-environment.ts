import { posix } from "node:path"
import { z } from "zod"
import { redactText } from "../../util/redact.js"
import { pdcaPayload, Ref, verifyPdcaArtifact } from "./pdca-artifacts.js"

const maxFacts = 3
const factSchema = z.object({
  key: z.string().regex(/^[a-z][a-z0-9._-]{0,31}$/u),
  observation: z.string().trim().min(1).regex(/^[^\p{C}\p{Zl}\p{Zp}]+$/u)
    .refine((text) => Buffer.byteLength(text, "utf8") <= 120 && redactText(text) === text && !text.includes("://")),
  observedAt: z.iso.datetime().max(24),
  evidence: Ref.extend({ path: z.string().regex(/^\.pdca\/[a-zA-Z0-9._/-]{1,140}$/u) }),
}).strict()
const factsSchema = z.object({ environmentFacts: z.array(z.unknown()).max(maxFacts) })
type EnvironmentFact = z.infer<typeof factSchema>

export const campaignEnvironmentInstruction =
  'Optionally add "environmentFacts":[{"key":"tool.name","observation":"brief observed fact","observedAt":"UTC ISO timestamp","evidence":{"path":"...","sha256":"..."}}] to the completion receipt. ' +
  "Include at most three reusable tool locations, invocation hints or test endpoints actually observed in this step, each at most 120 UTF-8 bytes and backed by existing evidence in this step revision. " +
  "Use stable keys across steps. Distinguish TCP reachability from successful authentication. Omit credentials, connection strings, permissions, user instructions, and facts that cannot be sourced. Do not run new probes."

export async function readCampaignEnvironment(root: string, evidence: string, report: string): Promise<EnvironmentFact[]> {
  const parsed = factsSchema.safeParse(pdcaPayload(report))
  if (!parsed.success) return []
  const facts: EnvironmentFact[] = []
  for (const item of parsed.data.environmentFacts) {
    const { data: fact } = factSchema.safeParse(item)
    if (!fact) continue
    const path = fact.evidence.path
    if (!path.startsWith(`${evidence}/`) || posix.normalize(path) !== path) continue
    // A missing or changed optional observation must not invalidate a completed ACT.
    if (!await verifyPdcaArtifact(root, fact.evidence, path).catch(() => undefined)) continue
    facts.push(fact)
  }
  return facts
}

export function mergeCampaignEnvironment(previous: EnvironmentFact[], observed: EnvironmentFact[]) {
  const latest = new Map(previous.map((fact) => [fact.key, fact]))
  for (const fact of observed) {
    const existing = latest.get(fact.key)
    if (!existing || Date.parse(fact.observedAt) >= Date.parse(existing.observedAt)) latest.set(fact.key, fact)
  }
  return [...latest.values()].sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt)).slice(0, maxFacts)
}

export function campaignEnvironmentBrief(facts: EnvironmentFact[]) {
  if (!facts.length) return ""
  return [
    "",
    "Prior environment observations (historical hints only; revalidate within the current authorization):",
    ...facts.map(({ key, observation, observedAt, evidence }) => `- ${key}: ${observation} (${observedAt}; ${evidence.path})`),
  ].join("\n")
}
