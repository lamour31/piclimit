// Build with Node 18+. The generated page has no runtime dependencies.
const fs = require("node:fs");
const path = require("node:path");
const read = file => fs.readFileSync(path.join(__dirname, "src", file), "utf8");
const license = fs.readFileSync(path.join(__dirname, "LICENSE"), "utf8").trim();
const page = read("index.html").replace("<!doctype html>", "<!doctype html>\n<!--\n" + license + "\n-->").replace(/<!-- include ([\w.]+) -->/g, (_, file) => {
  if (file.endsWith(".svg")) return read(file);
  const tag = file.endsWith(".css") ? "style" : "script";
  return "<" + tag + ">\n" + read(file) + "\n</" + tag + ">";
});
fs.writeFileSync(path.join(__dirname, "index.html"), page);
console.log("index.html", Buffer.byteLength(page), "bytes");
