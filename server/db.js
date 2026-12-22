const mysql = require("mysql2/promise");

const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "frontier_marketplace",
  port: Number(process.env.DB_PORT) || 3306,
  waitForConnections: true,
  connectionLimit: Math.max(1, Number(process.env.DB_POOL_SIZE) || 20),
  queueLimit: 0,
  charset: "utf8mb4",
});

// A connection for a transaction, taken from the pool only while the
// transaction is open. Before beginTransaction() and after commit() or
// rollback() its queries go through the pool like any other.
//
// Holding a connection while a route also asks the pool for another froze the
// whole site: with enough people sending at once every connection was held by
// a request waiting for one more, and nobody got an answer again. It never
// throws when made, so it is safe before a route's try block.
pool.transaction = function transaction() {
  let conn = null;
  const letGo = () => {
    const c = conn;
    conn = null;
    if (c) c.release();
  };
  return {
    query: (...args) => (conn || pool).query(...args),
    async beginTransaction() {
      if (!conn) conn = await pool.getConnection();
      await conn.beginTransaction();
    },
    async commit() {
      if (!conn) return;
      await conn.commit(); // if this fails, the route rolls back
      letGo();
    },
    async rollback() {
      const c = conn;
      if (!c) return;
      conn = null;
      try {
        await c.rollback();
        c.release();
      } catch {
        c.destroy(); // a broken connection isn't given to anyone else
      }
    },
    // Still open here means neither commit nor rollback ran: undo it.
    release() {
      if (conn) this.rollback();
    },
  };
};

// Test the connection
pool
  .getConnection()
  .then((connection) => {
    console.log("MySQL database connected successfully");
    connection.release();
  })
  .catch((err) => {
    console.error("Failed to connect to MySQL database:", err.message);
    console.error("Please ensure:");
    console.error("  1. MySQL is running");
    console.error("  2. Database credentials in .env are correct");
    console.error("  3. The database exists - run: npm run db:setup");
    process.exit(1);
  });

module.exports = pool;
