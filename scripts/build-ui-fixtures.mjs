import { readFileSync, readdirSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import { compile } from "sass";
import { realpathSync } from "node:fs";
import { dirname } from "node:path";

// Local standalone browser harness. It is never imported by the application.
// Real components are bundled; server actions and browser Supabase are replaced
// with synthetic test doubles. No authentication bypass or hosted request exists.
const packageName = readdirSync("node_modules/.pnpm").find((name) => name.startsWith("esbuild@"));
const { build } = await import(pathToFileURL(resolve(`node_modules/.pnpm/${packageName}/node_modules/esbuild/lib/main.js`)).href);
mkdirSync(".ui-audit", { recursive: true });
await build({ entryPoints: ["tests/ui-fixtures/workspace.tsx"], bundle: true, outfile: ".ui-audit/app.js", platform: "browser", format: "iife", jsx: "automatic", sourcemap: false,
  define: { "process.env.NODE_ENV": '"development"', "process.env": "{}", "process.browser": "true" },
  plugins: [{ name: "isolated-ui", setup(api) {
    api.onResolve({ filter: /^next\/(navigation|link)$/ }, ({ path }) => ({ path: resolve(`tests/ui-fixtures/${path.endsWith("link") ? "link.tsx" : "navigation.ts"}`) }));
    api.onResolve({ filter: /(?:^|\/)lib\/supabase\/browser$/ }, () => ({ path: resolve("tests/ui-fixtures/supabase.ts") }));
    api.onLoad({ filter: /\.[tj]sx?$/ }, ({ path }) => {
      if (path.includes("node_modules")) return;
      const text = readFileSync(path, "utf8");
      if (!/^\s*["']use server["']/.test(text)) return;
      const ast = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
      const names = ast.statements.filter((node) => node.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)).flatMap((node) => ts.isFunctionDeclaration(node) && node.name ? [node.name.text] : []);
      return { contents: names.map((name) => `export async function ${name}(...args) { return globalThis.__slaUiAction(${JSON.stringify(name)},args); }`).join("\n"), loader: "js" };
    });
  } }],
});
const styles = [readFileSync("node_modules/@carbon/styles/css/styles.css", "utf8"), compile("src/app/globals.scss").css, compile("src/styles/app.scss", { loadPaths: [resolve("node_modules"), dirname(dirname(realpathSync("node_modules/@carbon/styles")))] }).css, compile("src/styles/responsive-audit.scss").css].join("\n");
writeFileSync(".ui-audit/styles.css", styles);
writeFileSync(".ui-audit/index.html", '<!doctype html><html lang="en-IN"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/styles.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>');
