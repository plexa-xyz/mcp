import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

/**
 * Regression guard for the 0.1.0 npx bug: `npx @scope/name` resolves to a bin
 * named `name` on older npm/npx. If the bin set ever loses the unscoped-name
 * entry, `npx -y @getplexa/mcp` breaks again ("command not found"). Cheap to
 * check structurally; the full pack→install→npx exec lives in scripts/smoke.mjs.
 */
describe("package.json bin (npx resolution invariant)", () => {
  const unscoped = pkg.name.split("/").pop(); // "@getplexa/mcp" -> "mcp"

  it("declares a bin matching the UNSCOPED package name (what npx runs)", () => {
    expect(pkg.bin).toBeTypeOf("object");
    expect(Object.keys(pkg.bin)).toContain(unscoped);
  });

  it("keeps the friendly `plexa-mcp` alias too", () => {
    expect(pkg.bin["plexa-mcp"]).toBeDefined();
  });

  it("every bin points at the built entrypoint", () => {
    for (const target of Object.values(pkg.bin)) {
      expect(target).toBe("dist/index.js");
    }
  });

  it("ships dist and is an ESM package", () => {
    expect(pkg.files).toContain("dist");
    expect(pkg.type).toBe("module");
  });
});
