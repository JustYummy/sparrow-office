const { app, BrowserWindow, dialog, Menu, nativeTheme } = require("electron");
const fs = require("node:fs"),
  path = require("node:path");
const office = require("../../dist");
const types = office.officeExtensions;
function createWorkspace() {
  const file = path.join(app.getPath("userData"), "sparrow-workspace.json");
  let state = { entries: [], theme: "system", collapsed: false };
  try {
    const saved = JSON.parse(fs.readFileSync(file, "utf8"));
    if (
      Array.isArray(saved.entries) &&
      ["system", "dark", "light"].includes(saved.theme)
    )
      state = saved;
  } catch {}
  nativeTheme.themeSource = state.theme;
  const docs = new Map();
  let lastOpened,
    mcp = process.argv.includes("--mcp");
  let home,
    opening = false;
  const snapshot = () => ({
    ...state,
    extensions: types,
    mcp,
    opening,
    entries: state.entries.map((entry) => ({
      ...entry,
      active: docs.has(entry.path),
    })),
  });
  function update(save = false) {
    if (save) {
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file + ".tmp", JSON.stringify(state), { mode: 0o600 });
        fs.renameSync(file + ".tmp", file);
      } catch {
        notify("无法保存工作台偏好和最近记录。");
      }
    }
    if (home && !home.isDestroyed())
      home.webContents.send("workspace-state", snapshot());
  }
  function notify(text) {
    if (home && !home.isDestroyed())
      home.webContents.send("workspace-notice", text);
  }
  function show() {
    if (home && !home.isDestroyed()) {
      home.show();
      home.focus();
      return home;
    }
    home = new BrowserWindow({
      title: process.argv.includes("--mcp")
        ? "Sparrow Office · MCP"
        : "Sparrow Office",
      width: 1190,
      height: 790,
      minWidth: 790,
      minHeight: 570,
      titleBarStyle: "hiddenInset",
      trafficLightPosition: { x: 18, y: 19 },
      show: false,
      backgroundColor: nativeTheme.shouldUseDarkColors ? "#212121" : "#ffffff",
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    const current = home,
      wc = home.webContents;
    wc.on("will-navigate", (e) => e.preventDefault());
    wc.setWindowOpenHandler(() => ({ action: "deny" }));
    const contract = require("./contracts.cjs").controller(
      current,
      dialog,
      open,
    );
    wc.ipc.handle("workspace", async (event, action, a = {}) => {
      if (event.senderFrame !== wc.mainFrame) throw Error("Unexpected frame");
      const item = state.entries.find((entry) => entry.path === a.path);
      switch (action) {
        case "get":
          return snapshot();
        case "about":
          app.showAboutPanel();
          return;
        case "launchDesigner":
          return require("./designer.cjs").start(current,a,open);
        case "recommend":
          return require("./recommend.cjs")(a);
        case "reconfigure":
        case "saveStudio":
        case "tryStudio":
        case "template":
        case "generate":
          return contract(action, a);
        case "choose":
          return open(undefined, a.type);
        case "drop":
          return open(a.path);
        case "recent":
          if (item) return open(item.path);
          break;
        case "star":
          if (item) item.star = !item.star;
          break;
        case "remove":
          state.entries = state.entries.filter((e) => e !== item);
          break;
        case "clear":
          state.entries = state.entries.filter((e) => e.star);
          break;
        case "collapse":
          state.collapsed = !state.collapsed;
          break;
        case "theme":
          if (["system", "light", "dark"].includes(a.theme)) {
            state.theme = a.theme;
            nativeTheme.themeSource = a.theme;
          }
          break;
        default:
          throw Error("Unknown command");
      }
      update(true);
    });
    home.once("ready-to-show", () => current.show());
    home.on("closed", () => {
      if (home === current) home = undefined;
    });
    home.loadFile(path.join(__dirname, "index.html"));
    return home;
  }
  async function open(input, type) {
    if (opening) return false;
    opening = true;
    update();
    try {
      let target = input;
      if (!target) {
        target = await office.selectOfficeFile(show(), type);
        if (!target) return false;
      }
      if (
        typeof target !== "string" ||
        !types.includes(path.extname(target).slice(1).toLowerCase())
      )
        throw Error("请选择支持的文档。");
      let actual = await fs.promises.realpath(target);
      if (!(await fs.promises.stat(actual)).isFile())
        throw Error("请选择文件。");
      let doc = docs.get(actual);
      if (!doc) {
        doc = await office.openOffice(actual, { show: false });
        actual = doc.file;
        docs.set(actual, doc);

        doc.window.on("closed", () => {
          docs.delete(actual);
          update();
        });
      }
      const previous = state.entries.find((e) => e.path === actual);
      let count = 0;
      state.entries = [
        { path: actual, star: !!previous?.star, time: Date.now() },
        ...state.entries.filter((e) => e !== previous),
      ].filter((e) => e.star || ++count <= 24);
      update(true);
      doc.window.show();
      doc.window.focus();
      lastOpened = doc;
      return true;
    } catch (e) {
      const reason =
        e.code === "ENOENT"
          ? "找不到文件，可能已移动或删除。"
          : e.message?.startsWith("请选择")
            ? e.message
            : "请检查文件完整性和所在目录的读写权限。";
      if (!home) show();
      notify("无法打开 · " + reason);
      return false;
    } finally {
      opening = false;
      update();
    }
  }
  function installMenu() {
    function command(action) {
      const w = show();
      w.webContents.send("workspace-command", action);
    }
    const docFor = (win) => require("./designer.cjs").designers.get(win) || [...docs.values()].find((d) => d.window === win);
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        {
          label: "Sparrow Office",
          submenu: [
            { role: "about" },
            {
              label: "设置…",
              accelerator: "Cmd+,",
              click: () => command("settings"),
            },
            { type: "separator" },
            { role: "hide" },
            {
              id: "quitOffice",
              label: "退出 Sparrow Office",
              accelerator: "CmdOrCtrl+Q",
              click: () => app.quit(),
            },
          ],
        },
        {
          label: "文件",
          submenu: [
            { label: "工作台", accelerator: "Cmd+1", click: () => show() },
            {
              label: "打开文件…",
              accelerator: "Cmd+O",
              click: (_, win) => (win === home ? command("open") : open()),
            },
            {
              label: "保存",
              accelerator: "Cmd+S",
              click: async (_, win) => {
                try {
                  await docFor(win)?.save();
                } catch (e) {
                  dialog.showErrorBox("保存失败", String(e));
                }
              },
            },
            {
              label: "打印…",
              accelerator: "CmdOrCtrl+P",
              click: (_, win) =>
                docFor(win)?.window.webContents.executeJavaScript(
                  'document.getElementById("sp-print").click()',
                ),
            },
            {
              id: "closeWindow",
              label: "关闭窗口",
              accelerator: "CmdOrCtrl+W",
              click: (_, win) =>
                (win ?? BrowserWindow.getFocusedWindow())?.close(),
            },
          ],
        },
        { role: "editMenu" },
        {
          label: "视图",
          submenu: [
            {
              label: "搜索最近文件",
              accelerator: "Cmd+K",
              click: () => command("search"),
            },
            {
              label: "显示或隐藏工作台侧栏",
              accelerator: "Cmd+Shift+L",
              click: (_, w) => {
                if (w === home) command("collapse");
              },
            },
          ],
        },
        { role: "windowMenu" },
      ]),
    );
  }

  app.on("activate", () => show());
  installMenu();
  return {
    show,
    open,
    docs,
    active: () => lastOpened,
    disconnect: () => {
      mcp = false;
      update();
    },
  };
}
module.exports = { createWorkspace };
