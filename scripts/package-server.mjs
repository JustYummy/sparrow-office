// SPDX-License-Identifier: AGPL-3.0-only
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL("../", import.meta.url)));
if (process.platform !== "darwin" || process.arch !== "arm64")
  throw Error("仅支持 macOS arm64");
const version = process.argv[2] || "0.1.8";
if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error("版本号格式错误");
const file = "sparrow-office-server-" + version + "-darwin-arm64.tgz";
execFileSync(
  "/usr/bin/tar",
  [
    "-czf",
    file,
    "--exclude=.DS_Store",
    "server",
    "dist/font-cache.js",
    "dist/document.js",
    "dist/office-api.js",
    "src/document.ts",
    "src/office-api.ts",
    "src/font-cache.ts",
    "engine",
    "native",
    "LICENSE",
    "NOTICE.md",
    "NOTICE-upstream.md",
    "sidecar/src",
    "sidecar/Cargo.toml",
  ],
  { env: { ...process.env, COPYFILE_DISABLE: "1" } },
);
const digest = createHash("sha256");
for await (const chunk of createReadStream(file)) digest.update(chunk);
const manifest = { version, file, sha256: digest.digest("hex") };
await writeFile(file + ".json", JSON.stringify(manifest, null, 2) + "\n");
console.log(manifest);
