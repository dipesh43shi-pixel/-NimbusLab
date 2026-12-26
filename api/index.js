const { createHmac, timingSafeEqual } = require("node:crypto");
const c = require("../lib/config");
const { hosts, bill, mutate, check } = require("../lib/engine");
const transact = require("../lib/store");
const users = ["admin", ...c.tenants];
const sign = (value) =>
  createHmac("sha256", process.env.SESSION_SECRET).update(value).digest("hex");
function same(a, b) {
  return (
    typeof a === "string" &&
    typeof b === "string" &&
    !!b &&
    timingSafeEqual(Buffer.from(sign(a)), Buffer.from(sign(b)))
  );
}
function view(s, user) {
  const admin = user === "admin";
  const visible = (x) => admin || x.tenant === user;
  return {
    user,
    config: c,
    policy: s.policy,
    vms: s.vms.filter(visible),
    events: s.events.filter(visible).slice(-100),
    hosts: admin ? hosts(s) : [],
    history: admin ? s.history : [],
    bills: (admin ? c.tenants : [user]).map((t) => bill(s, t)),
  };
}
module.exports = async function handler(req, res) {
  const url = new URL(req.url, "http://localhost");
  const path =
    url.searchParams.get("route") || url.pathname.replace(/^\/(api\/)?/, "");
  const method = req.method;
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json");
  const send = (data, status = 200) => {
    res.statusCode = status;
    res.end(JSON.stringify(data));
  };
  try {
    if (method === "GET" && path === "health") {
      return send({
        roll_no: c.roll_no,
        problem: c.problem,
        commit: (process.env.VERCEL_GIT_COMMIT_SHA || "local").slice(0, 7),
      });
    }
    check(
      process.env.SESSION_SECRET,
      "Set the server environment variables",
      503,
    );
    let b = {};
    if (method !== "GET") {
      check(
        req.headers["content-type"]?.startsWith("application/json"),
        "JSON required",
        415,
      );
      const raw = req.body;
      b = typeof raw === "string" ? JSON.parse(raw) : raw;
      check(b && typeof b === "object", "Invalid body");
    }
    const cookie = (value) =>
      res.setHeader(
        "Set-Cookie",
        "nl=" +
          value +
          "; HttpOnly; SameSite=Strict; Path=/; Max-Age=" +
          (value ? 14400 : 0) +
          (process.env.VERCEL ? "; Secure" : ""),
      );
    if (method === "POST" && path === "logout") {
      cookie("");
      return send({ ok: true });
    }
    if (method === "POST" && path === "login") {
      check(
        users.includes(b.user) &&
          same(b.password, process.env[b.user.toUpperCase() + "_PASSWORD"]),
        "Incorrect account or password",
        401,
      );
      const payload = b.user + "." + (Date.now() + 14400000);
      const data = await transact(false, (s) => view(s, b.user));
      cookie(payload + "." + sign(payload));
      return send(data);
    }
    const [user, expires, signature] = (
      req.headers.cookie?.match(/(?:^|; *)nl=([^;]+)/)?.[1] || ""
    ).split(".");
    check(
      users.includes(user) &&
        Number(expires) > Date.now() &&
        same(signature, sign(user + "." + expires)),
      "Sign in again",
      401,
    );
    const match = path.match(/^vms\/(\d+)$/);
    const tenant = path.match(/^tenants\/([^/]+)\/bill$/)?.[1];
    const data = await transact(method !== "GET", (s) => {
      if (method === "GET") {
        if (path === "state") return view(s, user);
        if (path === "hosts") {
          check(user === "admin", "Admin only", 403);
          return hosts(s);
        }
        if (path === "vms") return view(s, user).vms;
        if (tenant) {
          check(user === "admin" || tenant === user, "Access denied", 403);
          check(c.tenants.includes(tenant), "Unknown tenant", 404);
          return bill(s, tenant);
        }
      }
      if (method === "POST" && path === "vms") mutate(s, user, "create", b);
      else if (method === "POST" && ["policy", "consolidate"].includes(path))
        mutate(s, user, path, b);
      else if (method === "PATCH" && match) {
        check(
          ["start", "stop", "terminate", "migrate"].includes(b.action),
          "Invalid VM action",
        );
        mutate(s, user, b.action, { ...b, id: Number(match[1]) });
      } else check(false, "Route not found", 404);
      return view(s, user);
    });
    send(data, method === "POST" && path === "vms" ? 201 : 200);
  } catch (e) {
    if (e instanceof SyntaxError) return send({ error: "Invalid JSON" }, 400);
    if (e.status) return send({ error: e.message }, e.status);
    console.error("Storage error", e.code || e.name);
    send(
      {
        error:
          "Database unavailable. Check DATABASE_URL and the database connection.",
      },
      503,
    );
  }
};
