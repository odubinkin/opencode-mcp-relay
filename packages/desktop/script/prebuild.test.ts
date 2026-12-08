import { expect, test } from "bun:test"
import { cp, mkdir, mkdtemp, realpath, rm, symlink } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

test.each([
  { channel: "dev", target: "darwin-arm64", build: "darwin-arm64", cli: "dev" },
  { channel: "beta", target: "darwin-x64", build: "darwin-x64-baseline", cli: "beta" },
  { channel: "prod", target: "windows-arm64", build: "windows-arm64", cli: "latest" },
  { channel: "latest", target: "windows-x64", build: "windows-x64-baseline", cli: "latest" },
  { channel: "", target: "linux-arm64", build: "linux-arm64", cli: "dev" },
  { channel: "local", target: "linux-x64", build: "linux-x64-baseline", cli: "dev" },
  { channel: "other", target: "linux-arm64", build: "linux-arm64", cli: "dev" },
  {
    channel: "prod",
    target: "darwin-arm64",
    build: "darwin-arm64",
    cli: "latest",
    version: "1.2.3-custom",
  },
])("builds the checkout CLI for $channel / $target", async (entry) => {
  const directory = await realpath(await mkdtemp(path.join(tmpdir(), "opencode-desktop-prebuild-")))

  try {
    const desktop = path.join(directory, "packages/desktop")
    await mkdir(path.join(desktop, "resources"), { recursive: true })
    await Promise.all([
      ...["build.ts", "utils.ts", "copy-icons.ts", "copy-metainfo.ts", "verify-bundles.ts"].map((file) =>
        Bun.write(path.join(desktop, "script", file), Bun.file(path.join(import.meta.dirname, file))),
      ),
      Bun.write(path.join(directory, "packages/cli/package.json"), JSON.stringify({ version: "9.8.7-fixture" })),
      Bun.write(
        path.join(directory, "packages/cli/script/build.ts"),
        Bun.file(path.join(import.meta.dirname, "fixtures/cli-build-failure.ts")),
      ),
      cp(path.join(import.meta.dirname, "../icons"), path.join(desktop, "icons"), { recursive: true }),
      symlink(
        path.resolve(import.meta.dirname, "../node_modules"),
        path.join(desktop, "node_modules"),
        process.platform === "win32" ? "junction" : "dir",
      ),
    ])

    const child = Bun.spawn([process.execPath, "script/build.ts"], {
      cwd: desktop,
      env: {
        ...process.env,
        OPENCODE_CHANNEL: entry.channel,
        OPENCODE_TARGET: entry.target,
        OPENCODE_CLI_DIST: "",
        OPENCODE_VERSION: entry.version ?? "",
      },
      stdout: "pipe",
      stderr: "pipe",
    })

    const output = await new Response(child.stdout).text()
    const error = await new Response(child.stderr).text()
    expect(await child.exited, error).not.toBe(0)
    const request = output.split("\n").find((line) => line.startsWith("cli-build-request:"))
    expect(request, error).toBeDefined()

    if (!request) throw new Error(error)
    expect(JSON.parse(request.slice("cli-build-request:".length))).toEqual({
      args: [`--outdir=${path.join(desktop, ".cache/cli")}`],
      target: entry.build,
      channel: entry.cli,
      version: entry.version ?? (entry.cli === "latest" ? "9.8.7-fixture" : ""),
    })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
