// Copies the rules the server and website share (password rules, Zambia's
// districts) into the app, so all three always agree. Runs before start and
// builds (package.json "pre" scripts); edit the originals in public/js.
const fs = require("fs");
const path = require("path");

const FILES = ["password-rules.js", "zambia-districts.js"];
const from = path.join(__dirname, "..", "..", "public", "js");
const to = path.join(__dirname, "..", "src", "shared");
fs.mkdirSync(to, { recursive: true });
for (const f of FILES) {
  const src = fs.readFileSync(path.join(from, f), "utf8");
  fs.writeFileSync(path.join(to, f), `// Copied from public/js/${f} by scripts/sync-shared.js: edit that file, not this one.\n${src}`);
}
console.log(`shared: ${FILES.join(", ")}`);
