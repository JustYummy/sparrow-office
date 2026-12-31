import { test } from "node:test";
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { readFile } from "node:fs/promises";
import { once } from "node:events";
test("isolated authenticated web sessions and round-trip", async (t) => {
  const child = fork(new URL("../server/main.mjs", import.meta.url));
  t.after(() => child.kill());
  const [{ url }] = await once(child, "message");
  const { origin, hash } = new URL(url);
  const headers = { origin, Authorization: "Bearer " + hash.slice(1) };
  const post = (path, body) =>
    fetch(origin + path, { method: "POST", body, headers });
  assert.equal((await fetch(origin + "/open", { method: "POST" })).status, 403);
  assert.equal(
    (
      await fetch(origin + "/open", {
        method: "POST",
        headers: { ...headers, origin: "https://example.com" },
      })
    ).status,
    403,
  );
  assert.match(
    await (await fetch(origin + "/index.html")).text(),
    /adapter.js/,
  );
  for (const query of ["", "?desktop=1"]) {
    const editor = await (await fetch(origin + "/index.html" + query)).text();
    assert.doesNotMatch(editor, /titlebar\.(css|js)/);
    assert.match(editor, /prepare-editor\.js/);
  }
  assert.equal((await fetch(origin + "/native/office-sidecar")).status, 404);
  assert.equal((await post("/open?name=illegal.exe", "xx")).status, 400);
  for (const ext of ["docx", "xlsx"]) {
    const data = await readFile(
      new URL("fixtures/sample." + ext, import.meta.url),
    );
    const result = await post("/open?name=test." + ext, data);
    assert.equal(result.status, 200);
    const { id } = await result.json();
    const fonts = JSON.parse(await (await post("/fonts?id=" + id)).json());
    assert.ok(fonts.__fonts_files.every((name) => !name.includes("/")));
    assert.ok(fonts.__fonts_infos.some((row) => row[0] === "Noto Sans CJK SC"));
    const rpc = (cmd, args = {}) =>
      post("/command?id=" + id, JSON.stringify({ cmd, args }));
    const bin = await (await rpc("open_file")).json();
    assert.ok(bin.length > 100);
    assert.equal((await rpc("write_editor_bin", { data: bin })).status, 200);
    assert.equal(await (await rpc("print_document")).json(), "ok");
    const saved = await (await rpc("save_file")).json();
    assert.equal(Buffer.from(saved, "base64").subarray(0, 2).toString(), "PK");
    assert.equal((await rpc("exec")).status, 400);
    assert.equal((await post("/close?id=" + id)).status, 200);
    assert.equal((await rpc("open_file")).status, 404);
  }
});
