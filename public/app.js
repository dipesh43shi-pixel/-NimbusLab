const $ = (id) => document.getElementById(id);
const paths = {
  cloud:
    "M6 19a5 5 0 0 1-1-10 7 7 0 0 1 14 1 4.5 4.5 0 0 1-1 9Z M9 14l3-3 3 3 M12 11v9",
  Overview: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  Machines: "M3 4h18v12H3z M12 16v4 M8 20h8",
  Billing: "M5 3h14v18l-4-2-3 2-3-2-4 2z M9 8h6 M9 12h4",
  Activity: "M2 12h5l3-8 4 16 3-8h5",
  Hosts: "M3 3h18v7H3z M3 14h18v7H3z M6 6.5h2 M6 17.5h2",
  CPU: "M5 5h14v14H5z M9 9h6v6H9z M9 2v3 M15 2v3 M9 19v3 M15 19v3 M2 9h3 M2 15h3 M19 9h3 M19 15h3",
};
const icon = (k) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="' +
  paths[k] +
  '"/></svg>';
const brand =
  '<div class="brand"><span class="mark">' +
  icon("cloud") +
  "</span>NimbusLab</div>";
let state,
  page = "Overview",
  timer;
const admin = () => state.user === "admin";
const money = (n) => "₹" + n.toFixed(4);
const options = (arr) => arr.map((v) => "<option>" + v + "</option>").join("");
const button = (text, action, cls = "") =>
  '<button class="' + cls + '" onclick="' + action + '">' + text + "</button>";
const nav = (k) => "navigate('" + k + "')";
const row = (a, b) => '<div class="row">' + a + b + "</div>";
const heading = (a, b = "") => row("<h2>" + a + "</h2>", b);
function notify(text) {
  $("toast").hidden = false;
  $("toast").textContent = text;
  clearTimeout(timer);
  timer = setTimeout(() => ($("toast").hidden = true), 4000);
}
async function api(path, body, method = body ? "POST" : "GET") {
  const r = await fetch("/api/" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  if (!r.ok) {
    if (r.status === 401 && path !== "login") login();
    throw Error(data.error);
  }
  return data;
}
function login() {
  $("toast").hidden = true;
  $("toast").textContent = "";
  $("modal").replaceChildren();
  state = null;
  page = "Overview";
  $("modal").close();
  $("root").innerHTML =
    '<div class="login"><form class="card" id="signin">' +
    brand +
    '<h1>Sign in</h1><p>ABES Engineering College · Compute lab</p><label>Account<select name="user">' +
    options(["admin", "python", "systems"]) +
    '</select></label><label>Password<input type="password" name="password" required autocomplete="current-password"></label><button class="primary">Open console →</button><div class="danger" id="error"></div></form></div>';
  $("signin").onsubmit = async (e) => {
    e.preventDefault();
    const form = e.target;
    form.querySelector("button").disabled = true;
    try {
      state = await api("login", Object.fromEntries(new FormData(form)));
      render();
    } catch (err) {
      $("error").textContent = err.message;
    } finally {
      form.querySelector("button").disabled = false;
    }
  };
}
async function logout() {
  await api("logout", {});
  login();
}
async function refresh() {
  try {
    state = await api("state");
    render();
  } catch (e) {
    notify(e.message);
  }
}
function navigate(k) {
  page = k;
  render();
  window.scrollTo(0, 0);
}
function table(columns, rows, empty = "No records yet") {
  return (
    '<div class="card table">' +
    (rows.length
      ? "<table><thead><tr>" +
        columns.map((x) => "<th>" + x + "</th>").join("") +
        "</tr></thead><tbody>" +
        rows
          .map(
            (r) =>
              "<tr>" + r.map((x) => "<td>" + x + "</td>").join("") + "</tr>",
          )
          .join("") +
        "</tbody></table>"
      : '<div class="empty">' + empty + "</div>") +
    "</div>"
  );
}
function machines() {
  const rows = state.vms
    .slice()
    .reverse()
    .map((v) => {
      const run = v.status === "Running";
      const act = (text, cmd, cls) =>
        button(text, "change(" + v.id + ",'" + cmd + "')", cls);
      return [
        "<b>" +
          v.name +
          "</b><br><small>#" +
          v.id +
          " · " +
          v.image +
          "</small>",
        v.tenant,
        "Host " + v.host,
        v.cpu + " vCPU · " + v.ram + " GB",
        '<span class="badge ' + v.status + '">' + v.status + "</span>",
        v.status === "Terminated"
          ? "—"
          : act(run ? "Stop" : "Start", run ? "stop" : "start") +
            (admin() && run ? act("Migrate", "migrate") : "") +
            act("Terminate", "terminate", "danger"),
      ];
    });
  return table(
    ["Machine", "Tenant", "Placement", "Resources", "Status", "Actions"],
    rows,
    "<h3>No machines yet</h3><p>Create your first VM to start tracking resource use.</p>" +
      button("Create VM", "createVM()", "primary"),
  );
}
function stat(title, n, total, note, key) {
  return (
    '<div class="card">' +
    row(
      '<b class="muted">' + title + "</b>",
      '<span class="icon">' + icon(key) + "</span>",
    ) +
    '<div class="stat">' +
    n +
    " <span>" +
    total +
    "</span></div><small>" +
    note +
    "</small></div>"
  );
}
function overview() {
  const { hosts, config, vms } = state;
  const sum = (k) => hosts.reduce((s, h) => s + h[k], 0);
  const online = hosts.filter((h) => !h.off).length;
  const meter = (title, free, total, unit, cls = "") =>
    row(
      "<b>" + title + "</b>",
      "<span>" + free + " / " + total + " " + unit + " free</span>",
    ) +
    '<div class="bar ' +
    cls +
    '"><div style="width:' +
    100 * (1 - free / total) +
    '%"></div></div>';
  const cards = hosts
    .map(
      (h) =>
        '<div class="card host">' +
        row(
          "<h3>Host 0" + h.id + "</h3>",
          '<span class="badge ' +
            (h.off ? "" : "Running") +
            '">' +
            (h.off ? "Off" : "● Online") +
            "</span>",
        ) +
        "<p>" +
        h.cores +
        " cores × " +
        config.ratio +
        " = " +
        h.capacity +
        " vCPU</p>" +
        meter(
          "CPU · " + (h.capacity - h.freeCpu),
          h.freeCpu,
          h.capacity,
          "vCPU",
        ) +
        meter("RAM · " + (h.ram - h.freeRam), h.freeRam, h.ram, "GB", "ram") +
        "<footer>" +
        h.running +
        " running VM" +
        (h.running === 1 ? "" : "s") +
        "</footer></div>",
    )
    .join("");
  return (
    '<div class="grid">' +
    stat(
      "Online hosts",
      online,
      "/ " + hosts.length,
      (hosts.length - online) * config.idleWatts + " W idle power saved",
      "Hosts",
    ) +
    stat(
      "Running VMs",
      sum("running"),
      "",
      vms.filter((v) => v.status === "Stopped").length + " stopped",
      "Machines",
    ) +
    stat(
      "vCPU used",
      sum("capacity") - sum("freeCpu"),
      "/ " + sum("capacity"),
      sum("freeCpu") + " vCPU available",
      "CPU",
    ) +
    stat(
      "Memory used",
      sum("ram") - sum("freeRam"),
      "/ " + sum("ram") + " GB",
      sum("freeRam") + " GB available",
      "Activity",
    ) +
    "</div>" +
    heading(
      "Physical hosts",
      '<div class="inline"><small>Placement</small><select aria-label="Placement" onchange="policy(this.value)">' +
        options([
          state.policy,
          state.policy === "Best-Fit" ? "First-Fit" : "Best-Fit",
        ]) +
        "</select>" +
        button("Consolidate", "pack()") +
        "</div>",
    ) +
    '<div class="grid hosts">' +
    cards +
    "</div>" +
    heading(
      "Virtual machines",
      button("View billing →", nav("Billing"), "compact"),
    ) +
    machines()
  );
}
function billing() {
  const c = state.config;
  return (
    "<p>₹" +
    c.cpuPrice +
    " per vCPU-hour + ₹" +
    c.ramPrice.toFixed(2) +
    " per GB-hour · Running intervals only · Refresh for updated charges</p>" +
    state.bills
      .map(
        (b) =>
          '<div class="section">' +
          heading(b.tenant + " tenant", "<b>" + money(b.total) + "</b>") +
          table(
            ["Machine", "Running time", "Hourly rate", "Charge"],
            b.rows.map((r) => [
              r.name + " #" + r.id,
              (r.ms / 1000).toFixed(1) + " s",
              money(r.rate),
              money(r.cost),
            ]),
          ) +
          "</div>",
      )
      .join("")
  );
}
const stamp = (t) =>
  new Date(t).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
function activity() {
  const heat = admin()
    ? '<div class="card"><h2>CPU utilisation</h2><p>Last 16 changes · Oldest to newest · Darker blue means higher load</p>' +
      state.hosts
        .map(
          (h) =>
            '<div class="heat">Host ' +
            h.id +
            state.history
              .map(
                (s) =>
                  '<i title="' +
                  stamp(s.time) +
                  " · " +
                  s.load[h.id - 1] +
                  '%" style="background:rgba(53,79,218,' +
                  (0.08 + (0.92 * s.load[h.id - 1]) / 100) +
                  ')"></i>',
              )
              .join("") +
            "</div>",
        )
        .join("") +
      "</div>"
    : "";
  return (
    heat +
    '<div class="section">' +
    heading("Event log") +
    table(
      ["Time (IST)", "Machine", "Tenant", "Event", "Host"],
      state.events
        .slice()
        .reverse()
        .map((e) => [
          stamp(e.time),
          e.name + " #" + e.id,
          e.tenant,
          e.action,
          (e.from ? e.from + " → " : "") + e.host,
        ]),
    ) +
    "</div>"
  );
}
function render() {
  const pages = admin()
    ? ["Overview", "Machines", "Billing", "Activity"]
    : ["Machines", "Billing", "Activity"];
  if (!pages.includes(page)) page = "Machines";
  const label = (k) => (k === "Machines" ? "Virtual machines" : k);
  $("root").innerHTML =
    "<aside>" +
    brand +
    '<div class="eyebrow">Workspace</div>' +
    pages
      .map((k) =>
        button(icon(k) + label(k), nav(k), page === k ? "active" : ""),
      )
      .join("") +
    '<div class="bottom">ABES Engineering College<br><small>Simulated infrastructure</small></div></aside><main><header><span><b>Compute lab</b> &nbsp; / &nbsp; ' +
    label(page) +
    '</span><div class="inline">' +
    button("↻ Refresh", "refresh()", "compact") +
    '<span class="avatar">' +
    state.user[0].toUpperCase() +
    "</span><b>" +
    state.user +
    "</b>" +
    button("Sign out", "logout()", "compact") +
    "</div></header><article>" +
    row(
      "<h1>" +
        (page === "Overview" ? "Infrastructure overview" : label(page)) +
        "</h1>",
      button("＋ Create VM", "createVM()", "primary"),
    ) +
    '<div style="height:8px"></div>' +
    {
      Overview: overview,
      Machines: machines,
      Billing: billing,
      Activity: activity,
    }[page]() +
    "</article></main>";
}
async function save(path, b, message, method) {
  try {
    state = await api(path, b, method);
    $("modal").close();
    render();
    notify(message);
  } catch (e) {
    if ($("modal").open) $("error").textContent = e.message;
    else {
      if (state) render();
      notify(e.message);
    }
  }
}
function form(title, body, text, submit) {
  $("modal").innerHTML =
    '<form id="edit">' +
    heading(
      title,
      '<button type="button" aria-label="Close" onclick="this.closest(\'dialog\').close()">×</button>',
    ) +
    body +
    '<div id="error" class="danger"></div><button class="primary">' +
    text +
    "</button></form>";
  $("edit").onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector(".primary");
    btn.disabled = true;
    await submit(Object.fromEntries(new FormData(e.target)));
    btn.disabled = false;
  };
  $("modal").showModal();
}
function createVM() {
  form(
    "Create virtual machine",
    '<label>Machine name<input name="name" maxlength="32" required placeholder="e.g. python-lab-01"></label><label>Tenant<select name="tenant">' +
      options(admin() ? state.config.tenants : [state.user]) +
      '</select></label><label>OS image<select name="image">' +
      options(state.config.images) +
      '</select></label><div class="inline"><label>vCPU<input name="cpu" type="number" min="1" value="2" required></label><label>RAM (GB)<input name="ram" type="number" min="1" value="4" required></label></div><p>' +
      state.policy +
      " placement · Starts immediately</p>",
    "Create VM",
    (b) =>
      save(
        "vms",
        { ...b, cpu: +b.cpu, ram: +b.ram },
        "Virtual machine created",
      ),
  );
}
function change(id, action) {
  const v = state.vms.find((v) => v.id === id);
  const run = (target) =>
    save("vms/" + id, { action, target }, "Updated " + v.name, "PATCH");
  if (action === "migrate")
    form(
      "Migrate " + v.name,
      '<label>Destination host<select name="target">' +
        state.hosts
          .filter((h) => h.id !== v.host)
          .map(
            (h) =>
              '<option value="' +
              h.id +
              '">Host ' +
              h.id +
              " · " +
              h.freeCpu +
              " vCPU / " +
              h.freeRam +
              " GB free</option>",
          )
          .join("") +
        "</select></label>",
      "Migrate",
      (b) => run(+b.target),
    );
  else if (action === "terminate")
    form(
      "Terminate " + v.name + "?",
      "<p>This permanently ends the VM. Its bill and events remain.</p>",
      "Terminate",
      () => run(),
    );
  else run();
}
function policy(value) {
  save("policy", { policy: value }, "Placement policy changed");
}
function pack() {
  save("consolidate", {}, "Consolidation complete. Idle hosts wake on demand.");
}
api("state")
  .then((s) => {
    state = s;
    render();
  })
  .catch(login);
