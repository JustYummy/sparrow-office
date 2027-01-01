import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

test("only host-requested writes, acknowledge before marking clean and keep latest snapshot", async () => {
  const messages = [];
  const port = { postMessage: (data) => messages.push(data) };
  const window = { addEventListener: (_, fn) => (window.connect = fn) };
  const parent = {};
  const env = {
    window,
    parent,
    embedded: true,
    setTimeout,
    clearTimeout,
    File,
    dirty: false,
    loadDocument: async () =>
      window.bindEditor(
        {
          document: {
            querySelector: () => ({ style: {} }),
            body: { style: {} },
          },
          async sparrowSave() {
            if (!env.dirty) return;
            await window.writeToHost(new Blob(["changed"]));
            env.dirty = false;
          },
        },
        true,
      ),
  };
  runInNewContext(
    await readFile(new URL("../server/channel.js", import.meta.url), "utf8"),
    env,
  );
  window.connect({ source: parent, data: "sparrow:document:1", ports: [port] });
  const send = (op, id, data = {}) =>
    port.onmessage({ data: { op, id, ...data } });
  assert.equal(messages.pop().hostSave, true);
  await send("open", 1, {
    hostSave: true,
    file: new File(["original"], "test.md"),
  });
  await assert.rejects(window.writeToHost(new Blob()), /桌面顶栏/);
  env.dirty = true;
  const cancel = send("save", 2);
  assert.equal(messages.pop().write, 2);
  await send("written", 2, { error: "取消" });
  await cancel;
  assert.equal(messages.pop().error, "取消");
  assert.ok(env.dirty);
  const saving = send("save", 3);
  assert.equal(await messages.pop().blob.text(), "changed");
  assert.ok(env.dirty);
  await send("written", 3);
  await saving;
  assert.equal(env.dirty, false);
  const copy = send("save", 4, { saveAs: true });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(await messages.pop().blob.text(), "changed");
  await send("written", 4);
  await copy;
  assert.equal(messages.pop().id, 4);
});
