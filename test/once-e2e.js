#!/usr/bin/env node
// Checks that something the app sends twice (its connection dropped, so it
// never got the answer) is done once: server/middleware/once.js, with real
// dropped connections against the real app.
//
//   DB_NAME=frontier_test ... npm run test:once
const http = require("http");
const net = require("net");

if (!/_test$/.test(process.env.DB_NAME || "")) {
  console.error('Refusing to run: DB_NAME must end in "_test" (this test adds data).');
  process.exit(1);
}
Object.assign(process.env, { NODE_ENV: "test", SMTP_HOST: "", INQUIRY_NOTIFY_EMAILS: "", PUSH_NOTIFICATIONS: "off" });
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "test-only-session-secret-0123456789-abcdef";

(async () => {
  const express = require("express");
  const multer = require("multer");
  const pool = require("../server/db");
  const once = require("../server/middleware/once");
  const app = require("../server/server");
  let failures = 0;
  const ok = (pass, what, detail) => {
    if (!pass) failures += 1;
    console.log(`  ${pass ? "ok  " : "FAIL"} ${what}${pass || detail === undefined ? "" : ` -> ${JSON.stringify(detail)}`}`);
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const listen = async (a) => {
    const s = http.createServer(a);
    await new Promise((r) => s.listen(0, "127.0.0.1", r));
    return s;
  };
  let n = 0;
  const newId = () => `test-${Date.now()}-${process.pid}-${(n += 1)}-abcdef`;
  const send = async (port, path, id, body, extra = {}) => {
    const headers = { "Content-Type": "application/json", ...(id ? { "X-Frontier-Request": id } : {}), ...extra };
    const res = await fetch(`http://127.0.0.1:${port}${path}`, { method: "POST", headers, body: JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null };
  };
  // Sends raw bytes and hangs up without reading an answer.
  const hangUp = (port, raw, after = 40) => new Promise((resolve) => {
    const sock = net.connect(port, "127.0.0.1", () => { sock.write(raw); setTimeout(() => { sock.destroy(); resolve(); }, after); });
    sock.on("error", () => {});
  });
  const rawPost = (path, id, body, headers = "") => `POST ${path} HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\n${headers}X-Frontier-Request: ${id}\r\nContent-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`;

  // A small app around the same middleware, to count what is done.
  const small = express();
  let done = 0;
  small.use(express.json());
  small.use(once);
  small.post("/slow", async (req, res) => { done += 1; const mine = done; await sleep(300); res.json({ success: true, data: { mine } }); });
  small.post("/photos", multer({ storage: multer.memoryStorage() }).array("images"), (req, res) => { done += 1; res.json({ success: true, data: { bytes: req.files[0].size } }); });
  small.post("/refuse", (req, res) => { done += 1; res.status(422).json({ success: false, message: "No" }); });
  small.use((err, req, res, next) => { res.status(500).json({ success: false, message: err.message }); });

  const s1 = await listen(small);
  const s2 = await listen(app);
  const p1 = s1.address().port;
  const p2 = s2.address().port;
  try {
    await pool.query("CREATE TABLE IF NOT EXISTS request_once (id CHAR(64) PRIMARY KEY, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, KEY idx_request_once_created (created_at))");

    console.log("Repeats");
    let id = newId();
    const [a, b, c] = await Promise.all([1, 2, 3].map(() => send(p1, "/slow", id, { x: 1 })));
    ok(done === 1 && [a, b, c].every((r) => r.status === 200 && r.body.data.mine === 1), "three at the same time: done once, all get the answer", { done, a: a.body, b: b.body });
    const later = await send(p1, "/slow", id, { x: 1 });
    ok(done === 1 && later.body.data.mine === 1 && later.headers.get("x-frontier-replayed") === "1", "again later: the same answer", later.body);
    await send(p1, "/slow", newId(), { x: 1 });
    ok(done === 2, "a new id is a new send", done);
    const other = await send(p1, "/slow", id, { x: 2 });
    ok(other.status === 409 && done === 2, "the same id with something else in it is refused", other.body);
    await Promise.all([send(p1, "/slow", null, {}), send(p1, "/slow", null, {})]);
    ok(done === 4, "without an id nothing changes (the website, older apps)", done);
    done = 0;
    id = newId();
    await send(p1, "/refuse", id, {});
    ok((await send(p1, "/refuse", id, {})).status === 422 && done === 1, "a refusal is repeated as it was");

    console.log("Dropped connections");
    done = 0;
    id = newId();
    await hangUp(p1, rawPost("/slow", id, '{"x":1}'));
    const picked = await send(p1, "/slow", id, { x: 1 });
    ok(done === 1 && picked.status === 200 && picked.body.data.mine === 1, "hung up while it was being done: the repeat gets that answer", { done, picked: picked.body });

    done = 0;
    id = newId();
    const part = (size) => Buffer.concat([Buffer.from('--b\r\nContent-Disposition: form-data; name="images"; filename="a.jpg"\r\nContent-Type: image/jpeg\r\n\r\n'), Buffer.alloc(size, 1), Buffer.from("\r\n--b--\r\n")]);
    const whole = part(200000);
    const head = `POST /photos HTTP/1.1\r\nHost: x\r\nContent-Type: multipart/form-data; boundary=b\r\nX-Frontier-Request: ${id}\r\nContent-Length: ${whole.length}\r\n\r\n`;
    await hangUp(p1, Buffer.concat([Buffer.from(head), whole.subarray(0, 90000)]), 60);
    const up = () => fetch(`http://127.0.0.1:${p1}/photos`, { method: "POST", headers: { "Content-Type": "multipart/form-data; boundary=b", "X-Frontier-Request": id }, body: whole }).then(async (r) => ({ status: r.status, body: await r.json() }));
    const full = await up();
    ok(done === 1 && full.status === 200 && full.body.data.bytes === 200000, "photos cut halfway: the repeat is taken whole", { done, full });
    const twice = await up();
    ok(done === 1 && twice.body.data.bytes === 200000, "photos sent again after that: done once", { done, twice });

    console.log("A restart in between");
    done = 0;
    id = newId();
    await send(p1, "/slow", id, { x: 1 });
    once.forget();
    const after = await send(p1, "/slow", id, { x: 1 });
    ok(done === 1 && after.status === 409 && after.body.code === "check_first", "asks to check instead of doing it twice", { done, after: after.body });

    console.log("The real app");
    const stamp = String(Date.now()).slice(-6);
    const buyer = { full_name: "Once Test", email: `once${stamp}@test.zm`, phone: `0967${stamp}`, password: "Fresh#Pass77", accept_terms: true, terms: true, acceptedTerms: true, accepted_terms: true };
    id = newId();
    await hangUp(p2, rawPost("/api/buyer/auth/register", id, JSON.stringify(buyer), "X-Frontier-Buyer: 1\r\n"), 15);
    const reg = await send(p2, "/api/buyer/auth/register", id, buyer, { "X-Frontier-Buyer": "1" });
    const [[count]] = await pool.query("SELECT COUNT(*) AS n FROM buyers WHERE email = ?", [buyer.email]);
    const cookie = (reg.headers.get("set-cookie") || "").split(";")[0];
    ok([200, 201].includes(reg.status) && Number(count.n) === 1, "an account whose answer was lost: the repeat says it worked (not \"already registered\")", { status: reg.status, body: reg.body, n: count.n });
    const me = await fetch(`http://127.0.0.1:${p2}/api/buyer/auth/me`, { headers: { Cookie: cookie, "X-Frontier-Buyer": "1" } });
    const cut = await send(p2, "/api/buyer/auth/register", id, buyer, { "X-Frontier-Buyer": "1", Cookie: cookie });
    ok(cut.status === 201, "the repeat works when only the answer's cookie had arrived", { status: cut.status, body: cut.body });
    const other2 = await send(p2, "/api/buyer/auth/register", id, buyer, { "X-Frontier-Buyer": "1", Cookie: "frontier.buyer=someone-else" });
    ok(other2.status === 409, "but not for someone signed in as another person", { status: other2.status });
    ok(Boolean(cookie) && me.status === 200, "and the repeat signs them in", { cookie: Boolean(cookie), status: me.status });
    ok(me.headers.get("x-frontier-once") === "1", "answers say that repeating is safe");
    const [rows] = await pool.query("SELECT * FROM request_once ORDER BY created_at DESC LIMIT 1");
    ok(Object.keys(rows[0]).join() === "id,created_at" && /^[0-9a-f]{64}$/.test(rows[0].id), "the database keeps only the id's fingerprint", rows[0]);
  } catch (error) {
    failures += 1;
    console.log("  ERROR", error.stack);
  } finally {
    s1.close();
    s2.close();
    await pool.end().catch(() => {});
    console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
    process.exit(failures ? 1 : 0);
  }
})();
