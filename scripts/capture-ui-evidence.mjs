import { chromium } from "@playwright/test";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";

const cases = [
  ["booking", "g100", 768], ["outsideVanta", "g10", 390],
  ["expense", "g10", 390], ["users", "g10", 390],
  ["financeFilters", "g100", 1366], ["paymentAccounts", "g10", 390],
  ["bills", "g100", 390], ["budget", "g10", 390],
  ["policy", "g100", 390], ["userProfile", "g100", 1366],
];
const directory = "docs/screenshots/ui-audit";
for (const subdirectory of ["before", "after", "shell"]) mkdirSync(`${directory}/${subdirectory}`, { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.route("**/*", (route) => new URL(route.request().url()).origin === "http://127.0.0.1:4175" ? route.continue() : route.abort());
  for (const [fixture, theme, width] of cases) {
    const filename = `${fixture}-${theme}-${width}.png`;
    const baseline = `.ui-audit/screenshots/before/${filename}`;
    if (existsSync(baseline)) copyFileSync(baseline, `${directory}/before/${filename}`);
    await page.setViewportSize({ width, height: width === 768 ? 1024 : width < 768 ? 844 : 768 });
    for (const shell of [false, true]) {
      await page.goto(`http://127.0.0.1:4175/?fixture=${fixture}&theme=${theme}${shell ? "&shell=1" : ""}`);
      await page.locator("#root > *").first().waitFor();
      for (const toggle of await page.locator('.filter-panel .cds--accordion__heading[aria-expanded="false"]').all()) await toggle.click();
      await page.evaluate(async () => {
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        await Promise.all(document.getAnimations().filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity).map((animation) => animation.finished.catch(() => undefined)));
        window.scrollTo(0, 0);
      });
      await page.screenshot({ path: `${directory}/${shell ? "shell" : "after"}/${filename}`, fullPage: true });
    }
  }
} finally { await browser.close(); }
writeFileSync(`${directory}/README.md`, `# Responsive UI screenshot evidence

All images contain synthetic component data. They are not authenticated hosted-page screenshots.

The before images were captured during the initial isolated-component audit, before the current shared responsive repairs. The after images use the same isolated component, theme and width. Shell images show the final real AppShell around those components. A shell image should not be treated as a pixel-for-pixel comparison with an isolated baseline.

| Component | Theme | Width | Before | After | With shell |
|---|---|---|---|---|---|
${cases.map(([fixture, theme, width]) => {
  const name = `${fixture}-${theme}-${width}.png`;
  return `| ${fixture} | ${theme} | ${width} | ${existsSync(`${directory}/before/${name}`) ? `[Before](before/${name})` : "Unavailable"} | [After](after/${name}) | [Shell](shell/${name}) |`;
}).join("\n")}

The complete generated screenshot collection is ignored under .ui-audit/screenshots. Representative screenshots receive manual visual review; all 63 component states receive automated layout, label and overflow checks. The verification matrix explicitly lists protected pages requiring actual owner-session verification.

Recreate final evidence with the fixture server running: node scripts/capture-ui-evidence.mjs.
`);
console.log(`Captured ${cases.length * 2} final synthetic images and copied available initial baselines.`);
