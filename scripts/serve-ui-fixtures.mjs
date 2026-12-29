import { createServer } from "node:http";
import { readFileSync } from "node:fs";

const files = { "/": ["index.html", "text/html"], "/app.js": ["app.js", "text/javascript"], "/styles.css": ["styles.css", "text/css"] };
createServer((request, response) => {
  const entry = files[new URL(request.url, "http://127.0.0.1").pathname];
  if (!entry || request.method !== "GET") { response.writeHead(404); response.end(); return; }
  response.writeHead(200, { "Content-Type": entry[1], "Cache-Control": "no-store" });
  response.end(readFileSync(`.ui-audit/${entry[0]}`));
}).listen(4175, "127.0.0.1", () => console.log("Isolated UI fixtures: http://127.0.0.1:4175"));
