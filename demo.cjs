const { app } = require("electron");
const { registerOffice } = require("./dist");
const { createWorkspace } = require("./src/home/main.cjs");
registerOffice();
app.setName("Sparrow Office");
const serving = process.argv.includes("--mcp");
if (serving)
  app.setPath(
    "userData",
    require("node:path").join(app.getPath("appData"), "Sparrow Office MCP"),
  );
app.whenReady().then(async () => {
  app.setAboutPanelOptions({
    applicationName: "Sparrow Office",
    applicationVersion: require("./package.json").version,
    credits:
      "基于 Euro-Office Lite、Euro-Office 和 Ascensio System SIA 的 ONLYOFFICE 修改。2026-12-27 · AGPL v3 · 详见包内 LICENSE 和 NOTICE.md。",
  });
  const ws = createWorkspace();
  ws.show();
  if (serving) {
    const i = process.argv.indexOf("--file");
    if (i >= 0 && process.argv[i + 1]) await ws.open(process.argv[i + 1]);
    await require("./src/mcp.cjs").serve(ws);
  }
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
