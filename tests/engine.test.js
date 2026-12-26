const { test } = require("node:test");
const assert = require("node:assert/strict");
const { initial, hosts, bill, mutate, place } = require("../lib/engine");
const c = require("../lib/config");
function add(s, cpu = 2, ram = 4) {
  mutate(
    s,
    "python",
    "create",
    { name: "lab", cpu, ram, tenant: "python", image: c.images[0] },
    0,
  );
}
test("CPU overcommit, hard RAM limit and failed requests", () => {
  const s = initial();
  assert.equal(hosts(s).length, 4);
  assert.throws(() => add(s, 25), /vCPU/);
  assert.throws(() => add(s, 1, 33), /RAM/);
  for (let i = 0; i < 4; i++) add(s, 24, 32);
  assert.throws(() => add(s), /vCPU/);
  assert.equal(s.vms.length, 4);
});
test("restart relocates and logs; stopped time does not cost anything", () => {
  const s = initial();
  add(s);
  mutate(s, "admin", "stop", { id: 1 }, 3600000);
  assert.equal(hosts(s)[0].freeRam, 32);
  add(s, 24, 32);
  mutate(s, "python", "start", { id: 1 }, 7200000);
  assert.equal(s.vms[0].host, 2);
  mutate(s, "admin", "migrate", { id: 1, target: 3 }, 8000000);
  mutate(s, "admin", "terminate", { id: 1 }, 10800000);
  assert.equal(bill(s, "python", 15000000).rows[0].cost, 16);
  assert.equal(s.events.filter((e) => e.action === "migrate").length, 2);
  assert.throws(() => mutate(s, "python", "start", { id: 1 }), /terminated/);
});
test("access checks and migration limits", () => {
  const s = initial();
  add(s);
  add(s, 24, 32);
  assert.throws(() => mutate(s, "systems", "stop", { id: 1 }), /not found/);
  assert.throws(
    () => mutate(s, "python", "migrate", { id: 1, target: 3 }),
    /Admin/,
  );
  assert.throws(
    () => mutate(s, "admin", "migrate", { id: 1, target: 2 }),
    /only/,
  );
});
test("policies differ, consolidation powers down unused hosts", () => {
  const s = initial();
  add(s);
  add(s, 10, 16);
  mutate(s, "admin", "migrate", { id: 2, target: 2 });
  assert.equal(place(s, { cpu: 1, ram: 2 }), 2);
  mutate(s, "admin", "policy", { policy: "First-Fit" });
  assert.equal(place(s, { cpu: 1, ram: 2 }), 1);
  mutate(s, "admin", "consolidate");
  assert.equal(s.off.length, 3);
  add(s, 24, 32);
  assert.equal(s.off.length, 2);
});
