const http = require("node:http");
const fs = require("node:fs");
const { randomBytes } = require("node:crypto");
const handler = require("./api");
if (!process.env.DATABASE_URL && !process.env.VERCEL) {
  process.env.LOCAL_PREVIEW = "yes";
  process.env.SESSION_SECRET = randomBytes(32).toString("hex");
  for (const user of ["admin", "python", "systems"]) {
    const password = randomBytes(5).toString("hex");
    process.env[user.toUpperCase() + "_PASSWORD"] = password;
    console.log(user, password);
  }
  console.log("Local SQLite rehearsal only. Passwords rotate at restart.");
}
http
  .createServer(async (req, res) => {
    const path = req.url.split("?")[0];
    const type = { "/": "html", "/style.css": "css", "/app.js": "javascript" }[
      path
    ];
    if (type) {
      res.setHeader("Content-Type", "text/" + type + "; charset=utf-8");
      return res.end(
        fs.readFileSync("public" + (path === "/" ? "/index.html" : path)),
      );
    }
    let body = "";
    for await (const part of req) {
      body += part;
      if (body.length > 16384) {
        res.writeHead(413);
        return res.end();
      }
    }
    req.body = body;
    await handler(req, res);
  })
  .listen(3000, "127.0.0.1", () => console.log("Open http://127.0.0.1:3000"));
