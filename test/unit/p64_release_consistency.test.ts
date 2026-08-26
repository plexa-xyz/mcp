/**
 * P64 — СОГЛАСОВАННОСТЬ РЕЛИЗА ПО ДВУМ КАНАЛАМ.
 *
 * 🔴 ЧТО ЭТО ЛОВИТ [M, P64]. Пакет уезжает в ДВА реестра, и номер версии в них
 * задаётся РАЗНЫМИ файлами: npm читает `package.json`, MCP-реестр читает
 * `server.json` — причём там номер стоит ДВАЖДЫ, в корне и в
 * `packages[].version`. Публикация только в npm оставляет клиентов MCP-реестра
 * на прежней версии НАВСЕГДА: они ставят ровно тот номер, что зашит в записи
 * реестра. Разъезд этих трёх чисел не проявляется ничем — до момента, когда
 * половина клиентов молча сидит на старом пакете.
 *
 * Плюс два порога чужих систем, оба проверены числом, а не памятью:
 *   • описание сервера в MCP-реестре ≤ 100 символов (иначе 422 при publish);
 *   • номер версии в npm НЕПЕРЕЗАПИСЫВАЕМ — значит проверки обязаны стоять
 *     ДО публикации, и здесь им самое место.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const srv = JSON.parse(readFileSync(join(root, "server.json"), "utf8"));

/** предел, за которым MCP-реестр отвечает 422 (урок публикации 0.1.2) */
const REGISTRY_DESCRIPTION_LIMIT = 100;

describe("P64 · версия одна на три места", () => {
  it("package.json (npm) и server.json (MCP-реестр) согласованы", () => {
    expect(srv.version).toBe(pkg.version);
  });

  it("🔴 packages[].version — тот же номер: именно его ставят клиенты реестра", () => {
    const npmPkg = (srv.packages ?? []).find(
      (p: { registryType?: string }) => p.registryType === "npm",
    );
    expect(npmPkg, "в server.json нет npm-пакета").toBeDefined();
    expect(npmPkg.identifier).toBe(pkg.name);
    expect(npmPkg.version).toBe(pkg.version);
  });

  it("номер выглядит как semver без пре-релизных хвостов", () => {
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

describe("P64 · пороги чужих систем", () => {
  it(`описание сервера ≤ ${REGISTRY_DESCRIPTION_LIMIT} символов (иначе 422 у реестра)`, () => {
    expect(typeof srv.description).toBe("string");
    expect(srv.description.length).toBeLessThanOrEqual(REGISTRY_DESCRIPTION_LIMIT);
  });

  it("описание сервера непустое и говорит, что это за инструменты", () => {
    expect(srv.description.length).toBeGreaterThan(30);
    expect(srv.description.toLowerCase()).toContain("x402");
  });

  it("repository.url в нормализованной форме — иначе npm правит его при каждой публикации", () => {
    /**
     * P64-e1 [M]: при публикации 0.1.8 npm предупредил, что нормализует
     * `https://…` в `git+https://…`. Правка эта — только в МЕТАДАННЫХ реестра:
     * в самом тарболле осталась наша форма, что и проверено сравнением
     * package.json внутри скачанного пакета. То есть предупреждение косметическое,
     * но повторялось бы при каждой публикации; здесь оно закрывается насовсем.
     */
    expect(pkg.repository?.url).toMatch(/^git\+https:\/\//);
  });

  it("имя в реестре и имя в npm — разные пространства, но связаны явно", () => {
    expect(srv.name).toBe("com.getplexa/mcp");
    expect(pkg.name).toBe("@getplexa/mcp");
  });
});
