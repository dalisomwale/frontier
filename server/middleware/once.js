// Lets the app safely send something again when its connection dropped.
//
// A phone that gets no answer can't know whether its order, payment or
// sign-in arrived. The app gives each send its own random id
// (X-Frontier-Request) and repeats it with the same id until it gets an
// answer; here the work is done once:
//   - still being worked on: the repeat waits for that same answer
//   - already answered:      the repeat gets the answer again
//   - only half arrived:     nothing was done, so the repeat does it
// Answers are kept in memory for a few minutes, never in the database (a
// sign-in's answer holds its cookie). The database only remembers which ids
// arrived, for a restart in between: then the person is asked to check
// instead of the work being done twice.
//
// Every /api answer carries X-Frontier-Once, which tells the app that
// repeating is safe here, and that the answer came from this app and not
// from the web server in front of it (a 502 during a restart).
const crypto = require("crypto");
const pool = require("../db");

const KEEP_MS = 15 * 60 * 1000;
const MAX_KEPT = 5000;
const CLEAN_MS = 60 * 60 * 1000;
const ID = /^[A-Za-z0-9-]{16,64}$/;
const UNSURE = "This may already have gone through. Please check before trying again.";

const kept = new Map(); // key -> { print, at, done, finish, answer }
let cleanedAt = 0;

const hash = (...parts) => crypto.createHash("sha256").update(JSON.stringify(parts)).digest("hex");

function trim() {
  const old = Date.now() - KEEP_MS;
  for (const [key, entry] of kept) {
    if (entry.at > old && kept.size <= MAX_KEPT) break;
    kept.delete(key);
  }
}

// False when this id arrived before the server restarted. A database problem
// doesn't stop the request: memory still guards against repeats.
async function claim(key) {
  try {
    if (Date.now() - cleanedAt > CLEAN_MS) {
      cleanedAt = Date.now();
      pool.query("DELETE FROM request_once WHERE created_at < NOW() - INTERVAL 1 DAY").catch(() => {});
    }
    const [result] = await pool.query("INSERT IGNORE INTO request_once (id) VALUES (?)", [key]);
    return result.affectedRows > 0;
  } catch (error) {
    console.error(`Could not note a request id: ${error.message}`);
    return true;
  }
}

const unsure = (res) => res.status(409).json({ success: false, code: "check_first", message: UNSURE });

function replay(req, res, answer) {
  req.resume(); // a repeated upload isn't needed again
  res.status(answer.status);
  for (const [name, value] of Object.entries(answer.headers)) res.setHeader(name, value);
  res.setHeader("X-Frontier-Replayed", "1");
  res.end(answer.body);
}

// The repeat comes from the same person: the same cookies as before, or the
// ones this very answer gave them. (Signing up or in, the start of the answer
// can arrive, with its cookie, before the connection drops.)
function samePerson(entry, answer, cookie) {
  if (entry.cookie === cookie) return true;
  const given = [].concat(answer.headers["Set-Cookie"] || []).map((c) => c.split(";")[0]);
  const has = cookie.split(/;\s*/);
  return given.length > 0 && given.every((c) => has.includes(c));
}

// Keeps a copy of the answer as it is sent.
function record(req, res, key, entry) {
  const chunks = [];
  const add = (chunk, encoding) => {
    if (chunk && typeof chunk !== "function") chunks.push(Buffer.from(chunk, typeof encoding === "string" ? encoding : undefined));
  };
  const lost = () => req.destroyed && !req.complete;
  let released = false;
  const release = async () => {
    if (released || entry.answer) return;
    released = true;
    await pool.query("DELETE FROM request_once WHERE id = ?", [key]).catch(() => {});
    if (kept.get(key) === entry) kept.delete(key);
    entry.finish(null);
  };
  const { write, end } = res;
  res.write = function (chunk, encoding, ...rest) {
    add(chunk, encoding);
    return write.call(this, chunk, encoding, ...rest);
  };
  res.end = function (chunk, encoding, ...rest) {
    add(chunk, encoding);
    const result = end.call(this, chunk, encoding, ...rest);
    if (lost()) release();
    else if (!released && !entry.answer) {
      const headers = {};
      for (const name of ["Content-Type", "Set-Cookie"]) if (res.getHeader(name)) headers[name] = res.getHeader(name);
      entry.answer = { status: res.statusCode, headers, body: Buffer.concat(chunks) };
      entry.finish(entry.answer);
    }
    return result;
  };
  // The connection dropped before all of it (photos) arrived: nothing was done.
  req.on("close", () => { if (lost()) release(); });
}

async function handle(req, res, next, id) {
  const key = hash(id);
  const print = hash(req.method, req.originalUrl, req.body || null);
  const cookie = req.headers.cookie || "";
  for (let entry = kept.get(key); entry; entry = kept.get(key)) {
    if (entry.print !== print) return unsure(res);
    const answer = await entry.done;
    if (!answer) continue;
    return samePerson(entry, answer, cookie) ? replay(req, res, answer) : unsure(res);
  }
  const entry = { print, cookie, at: Date.now() };
  entry.done = new Promise((resolve) => { entry.finish = resolve; });
  kept.set(key, entry);
  trim();
  record(req, res, key, entry);
  if (!(await claim(key))) return unsure(res);
  return next();
}

module.exports = function once(req, res, next) {
  res.setHeader("X-Frontier-Once", "1");
  const id = req.get("X-Frontier-Request");
  if (["GET", "HEAD", "OPTIONS"].includes(req.method) || !ID.test(id || "")) return next();
  return handle(req, res, next, id).catch(next);
};
// For the tests: forget what is in memory, as a restart does.
module.exports.forget = () => kept.clear();
