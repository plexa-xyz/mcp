#!/usr/bin/env node
/**
 * Pre-publish smoke gate (W5/W6 regression guard for the 0.1.0 npx bug).
 *
 * 0.1.0 published fine but `npx -y @getplexa/mcp` failed with
 * `sh: plexa-mcp: command not found` on older npm/npx: the lone bin was named
 * `plexa-mcp` while the UNSCOPED package name is `mcp`, and older npx resolves
 * `npx @scope/name` to a bin named `name`. Fix = a bin matching the unscoped name.
 *
 * This gate reproduces the EXACT user invocation against the real packed tarball,
 * so a broken bin can never reach npm again:
 *   1. `npm pack`                → build the real tarball (runs prepare → build)
 *   2. `npm install <tarball>`   → into a throwaway project
 *   3. `npx -y @getplexa/mcp`    → resolve + run the bin exactly as a consumer
 *      does (npx uses the local install; this is the call that broke in 0.1.0)
 *   4. drive the MCP stdio handshake → assert both tools are advertised
 *
 * Wired into prepublishOnly, so `npm publish` aborts if this fails.
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = process.cwd();
const fail = (msg) => {
  console.error(`\n[smoke] FAIL: ${msg}\n`);
  process.exit(1);
};
const pkgName = () => JSON.parse(readFileSync(join(root, "package.json"), "utf8")).name;

const work = mkdtempSync(join(tmpdir(), "plexa-mcp-smoke-"));
let child;
const cleanup = () => {
  try { child?.kill("SIGKILL"); } catch {}
  try { rmSync(work, { recursive: true, force: true }); } catch {}
};
process.on("exit", cleanup);

// 1) pack the real tarball (prepare → build runs as part of pack lifecycle)
console.error("[smoke] npm pack …");
const packed = spawnSync("npm", ["pack", "--pack-destination", work], {
  cwd: root,
  encoding: "utf8",
});
if (packed.status !== 0) fail(`npm pack exited ${packed.status}\n${packed.stderr}`);
const tgz = readdirSync(work).find((f) => f.endsWith(".tgz"));
if (!tgz) fail("no .tgz produced by npm pack");
const tarball = join(work, tgz);
console.error(`[smoke] packed ${tgz}`);

// 2) install the tarball into a throwaway project (no build scripts run for a
//    tarball install — exactly what a consumer gets from the registry).
const proj = join(work, "proj");
mkdirSync(proj, { recursive: true });
spawnSync("npm", ["init", "-y"], { cwd: proj, encoding: "utf8" });
console.error("[smoke] npm install <tarball> …");
const inst = spawnSync("npm", ["install", "--no-save", tarball], { cwd: proj, encoding: "utf8" });
if (inst.status !== 0) fail(`npm install <tarball> exited ${inst.status}\n${inst.stderr}`);

// 3) run it EXACTLY as a consumer does: `npx -y @getplexa/mcp` from the project
//    that has the package installed locally — npx resolves the bin (this is the
//    call that emitted `sh: plexa-mcp: command not found` in 0.1.0).
console.error("[smoke] npx -y @getplexa/mcp (reproduces the user invocation) …");
child = spawn("npx", ["-y", pkgName()], {
  cwd: proj,
  env: { ...process.env, npm_config_cache: join(work, ".npx-cache") },
  stdio: ["pipe", "pipe", "inherit"],
});

let out = "";
let settled = false;
const timer = setTimeout(() => {
  if (!settled) fail("timed out waiting for tools/list response (bin likely did not start)");
}, 90_000);

child.on("error", (e) => fail(`failed to spawn npx: ${e.message}`));
child.on("exit", (code) => {
  if (!settled) fail(`bin exited early with code ${code} before responding (the 0.1.0 regression)`);
});

child.stdout.on("data", (buf) => {
  out += buf.toString();
  for (const line of out.split("\n")) {
    const t = line.trim();
    if (!t.startsWith("{")) continue;
    let msg;
    try { msg = JSON.parse(t); } catch { continue; }
    if (msg.id === 2 && msg.result?.tools) {
      settled = true;
      clearTimeout(timer);
      const names = msg.result.tools.map((x) => x.name).sort();
      const want = ["plexa_pretrade_check", "plexa_quote"];
      if (JSON.stringify(names) !== JSON.stringify(want)) {
        fail(`tools/list returned ${JSON.stringify(names)}, expected ${JSON.stringify(want)}`);
      }
      console.error(`[smoke] OK — bin started via npx; tools: ${names.join(", ")}`);
      cleanup();
      process.exit(0);
    }
  }
});

// 3) drive the MCP stdio handshake: initialize → initialized → tools/list
const send = (o) => child.stdin.write(JSON.stringify(o) + "\n");
send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "smoke", version: "0" } } });
send({ jsonrpc: "2.0", method: "notifications/initialized" });
send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
