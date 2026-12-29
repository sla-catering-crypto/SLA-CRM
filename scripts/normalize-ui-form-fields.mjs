import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";

const walk = (directory) => readdirSync(directory, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? walk(resolve(directory, entry.name)) : [resolve(directory, entry.name)]);
const tag = (node, ast) => ts.isJsxElement(node) ? node.openingElement.tagName.getText(ast) : ts.isJsxSelfClosingElement(node) ? node.tagName.getText(ast) : "";
let count = 0;
for (const file of [...walk("src/app"), ...walk("src/features")].filter((file) => file.endsWith(".tsx"))) {
  const text = readFileSync(file, "utf8"); const edits = [];
  const ast = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  function visit(node) {
    if (ts.isJsxElement(node) && tag(node, ast) === "form") {
      const children = node.children.filter((child) => !(ts.isJsxText(child) && !child.text.trim()));
      for (let i = 0; i < children.length - 1; i++) if (tag(children[i], ast) === "label" && ["input", "select", "textarea"].includes(tag(children[i + 1], ast))) {
        edits.push([children[i].getStart(ast), '<div className="filter-field">'], [children[i + 1].end, "</div>"]);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  if (edits.length) {
    let result = text;
    for (const [position, insertion] of edits.sort((a, b) => b[0] - a[0])) result = result.slice(0, position) + insertion + result.slice(position);
    writeFileSync(file, result); count += edits.length / 2;
  }
}
console.log(`Grouped ${count} native form labels with their existing controls; names, values and actions are unchanged.`);
