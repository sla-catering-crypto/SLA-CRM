import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import ts from "typescript";

const root = process.cwd();
const walk = (directory) => readdirSync(directory, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? walk(resolve(directory, entry.name)) : [resolve(directory, entry.name)]);
const sourceFiles = walk(resolve("src")).filter((path) => /\.[tj]sx?$/.test(path));
const pathKey = (path) => relative(root, path).replaceAll("\\", "/");
const components = sourceFiles.map((path) => {
  const text = readFileSync(path, "utf8");
  const ast = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const elements = []; const imports = [];
  function visit(node) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const specifier = node.moduleSpecifier.text;
      if (specifier.startsWith("@/") || specifier.startsWith(".")) {
        const target = specifier.startsWith("@/") ? resolve("src", specifier.slice(2)) : resolve(dirname(path), specifier);
        const found = [target, `${target}.tsx`, `${target}.ts`, resolve(target, "index.tsx"), resolve(target, "index.ts")].find((candidate) => sourceFiles.includes(candidate));
        if (found) imports.push(pathKey(found));
      }
    }
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(ast);
      if (/^(form|input|select|textarea|button|details|dialog|.*(?:Form|Modal|Drawer|Dialog|Table|Editor|Picker|Uploader|Menu|Button|Search|Controls|Manager)|(?:TextInput|TextArea|PasswordInput|NumberInput|Select|SelectItem|Checkbox|RadioButton|RadioButtonGroup|Toggle|DatePicker|TimePicker|FileUploader|FileUploaderButton|Dropdown|ComboBox|Tabs|Tab|Accordion|AccordionItem|Search|Pagination|SideNav|SideNavLink|SideNavMenu|Header|HeaderMenuButton|InlineNotification|Notification))$/.test(tag)) {
        elements.push({ tag, line: ast.getLineAndCharacterOfPosition(node.getStart()).line + 1, attributes: node.attributes.getText(ast).replace(/\s+/g, " ").slice(0, 220) });
      } else if (/\brole\s*=\s*["'](?:dialog|menu|search|tablist|tabpanel)["']/.test(node.attributes.getText(ast))) {
        elements.push({ tag, line: ast.getLineAndCharacterOfPosition(node.getStart()).line + 1, attributes: node.attributes.getText(ast).replace(/\s+/g, " ").slice(0, 220) });
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return { file: pathKey(path), imports, elements };
});
const index = new Map(components.map((item) => [item.file, item]));
function reachable(file, seen = new Set()) {
  if (seen.has(file)) return seen;
  seen.add(file);
  for (const dependency of index.get(file)?.imports ?? []) reachable(dependency, seen);
  return seen;
}
const routes = components.filter((item) => /\/page\.tsx$/.test(item.file)).map((item) => {
  const route = "/" + item.file.replace(/^src\/app\//, "").replace(/\/page\.tsx$/, "").replace(/^page\.tsx$/, "").split("/").filter((part) => !/^\(.*\)$/.test(part)).join("/");
  const surface = [...reachable(item.file)].filter((file) => index.get(file)?.elements.length);
  return { route, file: item.file, protected: item.file.includes("(workspace)"), dynamic: route.includes("["), surfaces: surface };
}).sort((a, b) => a.route.localeCompare(b.route));
const surfaces = components.filter((item) => item.elements.length);
const interactiveElements = surfaces.flatMap((component) => component.elements.map((element) => ({ file: component.file, ...element })));
const inventory = {
  routes,
  components: surfaces,
  interactiveElements,
  counts: {
    routePatterns: routes.length,
    protectedRoutePatterns: routes.filter((route) => route.protected).length,
    dynamicRoutePatterns: routes.filter((route) => route.dynamic).length,
    sourceFilesWithInteractiveSurfaces: surfaces.length,
    interactiveElements: interactiveElements.length,
    formElements: interactiveElements.filter((element) => /^(form|PreservedForm)$/.test(element.tag)).length,
    modalAndDialogElements: interactiveElements.filter((element) => /Modal|Dialog/.test(element.tag) || /role=["']dialog/.test(element.attributes)).length,
    tableElements: interactiveElements.filter((element) => /Table|DataTable/.test(element.tag)).length,
    uploaderElements: interactiveElements.filter((element) => /Uploader|File|input/.test(element.tag)).length,
    apiRoutes: components.filter((item) => /\/route\.ts$/.test(item.file)).length,
  },
  apiRoutes: components.filter((item) => /\/route\.ts$/.test(item.file)).map((item) => item.file),
};
mkdirSync("docs/ui-audit", { recursive: true });
writeFileSync("docs/ui-audit/inventory.json", JSON.stringify(inventory, null, 2) + "\n");
console.log(JSON.stringify(inventory.counts));
