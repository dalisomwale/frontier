#!/usr/bin/env node
// "We didn't get an answer from Frontier": the three ways that has happened.
//   1. The phone app's photos never left the phone (Expo's fetch can't send a
//      file given by its address). Runs the app's own mobile/src/lib/api.ts
//      with React Native's FormData; needs `npm install` in mobile/.
//   2. Many people sending at once used up every database connection.
//   3. A route failing outside its try block was never answered.
//
//   DB_HOST=127.0.0.1 DB_USER=... DB_PASSWORD=... DB_NAME=frontier_test npm run test:uploads
const fs = require("fs");
const os = require("os");
const path = require("path");
const Module = require("module");
const { pathToFileURL, fileURLToPath } = require("url");

if (!/_test$/.test(process.env.DB_NAME || "")) {
  console.error('Refusing to run: DB_NAME must end in "_test" (this test adds and changes data).');
  process.exit(1);
}
Object.assign(process.env, { NODE_ENV: "test", SESSION_SECRET: process.env.SESSION_SECRET || "test-only-session-secret-0123456789-abcdef", APP_URL: "http://localhost", SMTP_HOST: "", ROUTING_PROVIDER: "" });

const root = path.join(__dirname, "..");
const sharp = require("sharp");
const app = require("../server/server");
const pool = require("../server/db");

let failures = 0;
const ok = (cond, msg, extra) => {
  if (!cond) failures += 1;
  console.log(`  ${cond ? "PASS" : "FAIL"} ${msg}${cond || extra === undefined ? "" : ` -> ${JSON.stringify(extra).slice(0, 400)}`}`);
};
const stamp = String(Date.now()).slice(-6);
const driver = (n) => ({
  kind: "individual", name: `Upload Driver ${n}`, phone: `09${50 + (n % 10)}${String(Number(stamp) + n).padStart(6, "0").slice(-6)}`, email: `up${stamp}n${n}@test.zm`,
  password: "Fresh#Pass77", confirm_password: "Fresh#Pass77", accept_terms: "1", province: "Lusaka", district: "Chilanga", address: "Plot 1, Kafue Road",
  preferred_coverage_km: "100", base_lat: "-15.55", base_lng: "28.27", vehicles: JSON.stringify([{ vehicle_type: "Toyota Dyna", registration: `UP${stamp} ${n}`, size_class: "medium" }]),
});

// The app's api.ts as it runs on a phone.
function phoneApp(base) {
  const mobile = path.join(root, "mobile");
  const modules = path.join(mobile, "node_modules");
  if (!fs.existsSync(path.join(modules, "typescript"))) return null;
  const ts = require(path.join(modules, "typescript"));
  const compile = (file, stubs = {}, edit = (s) => s) => {
    const m = new Module(file);
    m.require = (name) => (name in stubs ? stubs[name] : require(name));
    m._compile(ts.transpileModule(edit(fs.readFileSync(file, "utf8")), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, `${file}.js`);
    return m.exports;
  };
  const FormData = compile(path.join(modules, "react-native/Libraries/Network/FormData.js")
    , {}, (s) => s.replace(/^.*@flow.*$/m, "").replace(/^import .*$/gm, "").replace(/^type [\s\S]*?;$/gm, "").replace(/^export type [\s\S]*?;$/gm, "")).default;
  const { convertFormDataAsync } = compile(path.join(modules, "expo/src/winter/fetch/convertFormData.ts"), { "../../utils/blobUtils": {} });
  let cookie = "";
  const keep = (res) => { const c = res.headers.getSetCookie().map((x) => x.split(";")[0]).join("; "); if (c) cookie = c; };
  // Expo's fetch: turns a form into bytes itself.
  const expoFetch = async (url, init) => {
    if (init.body instanceof FormData) await convertFormDataAsync(init.body);
    const res = await fetch(url, { ...init, headers: { ...init.headers, Cookie: cookie } });
    keep(res);
    return res;
  };
  // React Native's XMLHttpRequest: the phone reads each file by its address.
  class XHR {
    open(method, url) { Object.assign(this, { method, url, h: {} }); }
    setRequestHeader(k, v) { this.h[k] = v; }
    getResponseHeader(k) { return this.res.headers.get(k); }
    abort() { if (this.onabort) this.onabort(); }
    async send(body) {
      try {
        const chunks = [];
        for (const part of body.getParts()) {
          chunks.push(Buffer.from(`--phone\r\n${Object.entries(part.headers).map(([k, v]) => `${k}: ${v}\r\n`).join("")}\r\n`));
          chunks.push(part.uri ? fs.readFileSync(fileURLToPath(part.uri)) : Buffer.from(part.string), Buffer.from("\r\n"));
        }
        chunks.push(Buffer.from("--phone--\r\n"));
        this.res = await fetch(this.url, { method: this.method, headers: { ...this.h, Cookie: cookie, "Content-Type": "multipart/form-data; boundary=phone" }, body: Buffer.concat(chunks) });
        keep(this.res);
        this.status = this.res.status;
        this.responseText = await this.res.text();
        this.onload();
      } catch (error) {
        this.onerror(error);
      }
    }
  }
  process.env.EXPO_PUBLIC_API_URL = base;
  const file = path.join(mobile, "src/lib/api.ts");
  const m = new Module(file);
  m.require = (name) => (name === "react-native" ? { Platform: { OS: "android" } } : require(name));
  const js = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  m._compile(`module.exports = (fetch, XMLHttpRequest, FormData) => { const exports = {}; ${js}\nreturn exports; };`, `${file}.js`);
  return { ...m.exports(expoFetch, XHR, FormData), FormData };
}

(async () => {
  const express = require("express");
  const broken = express();
  broken.get("/late", async () => { await null; throw new Error("outside try"); });
  broken.use((err, req, res, next) => res.status(500).json({ message: err.message })); // eslint-disable-line no-unused-vars
  const s1 = app.listen(0);
  const s2 = broken.listen(0);
  await Promise.all([s1, s2].map((s) => new Promise((r) => (s.listening ? r() : s.once("listening", r)))));
  const base = `http://127.0.0.1:${s1.address().port}`;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "frontier-uploads-"));
  try {
    const jpeg = await sharp({ create: { width: 1200, height: 900, channels: 3, background: "#486" } }).jpeg().toBuffer();
    const photo = path.join(tmp, "photo.jpg");
    fs.writeFileSync(photo, jpeg);

    console.log("The phone app");
    const phone = phoneApp(base);
    if (!phone) console.log("  SKIPPED: run npm install in mobile/ first");
    else {
      const form = new phone.FormData();
      const f = driver(0);
      Object.entries(f).forEach(([k, v]) => form.append(k, v));
      const pic = { uri: pathToFileURL(photo).href, name: "photo.jpg", mimeType: "image/jpeg" };
      for (const type of ["nrc", "drivers_licence"]) {
        await phone.appendFile(form, "documents", pic);
        form.append("doc_types", type);
        form.append("doc_owner", "");
      }
      await phone.appendFile(form, "photos", pic);
      const out = await phone.api("transport", "/api/transport/auth/register", { body: form, form: true }).catch((e) => ({ error: e.message, errors: e.errors }));
      ok(out.data && out.data.name === f.name, "a driver signs up with photos of their vehicle, NRC and licence", out);
      const me = await phone.api("transport", "/api/transport/auth/me").catch((e) => ({ error: e.message }));
      ok(me.data && me.data.email === f.email, "and is signed in for what the app asks next", me);
    }

    console.log("Many at once");
    const register = (n) => {
      const form = new FormData();
      Object.entries(driver(n)).forEach(([k, v]) => form.append(k, v));
      for (const type of ["nrc", "drivers_licence"]) {
        form.append("documents", new Blob([jpeg], { type: "image/jpeg" }), `${type}.jpg`);
        form.append("doc_types", type);
        form.append("doc_owner", "");
      }
      return fetch(`${base}/api/transport/auth/register`, { method: "POST", body: form, headers: { "X-Frontier-Transport": "1" }, signal: AbortSignal.timeout(60000) }).then((r) => r.status, (e) => e.name);
    };
    const many = await Promise.all(Array.from({ length: 45 }, (_, i) => register(i + 1)));
    ok(many.every((s) => s === 201), "45 drivers signing up at the same moment all get an answer", many);
    const health = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(5000) }).then((r) => r.status, (e) => e.name);
    ok(health === 200, "and the site still answers afterwards", health);

    console.log("Failures");
    const late = await fetch(`http://127.0.0.1:${s2.address().port}/late`, { signal: AbortSignal.timeout(3000) }).then((r) => r.status, (e) => e.name);
    ok(late === 500, "a route that fails outside its try block is still answered", late);
    const half = await fetch(`${base}/api/transport/auth/register`, { method: "POST", headers: { "X-Frontier-Transport": "1", "Content-Type": "multipart/form-data; boundary=b" }, body: '--b\r\nContent-Disposition: form-data; name="name"\r\n\r\nHalf' }).then(async (r) => ({ status: r.status, body: await r.json() }));
    ok(half.status === 400 && /arrive completely/.test(half.body.message), "an upload cut short says so", half);
  } catch (error) {
    failures += 1;
    console.log("  ERROR", error.stack);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
    s1.close();
    s2.close();
    await pool.end().catch(() => {});
    console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
    process.exit(failures ? 1 : 0);
  }
})();
