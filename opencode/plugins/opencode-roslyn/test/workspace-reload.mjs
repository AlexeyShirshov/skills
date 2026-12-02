// Exercise workspace reload and symbol search in the real daemon.
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const dll = fileURLToPath(new URL("../roslynq/bin/Debug/net10.0/roslynq.dll", import.meta.url))
const cli = process.argv[2] ? [process.argv[2]] : ["dotnet", dll]
const dir = mkdtempSync(join(tmpdir(), "rq-test-"))
const solution = join(dir, "Fixture.slnx")
const options = {
  cwd: dir, encoding: "utf8", timeout: 90_000,
  env: { ...process.env, TMPDIR: dir, TMP: dir, TEMP: dir },
}
const query = (...args) => execFileSync(cli[0], [...cli.slice(1), solution, ...args], options)
const write = (name, data) => writeFileSync(join(dir, name), data)
let started = false
try {
  write("Fixture.slnx", '<Solution><Project Path="Fixture.csproj" /></Solution>')
  write("Fixture.csproj", `<Project Sdk="Microsoft.NET.Sdk">
    <PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup>
    <ItemGroup><Compile Remove="excluded/**/*.cs" /></ItemGroup>
  </Project>`)
  mkdirSync(join(dir, "excluded"))
  write("Included.cs", `namespace Fixture;
public class IncludedBuilder {
    public void Build() {}
    public void Build(int count) {}
    public int BuildCount { get; set; }
    public string Text => "Builder";
}`)
  write("excluded/Hidden.cs", "public class HiddenBuilder {}")
  write("NuGet.Config", "<configuration><packageSources><clear /></packageSources></configuration>")
  execFileSync("dotnet", ["restore", "Fixture.csproj"], options)

  const types = () => query("types")
  const first = types()
  started = true
  assert.match(first, /\bIncluded\b/)
  assert.doesNotMatch(first, /\bHidden\b/)
  const logs = join(dir, "opencode")
  const log = join(logs, readdirSync(logs).find(name => name.endsWith(".log")))
  const reloads = () => readFileSync(log, "utf8").split("solution changed on disk, reloading").length - 1
  assert.equal(types(), first)
  assert.equal(reloads(), 0, "an unchanged excluded source must not reload the workspace")

  const matches = query("workspace-symbols", " buILD ")
  assert.match(matches, /Fixture\.IncludedBuilder  \[class\]  Included\.cs:2:14/)
  assert.match(matches, /IncludedBuilder\.Build\(\)  \[method\]  Included\.cs:3:17/)
  assert.match(matches, /IncludedBuilder\.Build\(int\)  \[method\]  Included\.cs:4:17/)
  assert.match(matches, /IncludedBuilder\.BuildCount  \[property\]  Included\.cs:5:16/)
  assert.equal(matches.trim().split("\n").length, 4, "only source declarations should match")
  assert.match(query("symbols", "Fixture.IncludedBuilder.BuildCount"), /kind: +property/)
  assert.match(query("workspace-symbols", "NoSuchDeclaration"), /no workspace symbols matching/)
  assert.throws(() => query("workspace-symbols", " "), error =>
    error.status === 1 && error.stdout.includes("non-empty pattern"))

  write("Included.cs", "namespace Fixture; public class IncludedBuilder { public void Rebuild() {} }")
  const updated = query("workspace-symbols", "build")
  assert.match(updated, /IncludedBuilder\.Rebuild\(\)  \[method\]/)
  assert.doesNotMatch(updated, /IncludedBuilder\.Build\(/)
  assert.equal(reloads(), 0, "editing a source file should update symbols without reloading the workspace")

  const fields = Array.from({ length: 201 }, (_, index) => `    public int ManyMatches${index};`)
  write("Added.cs", `public class Added {\n${fields.join("\n")}\n}`)
  assert.match(types(), /\bAdded\b/, "new compile inputs must be visible on the next query")
  assert.doesNotMatch(types(), /\bHidden\b/)
  const capped = query("workspace-symbols", "ManyMatches").trim().split("\n")
  assert.equal(capped.length, 201, "return at most 200 declarations plus the truncation notice")
  assert.equal(capped.at(-1), "... (truncated at 200)")
  assert.equal(reloads(), 1, "the added input should cause exactly one reload")
  console.log("ok: workspace symbol search, source edits, excluded source, and workspace reload")
} finally {
  try {
    if (started) query("stop")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
