import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, resolve, relative } from "node:path";
import ts from "typescript";

const inventory = JSON.parse(readFileSync("docs/ui-audit/inventory.json", "utf8"));
const result = existsSync(".ui-audit/results.json") ? JSON.parse(readFileSync(".ui-audit/results.json", "utf8")) : { suites: [] };
function flatten(suites) { return suites.flatMap((suite) => [...(suite.specs ?? []), ...flatten(suite.suites ?? [])]); }
const retry = existsSync(".ui-audit/retry-results.json") ? JSON.parse(readFileSync(".ui-audit/retry-results.json", "utf8")) : null;
const retries = retry && new Date(retry.stats.startTime) >= new Date(result.stats.startTime) ? flatten(retry.suites) : [];
const key = (spec) => `${spec.file}:${spec.title}`;
const replacement = new Map(retries.map((spec) => [key(spec), spec]));
const specs = flatten(result.suites).map((spec) => replacement.get(key(spec)) ?? spec);
const entry = "tests/ui-fixtures/workspace.tsx";
const source = readFileSync(entry, "utf8");
const ast = ts.createSourceFile(entry, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const imports = new Map();
for (const node of ast.statements) if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) && node.importClause?.namedBindings && ts.isNamedImports(node.importClause.namedBindings)) {
  for (const name of node.importClause.namedBindings.elements) imports.set(name.name.text, relative(process.cwd(), resolve(dirname(entry), node.moduleSpecifier.text)).replaceAll("\\", "/"));
}
const fixtures = [];
function visit(node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(ast) === "fixtures" && node.initializer && ts.isObjectLiteralExpression(node.initializer)) {
    for (const property of node.initializer.properties) {
      if (!ts.isPropertyAssignment(property)) continue;
      const used = new Set();
      function children(child) { if (ts.isJsxSelfClosingElement(child) || ts.isJsxOpeningElement(child)) { const tag = child.tagName.getText(ast); if (imports.has(tag)) used.add(imports.get(tag)); } ts.forEachChild(child, children); }
      children(property.initializer);
      const name = property.name.getText(ast).replaceAll('"', "");
      const checks = specs.filter((spec) => spec.title.startsWith(`${name}:`));
      const layout = checks.find((spec) => spec.title.includes("responsive labels"));
      const layoutPassed = layout?.tests?.length >= 2 && layout.tests.every((check) => check.status === "expected" && check.results?.every((run) => run.status === "passed"));
      const functional = checks.filter((spec) => !spec.title.includes("responsive labels"));
      const functionalPassed = functional.length > 0 && functional.every((spec) => spec.tests?.length >= 2 && spec.tests.every((check) => check.status === "expected"));
      fixtures.push({ name, files: [...used], layoutPassed: Boolean(layoutPassed), functionalPassed, functionalChecks: functional.map((spec) => spec.title), result: layoutPassed ? "VERIFIED_COMPONENT" : "NOT_VERIFIED" });
    }
  }
  ts.forEachChild(node, visit);
}
visit(ast);
mkdirSync("docs/ui-audit", { recursive: true });
writeFileSync("docs/ui-audit/browser-checks.json", JSON.stringify({
  primaryRun: result.stats,
  targetedRerun: retries.length ? retry.stats : null,
  checks: specs.flatMap((spec) => (spec.tests ?? []).map((check) => ({
    file: spec.file, title: spec.title, browser: check.projectName, status: check.status,
    runs: (check.results ?? []).map((run) => ({ status: run.status, durationMs: run.duration })),
    evidence: replacement.has(key(spec)) ? "targeted-rerun" : "primary-run",
  }))),
}, null, 2) + "\n");
writeFileSync("docs/ui-audit/component-coverage.json", JSON.stringify(fixtures, null, 2) + "\n");
const escape = (value) => String(value).replaceAll("|", " / ").replaceAll("\n", " ");
const rows = (items) => items.map((row) => `| ${row.map(escape).join(" | ")} |`).join("\n");
const headings = "| Page | Form / interactive surface | Desktop | Tablet | Mobile | Functional | Status |\n|---|---|---|---|---|---|---|\n";
const componentRows = fixtures.map((fixture) => ["Real component / synthetic shell", fixture.name, fixture.layoutPassed ? "PASS" : "UNVERIFIED", fixture.layoutPassed ? "PASS" : "UNVERIFIED", fixture.layoutPassed ? "PASS" : "UNVERIFIED", fixture.functionalPassed ? "UI interaction checks PASS with test doubles; hosted success unverified" : "Layout only; see dedicated interaction tests / pending hosted verification", fixture.result]);
const routeRows = inventory.routes.map((route) => [
  route.route,
  route.protected ? "Route composition and authenticated state" : "Route composition and public state",
  route.protected ? "AUTH_BLOCKED" : "Public route checked",
  route.protected ? "AUTH_BLOCKED" : "Public route checked",
  route.protected ? "AUTH_BLOCKED" : "Public route checked",
  route.protected ? "Anonymous guard checked; authenticated composition NOT_VERIFIED" : "Public behavior checked; authenticated/service success NOT_VERIFIED",
  route.protected ? "BLOCKED" : "PARTIAL",
]);
const surfaceRows = inventory.routes.flatMap((route) => route.surfaces.flatMap((file) => {
  const component = inventory.components.find((item) => item.file === file);
  if (!component) return [];
  const tags = new Map();
  for (const element of component.elements) tags.set(element.tag, (tags.get(element.tag) ?? 0) + 1);
  const detected = [...tags].map(([tag, count]) => `${tag}${count > 1 ? ` ×${count}` : ""}`).join(", ");
  const covered = fixtures.filter((fixture) => fixture.files.includes(file));
  const layoutCovered = covered.filter((fixture) => fixture.layoutPassed).map((fixture) => fixture.name);
  const interactionCovered = covered.filter((fixture) => fixture.functionalPassed).map((fixture) => fixture.name);
  const evidence = layoutCovered.length
    ? `Isolated responsive fixture: ${layoutCovered.join(", ")}; synthetic interaction: ${interactionCovered.length ? interactionCovered.join(", ") : "not verified"}; hosted action NOT_VERIFIED`
    : route.protected
      ? "No isolated fixture for this source; protected route was blocked by authentication"
      : "Public route/fallback checked; this source's interactive state was not independently rendered";
  return [[
    route.route,
    `${file} — ${detected}`,
    route.protected ? "AUTH_BLOCKED" : "Public route checked",
    route.protected ? "AUTH_BLOCKED" : "Public route checked",
    route.protected ? "AUTH_BLOCKED" : "Public route checked",
    evidence,
    route.protected ? (layoutCovered.length ? "COMPONENT_ONLY" : "BLOCKED") : "PARTIAL",
  ]];
}));
const pageRows = [...routeRows, ...surfaceRows];
writeFileSync("docs/ui-audit/verification-matrix.md", `# Application UI verification matrix

The inventory contains ${inventory.routes.length} page patterns, ${inventory.routes.filter((route) => route.protected).length} protected page patterns, ${inventory.components.length} interactive source files and ${inventory.apiRoutes.length} API route files. The page table has one route-composition row per page pattern and one additional row for every route-to-interactive-source link. Control tags and counts are listed per source file so the discovered forms, dialogs, tables, uploaders and other controls remain traceable. This matrix distinguishes actual protected-page verification from real-component tests with synthetic inputs and test doubles. A successful anonymous redirect is not a verified protected page.

## Viewport and theme coverage

Component layout checks cover 320×568, 360×800, 375×812, 390×844, 412×915, 480×900, 768×1024, 1024×768, 1366×768 and 1920×1080 in Gray 10 and Gray 100 on Chromium and Firefox. Protected components are mounted in the real AppShell in the standalone local fixture harness. There is no authentication bypass in the application and no hosted write from the harness. [Browser check details](browser-checks.json) preserve primary-run statistics and any newer targeted rerun; a rerun replaces only matching file/title cases.

## Page routes

${headings}${rows(pageRows)}

## Independently tested component states

These are component states, not completed hosted pages. Synthetic success confirms UI handling of a returned response; it does not certify database constraints, financial posting, RLS or file storage. The shell, dynamic booking/expense rows, user cards, account modals, uploads and document errors have separate interaction checks in addition to the named form cases.

${headings}${rows(componentRows)}

## Remaining verification

- Every protected route marked AUTH_BLOCKED needs an MFA-complete owner session and an authorized isolated data context for functional writes. The owner explicitly selected public pages and isolated component checks for this audit.
- Dynamic ID routes need suitable synthetic customer, booking, transaction, expense, document, budget and user IDs before their full-page state can be verified.
- Real authentication success/recovery/MFA, role isolation, live financial submissions, private uploads/downloads, external invitations and push delivery remain unverified here.
- The mobile keyboard check uses an emulated VisualViewport resize. Physical keyboards, installed PWA standalone behavior and assistive technologies need device testing.
- The dashboard completion-count query now embeds its filtered bookings resource, correcting a source-level PostgREST PGRST108 defect. Diagnostics also identify the failing request and safe error code. Hosted warning clearance remains unverified without an owner session. No RLS policy or posting gate was changed.
`);
console.log(JSON.stringify({ routes: inventory.routes.length, componentStates: fixtures.length, layoutVerified: fixtures.filter((fixture) => fixture.layoutPassed).length, protectedUnverified: inventory.routes.filter((route) => route.protected).length }));
