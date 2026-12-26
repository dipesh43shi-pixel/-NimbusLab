const { initial } = require("./engine");
let pool, db;
async function transact(write, fn) {
  if (!process.env.DATABASE_URL) {
    if (process.env.VERCEL || process.env.LOCAL_PREVIEW !== "yes")
      throw Error("Missing DATABASE_URL");
    if (!db) {
      const { DatabaseSync } = require("node:sqlite");
      db = new DatabaseSync("preview.sqlite");
      db.exec(
        "CREATE TABLE IF NOT EXISTS preview (id INTEGER PRIMARY KEY, state TEXT)",
      );
    }
    const row = db.prepare("SELECT state FROM preview WHERE id=1").get();
    const state = row ? JSON.parse(row.state) : initial();
    const result = fn(state);
    if (write)
      db.prepare("INSERT OR REPLACE INTO preview VALUES(1,?)").run(
        JSON.stringify(state),
      );
    return result;
  }
  if (!pool)
    pool = new (require("pg").Pool)({
      connectionString: process.env.DATABASE_URL,
      max: 3,
      connectionTimeoutMillis: 10000,
    });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (!pool.ready) {
      await client.query(
        "CREATE TABLE IF NOT EXISTS nimbus_lab (id INTEGER PRIMARY KEY, state JSONB NOT NULL)",
      );
      await client.query(
        "INSERT INTO nimbus_lab VALUES (1,$1) ON CONFLICT DO NOTHING",
        [initial()],
      );
    }
    const { rows } = await client.query(
      "SELECT state FROM nimbus_lab WHERE id=1" + (write ? " FOR UPDATE" : ""),
    );
    const state = rows[0].state;
    const result = fn(state);
    if (write)
      await client.query("UPDATE nimbus_lab SET state=$1 WHERE id=1", [state]);
    await client.query("COMMIT");
    pool.ready = true;
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
module.exports = transact;
