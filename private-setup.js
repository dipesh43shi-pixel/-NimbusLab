// Run on your own computer with node private-setup.js. Never share the terminal output publicly.
const { randomBytes } = require("node:crypto");
for (const name of [
  "SESSION_SECRET",
  "ADMIN_PASSWORD",
  "PYTHON_PASSWORD",
  "SYSTEMS_PASSWORD",
]) {
  console.log(
    name +
      "=" +
      randomBytes(name === "SESSION_SECRET" ? 32 : 15).toString("hex"),
  );
}
