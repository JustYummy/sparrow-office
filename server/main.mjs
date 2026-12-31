// SPDX-License-Identifier: AGPL-3.0-only
import { extract } from "../dist/document.js";
import { inEditor } from "../dist/office-api.js";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createReadStream, promises as fs } from "node:fs";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { basename, extname, join, sep } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const engine = join(root, "engine"),
  bin = join(root, "native/Resources/binaries");
import { createFontCache } from "../dist/font-cache.js";
const loadFonts = createFontCache(bin, join(root, ".font-cache"), tmpdir());
// Only expose opaque font IDs to the editor, never local system paths.
let catalog;
async function fonts() {
  const { script, allowed } = await loadFonts();
  const parsed = JSON.parse(script);
  const paths = new Map();
  parsed.__fonts_files = parsed.__fonts_files.map((path, i) => {
    if (!allowed.has(path)) return path;
    const id = "system-" + i + extname(path);
    paths.set(id, path);
    return id;
  });
  return { paths, script: JSON.stringify(parsed) };
}
function warmFonts() {
  catalog ??= fonts().catch((err) => {
    catalog = undefined;
    throw err;
  });
  return catalog;
}
const secret = () => randomBytes(32).toString("hex");
const token = secret(),
  sessions = new Map(),
  limit = 32 * 1024 * 1024;
const run = promisify(execFile);
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".wasm": "application/wasm",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".gif": "image/gif",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".ico": "image/x-icon",
};
async function serve(res, base, rel, patch = false) {
  const file = await fs.realpath(join(base, rel));
  if (!file.startsWith(base + sep) || !(await fs.stat(file)).isFile())
    return res.writeHead(404).end();
  res.setHeader(
    "Content-Type",
    mime[extname(file)] || "application/octet-stream",
  );
  if (patch) {
    let text = await fs.readFile(file, "utf8");
    if (rel === "bridge.js")
      text = text.replace(
        "'sparrow-office://local/host/'",
        "location.origin + '/host/' + window.officeSession + '/'",
      );
    else
      text = text.replace(
        /<head>/i,
        '<head><script src="/adapter.js"></script><script src="/model.js"></script>',
      );
    if (rel === "index.html")
      text = text
        .replace('<link rel="stylesheet" href="titlebar.css">', "")
        .replace('<script src="titlebar.js"></script>', "");
    return res.end(text);
  }
  createReadStream(file)
    .on("error", () => res.destroy())
    .pipe(res);
}
async function body(req, max) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > max) throw Error("limit");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function drop(id) {
  const s = sessions.get(id);
  if (!s) return;
  sessions.delete(id);
  await fs.rm(s.cwd, { recursive: true, force: true });
}
async function convert(s, op) {
  await run(join(root, "native/office-sidecar"), [op, s.ext], {
    cwd: s.cwd,
    timeout: 120000,
  });
}
async function open(req, name) {
  const ext = extname(name).slice(1).toLowerCase();
  if (
    !["docx", "xlsx", "pptx", "pdf", "md", "markdown"].includes(ext) ||
    name.length > 255 ||
    sessions.size >= 8
  )
    throw Error("invalid");
  const data = await body(req, limit);
  const md = ["md", "markdown"].includes(ext);
  if (md) new TextDecoder("utf8", { fatal: true }).decode(data);
  else if (
    ext === "pdf"
      ? !data.subarray(0, 1024).includes("%PDF-")
      : data.toString("ascii", 0, 2) !== "PK"
  )
    throw Error("format");
  const id = secret(),
    cwd = await fs.mkdtemp(join(tmpdir(), "sparrow-web-"));
  const s = { name, ext, md, cwd, touched: Date.now(), busy: true };
  sessions.set(id, s);
  try {
    await fs.writeFile(join(cwd, "input." + ext), data);
    if (!md) {
      const [fontCatalog] = await Promise.all([
        warmFonts(),
        ext !== "pdf" ? convert(s, "open") : Promise.resolve(),
      ]);
      s.fonts = fontCatalog;
    }
    s.busy = false;
    return { id, name, md };
  } catch (err) {
    await drop(id);
    throw err;
  }
}
async function command(s, cmd, args) {
  const file = join(s.cwd, "Editor.bin");
  switch (cmd) {
    case "pdf_text": {
      if (s.ext !== "pdf") throw Error("type");
      const { stdout } = await run(
        join(root, "native/office-print"),
        [join(s.cwd, "input.pdf"), "--text"],
        { maxBuffer: 2000000, timeout: 30000 },
      );
      return stdout;
    }
    case "open_file":
      return fs.readFile(file, "base64");
    case "open_pdf":
      return fs.readFile(join(s.cwd, "input.pdf"), "base64");
    case "write_editor_bin":
      if (s.md || s.ext === "pdf") throw Error("type");
      await fs.writeFile(file, Buffer.from(args.data, "base64"));
      return "ok";
    case "save_file":
      if (s.md || s.ext === "pdf") throw Error("type");
      await convert(s, "save");
      return fs.readFile(join(s.cwd, "output." + s.ext), "base64");
    case "print_document":
      if (s.md) throw Error("type");
      if (s.ext === "pdf")
        await command(s, "save_pdf", { data: args.pdfChanges });
      else await convert(s, "print");
      return "ok";
    case "print_with_system_dialog":
    case "print_to_printer": {
      const { stdout } = await run(
        join(root, "native/office-print"),
        [join(s.cwd, "preview.pdf"), s.name],
        { timeout: 300000 },
      );
      return stdout.trim();
    }
    case "save_pdf": {
      const data = Buffer.from(args.data, "base64");
      if (s.ext !== "pdf" || !data.subarray(0, 4).equals(Buffer.from("%PDF")))
        throw Error("type");
      await fs.mkdir(join(s.cwd, "changes"), { recursive: true });
      await fs.writeFile(join(s.cwd, "changes/changes0.bin"), data);
      await convert(s, "pdf");
      return fs.readFile(join(s.cwd, "preview.pdf"), "base64");
    }
    default:
      throw Error("command");
  }
}
let origin;
const server = createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; form-action 'none'",
  );
  const reject = (code) => res.writeHead(code).end();
  if ("http://" + req.headers.host !== origin) return reject(403);
  try {
    const url = new URL(req.url, origin),
      p = decodeURIComponent(url.pathname);
    if (req.method === "POST") {
      if (
        req.headers.authorization !== "Bearer " + token ||
        req.headers.origin !== origin
      )
        return reject(403);
      res.setHeader("Content-Type", "application/json");
      if (p === "/open")
        return res.end(
          JSON.stringify(
            await open(req, basename(url.searchParams.get("name") || "")),
          ),
        );
      const id = url.searchParams.get("id"),
        s = sessions.get(id);
      if (!s) return reject(404);
      if (p === "/fonts" && s.fonts)
        return res.end(JSON.stringify(s.fonts.script));
      if (s.busy) return reject(409);
      if (p === "/close") {
        await drop(id);
        return res.end("{}");
      }
      if (p === "/ping") {
        s.touched = Date.now();
        return res.end("{}");
      }
      if (p !== "/command") return reject(404);
      s.busy = true;
      try {
        const { cmd, args } = JSON.parse(
          (await body(req, 64 * 1024 * 1024)).toString(),
        );
        res.end(JSON.stringify(await command(s, cmd, args)));
      } finally {
        s.busy = false;
        s.touched = Date.now();
      }
      return;
    }
    if (req.method !== "GET") return reject(405);
    // Random loopback origins never cache the editor or install a persistent worker.
    if (p === "/web-apps/apps/common/main/lib/util/docserviceworker.js")
      return res.writeHead(200, { "Content-Type": "text/javascript" }).end();
    if (p === "/") return await serve(res, join(root, "server"), "home.html");
    if (p === "/model.js") {
      // Fixed functions shared with the standalone editor. No client-supplied code.
      res.writeHead(200, { "Content-Type": "text/javascript" });
      return res.end(
        "window.officeModel={read: " +
          extract.toString() +
          ",selection: " +
          inEditor.toString() +
          "};",
      );
    }
    if (p === "/channel.js")
      return await serve(res, join(root, "server"), "channel.js");
    if (p === "/adapter.js")
      return await serve(res, join(root, "server"), "adapter.js");
    if (["/LICENSE", "/NOTICE.md", "/NOTICE-upstream.md"].includes(p)) {
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      return res.end(await fs.readFile(join(root, p)));
    }
    if (p.startsWith("/host/")) {
      const [, , id, ...parts] = p.split("/"),
        s = sessions.get(id);
      if (!s) return reject(404);
      const rel = parts.join("/");
      if (rel === "doc-key") return res.end("session");
      if (rel.startsWith("abs/fonts/") && s.fonts?.paths.has(basename(rel))) {
        const path = s.fonts.paths.get(basename(rel));
        res.setHeader("Content-Type", "application/octet-stream");
        return createReadStream(path)
          .on("error", () => res.destroy())
          .pipe(res);
      }
      if (rel.startsWith("abs/fonts/"))
        return await serve(res, join(bin, "fonts"), basename(rel));
      if (rel.startsWith("dictionaries/")) return await serve(res, engine, rel);
      if (rel.startsWith("docmedia/session/")) {
        const media = rel.slice(17).replace(/^media\//, "");
        if (!/\.(png|jpe?g|gif|webp|bmp|emf|wmf)$/i.test(media))
          return reject(404);
        return await serve(res, join(s.cwd, "media"), media);
      }
      return reject(404);
    }
    const rel = p.slice(1);
    return await serve(
      res,
      engine,
      rel,
      ["index.html", "markdown/sparrow.html", "bridge.js"].includes(rel),
    );
  } catch (err) {
    if (!res.headersSent) reject(err.code === "ENOENT" ? 404 : 400);
    else res.destroy();
  }
});
setInterval(() => {
  for (const [id, s] of sessions)
    if (!s.busy && Date.now() - s.touched > 3600000) void drop(id);
}, 60000).unref();
server.listen(0, "127.0.0.1", () => {
  origin = "http://127.0.0.1:" + server.address().port;
  const url = origin + "/#" + token;
  if (process.send) process.send({ url });
  else console.log(url);
  warmFonts().catch(() => {});
});
async function stop() {
  server.close();
  server.closeAllConnections();
  await Promise.all([...sessions.keys()].map(drop));
  process.exit();
}
for (const signal of ["SIGINT", "SIGTERM", "disconnect"])
  process.once(signal, stop);
