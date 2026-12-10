/// <reference types="node" />
// Layout guard (Dec 10 2026). On the iPhone the tab bar, dock and bottom fade can be left in the middle of the
// screen after the keyboard closes (iOS 26, WebKit 297779: the keyboard-open height is kept, so anything placed with
// `bottom` moves up). Since v0.1.312 the bars are placed from the top with 100lvh, which the keyboard never changes. The preview can't show the iPhone keyboard, so these tests
// lock everything the bars depend on. If one fails, the change touches the bars: test it on the phone first, then
// update the snapshot on purpose (npx vitest -u).
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
/** CSS rules whose selector touches the page box or the fixed bottom bars */
const LAYOUT = /(^|[\s,])(html|body|\.app\b|\.page\b|\.tabbar|\.tab\b|\.bottom-fade|\.dock|\.bg-fx|:root\[data-compact\])/;

describe("layout guard (iPhone bars)", () => {
  it("the bars' CSS is unchanged", async () => {
    const css = read("./theme/app.css").replace(/\/\*[\s\S]*?\*\//g, "");
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .map(([, sel, body]) => [sel.trim().replace(/\s+/g, " "), body.trim().replace(/\s+/g, " ")] as const)
      .filter(([sel]) => LAYOUT.test(sel))
      .map(([sel, body]) => `${sel} { ${body} }`);
    expect(rules.length).toBeGreaterThan(10);
    await expect(rules.join("\n") + "\n").toMatchFileSnapshot("./__snapshots__/layout-css.txt");
  });

  it("the bars are placed from the top with the screen height, never with bottom (iOS 26 keyboard bug)", () => {
    const css = read("./theme/app.css").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const sel of [".tabbar", ".dock", ".bottom-fade"]) {
      const body = css.match(new RegExp(`(^|\\n)\\${sel} \\{([^}]*)\\}`))?.[2] ?? "";
      expect(body, sel).toMatch(/position: fixed/);
      expect(body, sel).toMatch(/top: [^;]*100lvh/);
      expect(body, sel).not.toMatch(/(^|[\s;])bottom:/);
    }
  });

  it("the app shell and scroll handling are unchanged", async () => {
    const app = read("./App.tsx").split("\n").filter((l) => /className="(app|tabbar|dock|bottom-fade|bg-fx|page)\b|scroll|dataset\.compact/.test(l)).map((l) => l.trim());
    const router = read("./router.ts").split("\n").filter((l) => /scroll/i.test(l)).map((l) => l.trim());
    await expect([...app, "--- router", ...router, "--- scrollLock", read("./scrollLock.ts")].join("\n")).toMatchFileSnapshot("./__snapshots__/layout-shell.txt");
  });

  it("no keyboard watchers or scroll containers (both made it worse on Dec 3)", () => {
    expect(existsSync(new URL("./keyboard.ts", import.meta.url))).toBe(false);
    expect(existsSync(new URL("./scroller.ts", import.meta.url))).toBe(false);
    for (const f of ["./App.tsx", "./theme/app.css", "./router.ts"]) expect(read(f)).not.toMatch(/visualViewport|focusout/);
  });

  it("number fields always save when the keyboard closes (v0.1.310 broke this)", () => {
    const blur = read("./components/Controls.tsx").match(/onBlur=\{\(\) => \{([^\n]*)\}\}/)?.[1] ?? "";
    expect(blur).toContain("onChange(");
    expect(blur).not.toMatch(/return\s*;/);
  });
});
