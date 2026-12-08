#!/usr/bin/env bun
import { $ } from "bun"
import { exists } from "node:fs/promises"
import path from "node:path"
import pkg from "../../cli/package.json"
import { copyBuiltCliToResources, getCurrentCli, resolveChannel } from "./utils"
import { verifyBundles } from "./verify-bundles"

const dir = path.resolve(import.meta.dir, "..")

const cli = path.resolve(dir, "../cli")

const channel = resolveChannel()

const target = getCurrentCli()

const provided = Bun.env.OPENCODE_CLI_DIST

const release = path.join(cli, "dist")

const distribution = provided
  ? path.resolve(provided)
  : Bun.env.CI && (await exists(path.join(release, target.package.replace("@opencode/", ""))))
    ? release
    : path.join(dir, ".cache/cli")

process.chdir(dir)

await $`bun ./script/copy-icons.ts ${channel}`

await $`bun ./script/copy-metainfo.ts ${channel}`

if (!provided && distribution !== release) {
  const cliTarget = target.package.replace("@opencode/cli-", "")

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    OPENCODE_TARGET: cliTarget,
    OPENCODE_CHANNEL: channel === "prod" ? "latest" : channel,
  }

  if (channel === "prod" && !Bun.env.OPENCODE_VERSION) env.OPENCODE_VERSION = pkg.version

  await $`bun run script/build.ts --outdir=${distribution}`.cwd(cli).env(env)
}

await copyBuiltCliToResources(distribution)

await $`bunx electron-vite build`

await verifyBundles(path.join(dir, "out"))
