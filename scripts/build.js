const fs = require("node:fs");
const read = (f) => fs.readFileSync(f, "utf8");
let html = read("src/index.html");
for (const [key, path] of Object.entries({
  STYLE: "src/app.css",
  ENGINE: "src/engine.js",
  AGENTS: "src/agents.js",
  APP: "src/app.js",
  SEED: "examples/campus.json",
})) {
  html = html.replace("/*" + key + "*/", () => read(path));
}
fs.writeFileSync("index.html", html);
