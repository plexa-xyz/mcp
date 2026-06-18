# Listing `@getplexa/mcp` in MCP registries — submission playbook

Prepared for Oleg (R11 — external accounts/clicks are yours; CC prepared the files).
Each registry's process is grounded against its current docs (June 2026); where a step
is account-gated or a form, the URL is given. **Strategy:** publish to the **official
registry first** — Glama / PulseMCP / mcp.so *crawl* the ecosystem and the official feed,
then you *claim* the entry. So one upstream publish seeds most directories.

Prereq (done): `@getplexa/mcp` is on npm; bin works via `npx -y @getplexa/mcp`.

---

## 1. Official MCP Registry (registry.modelcontextprotocol.io) — PRIMARY [M]

The metadata-only registry most AI clients + directories read. Manifest = `server.json`
(already in this repo, schema `2025-12-11`). Name = `io.github.plexa-xyz/mcp` (GitHub-auth
namespace — must match the `mcpName` in `package.json`, also already set).

Steps (run in `~/plexa-mcp`):
```
1. Republish the package first (it now carries mcpName → registry verifies it):
   npm publish --access public           # bumps to 0.1.2; prepublishOnly runs the smoke gate
2. Install the publisher CLI:
   brew install mcp-publisher            # or the curl/tar one-liner from the quickstart
3. Authenticate as the plexa-xyz GitHub org/owner:
   mcp-publisher login github            # device-code flow; must own the io.github.plexa-xyz namespace
4. Publish the metadata:
   mcp-publisher publish                 # reads ./server.json
5. Verify:
   curl "https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.plexa-xyz/mcp"
```
- **server.json `name` MUST equal package.json `mcpName`** (`io.github.plexa-xyz/mcp`) — both set.
- The `io.github.plexa-xyz/` prefix requires GitHub auth as that org. You own plexa-xyz (agent repo).
- **Branded-domain alternative (optional):** `com.getplexa/mcp` via **DNS auth** (you control
  getplexa.com DNS in Cloudflare). Nicer brand, but adds a DNS TXT verification step. To switch:
  change `mcpName` (package.json) + `name` (server.json) to `com.getplexa/mcp`, `mcp-publisher
  login dns --domain getplexa.com`, re-publish. Default kept as `io.github.plexa-xyz/mcp` (simpler).

## 2. Smithery (smithery.ai) [M for file shape; submit is account-gated]

`smithery.yaml` (in this repo) declares the stdio start command + a `configSchema` for the
env (AGENT_WALLET_KEY required + secret, PLEXA_BASE_URL, CHAIN). Steps:
```
- Sign in at smithery.ai with the plexa-xyz GitHub.
- "Add Server" → connect the github.com/plexa-xyz/mcp repo (create it / push this repo first).
  Smithery reads smithery.yaml from the repo root.
- Confirm the config prompt shows AGENT_WALLET_KEY as a required secret.
```
> NOTE: Smithery needs a **GitHub repo** for the package (it connects repos, not bare npm).
> If `plexa-xyz/mcp` doesn't exist yet, create it and `git push` this repo (see §5).

## 3. Glama (glama.ai/mcp) [M auto-index; claim is account-gated]

Glama auto-crawls GitHub/npm and runs quality checks (license, security, health). Steps:
```
- It likely already indexes @getplexa/mcp after the npm publish + a public GitHub repo.
- Go to glama.ai/mcp/servers → "Add MCP Server" → point at github.com/plexa-xyz/mcp, then CLAIM it.
- Optional: a glama.json in the repo root tunes display name/description/category/env/build.
  (Schema at glama.ai docs — confirm current fields before adding; NOT created here to avoid
  shipping an unverified manifest. Glama indexes fine without it.)
```

## 4. PulseMCP (pulsemcp.com) [E — directory crawl + submit]

PulseMCP crawls the ecosystem (18k+ servers, updated daily). Action:
```
- Check pulsemcp.com/servers for @getplexa/mcp after publish; if absent, use their submit
  link (footer "Submit" / "Add a server") pointing at the npm package + GitHub repo.
```

## 5. mcp.so [E — submit form]

```
- mcp.so → "Submit" form → npm package @getplexa/mcp + github.com/plexa-xyz/mcp + description.
```

---

## Prereq for §2-§5: create the GitHub repo `plexa-xyz/mcp`
Directories connect/claim via a **public GitHub repo**. Create an empty `plexa-xyz/mcp`, then:
```
cd ~/plexa-mcp
git remote add origin https://github.com/plexa-xyz/mcp.git
git push -u origin main
```
(`server.json` `repository.url` + package.json already point at `plexa-xyz/mcp`.)

---

## One-paragraph description (reuse verbatim in any submit form)

> **Plexa MCP** adds two economic-safety tools to any MCP client, paid per call in USDC via
> x402 (no accounts): **plexa_quote** — the realizable executable fill price for a swap under a
> given size (not a mid/spot feed), with price impact, depth, route and slippage; and
> **plexa_pretrade_check** — an economic-safety verdict (ok / caution / avoid) screening a token
> for rug / honeypot / thin-liquidity risk. Client-only; your wallet signs locally and Plexa
> never sees your key. Base, Polygon, Arbitrum. Install: `npx -y @getplexa/mcp`. https://getplexa.com
