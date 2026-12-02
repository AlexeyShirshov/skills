import { execFile } from "node:child_process"
import { promisify } from "node:util"

const execFileAsync = promisify(execFile)

// The plugin SDK does not expose the full session history or forms.
export async function localApi<T>(directory: string, method: "GET" | "POST", path: string, data?: object): Promise<T> {
  const server = process.env.SOFT_FACTORY_OPENCODE_SERVER
  const { stdout } = await execFileAsync("opencode", [
    ...(server ? ["--server", server] : []),
    "api", method, path, ...(data === undefined ? [] : ["--data", JSON.stringify(data)]),
  ], { cwd: directory, timeout: 30_000, maxBuffer: 32 * 1024 * 1024 })
  return JSON.parse(stdout) as T
}
