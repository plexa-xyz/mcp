import { describe, it, expect } from "vitest";
import { CHAINS, chainKeyFrom, resolveChain } from "../../src/chains.js";

describe("chain registry", () => {
  it("maps aliases to the correct CAIP-2", () => {
    expect(CHAINS.base.caip2).toBe("eip155:8453");
    expect(CHAINS.polygon.caip2).toBe("eip155:137");
    expect(CHAINS.arbitrum.caip2).toBe("eip155:42161");
  });

  it("chainKeyFrom accepts aliases (case-insensitive) and CAIP-2", () => {
    expect(chainKeyFrom("base")).toBe("base");
    expect(chainKeyFrom("Polygon")).toBe("polygon");
    expect(chainKeyFrom(" ARBITRUM ")).toBe("arbitrum");
    expect(chainKeyFrom("eip155:8453")).toBe("base");
    expect(chainKeyFrom("eip155:137")).toBe("polygon");
    expect(chainKeyFrom("eip155:42161")).toBe("arbitrum");
  });

  it("chainKeyFrom returns null for unknown / empty", () => {
    expect(chainKeyFrom("solana")).toBeNull();
    expect(chainKeyFrom("eip155:1")).toBeNull();
    expect(chainKeyFrom(undefined)).toBeNull();
    expect(chainKeyFrom("")).toBeNull();
  });

  it("resolveChain defaults to base and throws on unknown (no blind run)", () => {
    expect(resolveChain(undefined).key).toBe("base");
    expect(resolveChain("").key).toBe("base");
    expect(resolveChain("polygon").key).toBe("polygon");
    expect(() => resolveChain("ethereum")).toThrow(/not supported/);
  });
});
