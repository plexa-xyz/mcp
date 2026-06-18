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
(in this repo, schema `2025-12-11`). **Name = `com.getplexa/mcp`** — branded **DNS-auth**
namespace (reverse-DNS of getplexa.com), matching `mcpName` in `package.json`. Both set.

### DNS verification of getplexa.com (grounded against the registry auth docs — R09)
You generate an Ed25519 keypair LOCALLY (private key stays on your machine — R01), publish a
TXT record on the **apex** `getplexa.com` carrying the PUBLIC key, then log in with the private key.
```
# 1) generate the keypair (run in ~/plexa-mcp; key.pem is your PRIVATE key — keep it, do NOT commit)
openssl genpkey -algorithm Ed25519 -out key.pem

# 2) derive the PUBLIC key for the TXT record
PUBLIC_KEY="$(openssl pkey -in key.pem -pubout -outform DER | tail -c 32 | base64)"
echo "getplexa.com.  IN TXT  \"v=MCPv1; k=ed25519; p=${PUBLIC_KEY}\""
```
**Add this TXT record in Cloudflare DNS:**
| Field | Value |
|---|---|
| Type | `TXT` |
| Name / host | `getplexa.com` (the **apex** — in Cloudflare enter `@`) |
| Content | `v=MCPv1; k=ed25519; p=<PUBLIC_KEY from step 2>` |
| TTL | Auto |

The TXT value is PUBLIC (a public key) — safe in DNS. Only `key.pem` (private) is a secret; never commit it.

### Publish steps (run in `~/plexa-mcp`, after the TXT propagates — a few minutes)
```
1. Publish the npm package (it carries mcpName=com.getplexa/mcp → registry verifies it):
   npm publish --access public           # v0.1.2; prepublishOnly runs the smoke gate
2. brew install mcp-publisher            # or the curl/tar one-liner from the quickstart
3. Log in via DNS (uses the PRIVATE key from key.pem):
   PRIVATE_KEY="$(openssl pkey -in key.pem -noout -text | grep -A3 'priv:' | tail -n +2 | tr -d ' :\n')"
   mcp-publisher login dns --domain getplexa.com --private-key "${PRIVATE_KEY}"
4. mcp-publisher publish                 # reads ./server.json (name com.getplexa/mcp)
5. Verify:
   curl "https://registry.modelcontextprotocol.io/v0.1/servers?search=com.getplexa/mcp"
```
- **server.json `name` MUST equal package.json `mcpName`** (`com.getplexa/mcp`) — both set ✅.
- Alternative to DNS (you control the Pages site): **HTTP auth** — host `v=MCPv1; k=ed25519; p=…`
  at `https://getplexa.com/.well-known/mcp-registry-auth`, then `mcp-publisher login http --domain
  getplexa.com --private-key …`. Same keypair. Use whichever is easier; DNS chosen.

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
