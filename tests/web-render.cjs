const { app, BrowserWindow } = require("electron");
const { fork } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
app.setPath(
  "userData",
  fs.mkdtempSync(path.join(app.getPath("temp"), "office-ui-test-")),
);
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
app
  .whenReady()
  .then(async () => {
    const child = fork(path.resolve(__dirname, "../server/main.mjs"), [], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
    });
    try {
      const [{ url }] = await once(child, "message");
      const win = new BrowserWindow({
        show: false,
        webPreferences: { backgroundThrottling: false },
      });
      const wc = win.webContents;
      wc.on("console-message", (_, d) => {
        if (d.level === "error") console.log(d.message?.slice(0, 165));
      });
      await win.loadURL(url);
      const sample = fs.readFileSync(
        path.resolve(__dirname, "fixtures/sample.docx"),
        "base64",
      );
      await wc.executeJavaScript(
        `(async()=>{const transfer=new DataTransfer();transfer.items.add(new File([Uint8Array.from(atob('${sample}'),c=>c.charCodeAt(0))],'test.docx'));const el=document.querySelector('#file');el.files=transfer.files;await el.onchange({target:el})})()`,
      );
      for (let n = 0; n < 45; n++) {
        await sleep(1000);
        const ready = await wc.executeJavaScript(
          `(()=>{try{return !!document.querySelector('iframe').contentWindow._getEditor().ew.AscBuilder.Word.Api.GetDocument().GetText()}catch{return false}})()`,
        );
        if (ready) {
          console.log("DOCX loaded");
          return;
        }
        if (n % 5 === 0)
          console.log(
            await wc.executeJavaScript(
              "document.querySelector('#status').textContent",
            ),
          );
      }
      throw Error("Document not loaded");
    } finally {
      child.kill();
    }
  })
  .then(
    () => app.exit(0),
    (e) => {
      console.error(e);
      app.exit(1);
    },
  );
