import { isAbsolute, relative, sep } from "node:path"
import type { OpenCodePluginContext } from "./conversation.js"

export async function projectPdcaInstructions(ctx: OpenCodePluginContext, sessionID: string) {
  const { directory, project } = ctx.location
  const projectRelative = relative(project.directory, directory)
  const root = projectRelative === ".." || projectRelative.startsWith(`..${sep}`) || isAbsolute(projectRelative)
    ? directory : project.directory
  const active = relative(root, directory).split(sep)
  const { data: skills } = await ctx.skill.list()
  const overlays: string[] = []
  for (const skill of skills.filter(({ id }) => /^[a-z0-9][a-z0-9-]*-pdca$/u.test(id)).sort((a, b) => a.id.localeCompare(b.id))) {
    if (!isAbsolute(skill.path)) continue
    const parts = relative(root, skill.path).split(sep)
    const source = parts.indexOf(".opencode")
    if (source < 0 || parts[source + 1] !== "skills" || parts[0] === ".." || isAbsolute(parts[0]!)) continue
    if (!parts.slice(0, source).every((part, index) => active[index] === part)) continue
    await ctx.permission.assert({ sessionID, action: "skill", resources: [skill.id] })
    overlays.push(`## Project PDCA overlay: ${skill.id}\n\n${skill.content.trim()}`)
  }
  return overlays.join("\n\n")
}

export function projectOverlayBrief(overlay: string | undefined, role: "pdca-planner" | "pdca-executor") {
  if (!overlay) return ""
  const instructions = role === "pdca-planner"
    ? "Apply the project constraints relevant to PLAN. The base PLAN contract owns classification and acceptance criteria. Report the selected base overlay in the transport field; the project overlay supplements it."
    : "Apply only the instructions relevant to this assignment. For every candidate CHECK handoff you create or refresh, copy the applicable project CHECK sections verbatim into the cycle brief before packaging it. Preserve those sections when reusing an existing brief; the project overlay is supplied inline here, not through the packager's --section option. Do not give CHECK a skill path to load."
  return `${instructions}\n\n${overlay}`
}
