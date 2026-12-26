const c = require("./config");
const capacity = Math.floor(c.cores * c.ratio);
const initial = () => ({
  policy: c.defaultPolicy,
  off: [],
  vms: [],
  events: [],
  history: [],
});
function check(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status });
}
function hosts(s) {
  return Array.from({ length: c.hosts }, (_, i) => {
    const id = i + 1;
    const active = s.vms.filter((v) => v.host === id && v.status === "Running");
    const used = (key) => active.reduce((sum, v) => sum + v[key], 0);
    return {
      id,
      cores: c.cores,
      capacity,
      ram: c.ram,
      freeCpu: capacity - used("cpu"),
      freeRam: c.ram - used("ram"),
      running: active.length,
      off: s.off.includes(id),
    };
  });
}
const fits = (h, v) => h.freeCpu >= v.cpu && h.freeRam >= v.ram;
function place(s, v) {
  const pool = hosts(s);
  const possible = pool.filter((h) => fits(h, v));
  check(
    pool.some((h) => h.freeCpu >= v.cpu),
    "no host has " + v.cpu + " free vCPU",
  );
  check(
    pool.some((h) => h.freeRam >= v.ram),
    "no host has " + v.ram + " GB free RAM",
  );
  check(
    possible.length,
    "no single host has both " +
      v.cpu +
      " free vCPU and " +
      v.ram +
      " GB free RAM",
  );
  const space = (h) => h.freeCpu / capacity + h.freeRam / c.ram;
  if (s.policy === "Best-Fit") possible.sort((a, b) => space(a) - space(b));
  return possible[0].id;
}
function log(s, v, action, time, from = null) {
  s.events.push({
    id: v.id,
    name: v.name,
    tenant: v.tenant,
    action,
    time,
    from,
    host: v.host,
  });
}
function move(s, v, target, time) {
  const h = hosts(s).find((x) => x.id === target);
  check(h && target !== v.host, "Choose a different valid host");
  check(
    fits(h, v),
    "Host " +
      target +
      " has only " +
      h.freeCpu +
      " free vCPU and " +
      h.freeRam +
      " GB free RAM",
  );
  log(s, { ...v, host: target }, "migrate", time, v.host);
  v.host = target;
  s.off = s.off.filter((x) => x !== target);
}
function consolidate(s, time) {
  // Try largest VMs first. Apply only if this reduces the occupied host count.
  const live = s.vms.filter((v) => v.status === "Running");
  const size = (v) => v.cpu / capacity + v.ram / c.ram;
  const plan = { ...initial(), policy: "First-Fit" };
  const ids = hosts(s)
    .filter((h) => h.running)
    .map((h) => h.id);
  for (const v of live.sort((a, b) => size(b) - size(a))) {
    const dest = hosts(plan).find((h) => fits(h, v));
    if (!dest || dest.id > ids.length) break;
    plan.vms.push({ ...v, host: dest.id });
  }
  if (
    plan.vms.length === live.length &&
    new Set(plan.vms.map((v) => v.host)).size < ids.length
  ) {
    // Execute feasible moves only; never exceed capacity during the transition.
    for (let pass = 0; pass < live.length; pass++) {
      let changed = false;
      plan.vms.forEach((p, i) => {
        const dest = ids[p.host - 1];
        if (live[i].host !== dest && fits(hosts(s)[dest - 1], live[i])) {
          move(s, live[i], dest, time);
          changed = true;
        }
      });
      if (!changed) break;
    }
  }
  s.off = hosts(s)
    .filter((h) => !h.running)
    .map((h) => h.id);
}
function mutate(s, user, action, b = {}, time = Date.now()) {
  const admin = user === "admin";
  if (action === "policy" || action === "consolidate") {
    check(admin, "Admin only", 403);
    if (action === "policy") {
      check(["Best-Fit", "First-Fit"].includes(b.policy), "Unknown policy");
      s.policy = b.policy;
    } else consolidate(s, time);
  } else if (action === "create") {
    const { cpu, ram, image, tenant } = b;
    const name = typeof b.name === "string" ? b.name.trim() : "";
    check(
      /^[a-zA-Z0-9][a-zA-Z0-9 _.-]{0,31}$/.test(name),
      "Use 1–32 letters, digits, spaces, dots, underscores or hyphens. Start with a letter or digit.",
    );
    check(admin || tenant === user, "Access denied", 403);
    check(
      c.tenants.includes(tenant) && c.images.includes(image),
      "Unknown tenant or image",
    );
    check(
      [cpu, ram].every((x) => Number.isSafeInteger(x) && x > 0),
      "CPU and RAM must be positive whole numbers",
    );
    const v = {
      id: s.vms.length + 1,
      name,
      cpu,
      ram,
      image,
      tenant,
      status: "Running",
    };
    v.host = place(s, v);
    s.off = s.off.filter((x) => x !== v.host);
    s.vms.push(v);
    log(s, v, "start", time);
  } else {
    const v = s.vms.find((x) => x.id === b.id && (admin || x.tenant === user));
    check(v, "VM not found", 404);
    check(v.status !== "Terminated", "VM already terminated");
    if (action === "migrate") {
      check(admin, "Admin only", 403);
      check(v.status === "Running", "Only running VMs can migrate");
      move(s, v, b.target, time);
    } else {
      if (action === "start") {
        check(v.status === "Stopped", "VM is already running");
        if (!fits(hosts(s)[v.host - 1], v)) move(s, v, place(s, v), time);
        s.off = s.off.filter((x) => x !== v.host);
        v.status = "Running";
      } else if (action === "stop") {
        check(v.status === "Running", "VM is already stopped");
        v.status = "Stopped";
      } else {
        check(action === "terminate", "Unknown action");
        v.status = "Terminated";
      }
      log(s, v, action, time);
    }
  }
  s.history.push({
    time,
    load: hosts(s).map((h) => Math.round(100 * (1 - h.freeCpu / capacity))),
  });
  s.history = s.history.slice(-16);
}
function bill(s, tenant, now = Date.now()) {
  const rows = s.vms
    .filter((v) => v.tenant === tenant)
    .map((v) => {
      let start = null,
        ms = 0;
      for (const e of s.events) {
        if (e.id !== v.id) continue;
        if (e.action === "start") start = e.time;
        if (["stop", "terminate"].includes(e.action) && start !== null) {
          ms += e.time - start;
          start = null;
        }
      }
      if (start !== null) ms += now - start;
      const rate = v.cpu * c.cpuPrice + v.ram * c.ramPrice;
      return { id: v.id, name: v.name, ms, rate, cost: (ms / 3600000) * rate };
    });
  return { tenant, rows, total: rows.reduce((sum, r) => sum + r.cost, 0) };
}
module.exports = { initial, hosts, mutate, bill, check, place };
