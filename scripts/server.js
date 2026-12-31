"use strict";
const http = require("node:http"),
  fs = require("node:fs"),
  path = require("node:path");
const page = fs.readFileSync(path.join(__dirname, "../index.html"));
http
  .createServer((req, res) => {
    if (req.url !== "/" && req.url !== "/index.html") {
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(page);
  })
  .listen(4173, "127.0.0.1", () =>
    console.log("RelayLab http://127.0.0.1:4173"),
  );
