// SPDX-License-Identifier: AGPL-3.0-only
// The embedding host supplies a single File. This channel never accepts file
// paths, JavaScript or unrestricted commands.
if (embedded) {
  let port,
    opened = false,
    selection;
  let execute, snapshot, transaction, acknowledgement;
  async function saveToHost(id, saveAs) {
    if (transaction) throw Error("正在保存");
    transaction = { id, written: false };
    try {
      await execute("save");
      // An unchanged editor can skip serialization. Save As still needs a copy.
      if (!transaction.written && dirty) throw Error("编辑器未返回修改内容");
      if (!transaction.written && saveAs) await window.writeToHost(snapshot);
    } finally {
      transaction = undefined;
    }
  }
  async function writeToHost(blob) {
    if (!transaction || acknowledgement || transaction.written)
      throw Error("请使用桌面顶栏保存");
    const request = transaction;
    request.written = true;
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        acknowledgement = undefined;
        reject(Error("桌面保存超时"));
      }, 420000);
      acknowledgement = (error) => {
        clearTimeout(timeout);
        acknowledgement = undefined;
        if (error) reject(Error(error));
        else resolve();
      };
      port.postMessage({ write: request.id, blob });
    });
    snapshot = blob;
  }
  window.bindEditor = (w, md) => {
    if (md) {
      const doc = w.document;
      doc.querySelector("header").style.display = "none";
      doc.body.style.gridTemplateRows = "minmax(0, 1fr) 29px";
      execute = (action) => {
        if (action === "save") return w.sparrowSave();
        if (action === "print") return doc.getElementById("sp-print").onclick();
        if (["write", "both", "read"].includes(action))
          return doc.querySelector('[data-mode="' + action + '"]').click();
        throw Error("不支持此操作");
      };
      return;
    }
    const doc = w.prepareEditor();
    const button = (action) =>
      doc.querySelector(
        action === "search"
          ? "#slot-btn-search button"
          : "#slot-btn-dt-" + action + " button",
      );
    const enabled = (el) =>
      !!el && !el.disabled && !el.classList.contains("disabled");
    let last;
    function refresh() {
      const search = button("search");
      const controls = {
        undo: enabled(button("undo")),
        redo: enabled(button("redo")),
        search: enabled(search),
        searching: !!search?.classList.contains("active"),
      };
      const key = JSON.stringify(controls);
      if (key !== last) port.postMessage({ controls });
      last = key;
    }
    const observer = new MutationObserver(refresh);
    for (const node of doc.querySelectorAll("#app-title, #toolbar"))
      observer.observe(node, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["disabled", "class"],
      });
    refresh();
    execute = (action) => {
      if (action === "save") return w.sparrowSave();
      if (action === "print") return w.AscDesktopEditor.Print();
      if (["search", "undo", "redo"].includes(action)) {
        const el = button(action);
        if (enabled(el)) return el.click();
      }
      throw Error("操作不可用");
    };
  };
  const source = () => frame.contentWindow.document.getElementById("source");
  const kind = () =>
    ({ docx: "word", pptx: "powerpoint", xlsx: "excel", pdf: "pdf" })[
      current.name.split(".").pop().toLowerCase()
    ];
  async function read(scope) {
    selection = undefined;
    if (!current || !frame || !opened) throw Error("文档尚未加载");
    const w = frame.contentWindow;
    if (scope === "document") {
      if (current.md) return { text: source().value };
      if (kind() === "pdf")
        return {
          text: await request("/command", JSON.stringify({ cmd: "pdf_text" })),
        };
      const doc = w.officeModel.read(kind());
      if (doc.error) throw Error(doc.error);
      return { text: doc.content };
    }
    if (scope !== "selection" || kind() === "pdf")
      throw Error("请选择全文或直接提问");
    let before,
      text,
      editable = true;
    if (current.md) {
      const el = source();
      before = {
        start: el.selectionStart,
        end: el.selectionEnd,
        value: el.value,
      };
      text = el.value.slice(before.start, before.end);
    } else {
      before = await w.officeModel.selection(kind(), { op: "read" });
      if (kind() === "excel") {
        text = before.values.map((row) => row.join("\t")).join("\n");
        editable =
          before.values.length === 1 &&
          before.values[0].length === 1 &&
          !before.formulas[0][0];
      } else {
        text = before.text;
        editable = !/[\n\r]/.test(text);
      }
    }
    if (!text.trim()) throw Error("请先选中有文字的内容");
    if (editable) selection = { id: crypto.randomUUID(), before };
    return { text, selectionId: selection?.id };
  }
  async function replace({ selectionId, text }) {
    if (!selection || selection.id !== selectionId)
      throw Error("选区已失效，请重新提问");
    const { before } = selection;
    selection = undefined;
    if (typeof text !== "string" || !text.trim() || text.length > 10000)
      throw Error("替换文字无效或过长");
    if (current.md) {
      const el = source();
      if (
        el.value !== before.value ||
        el.selectionStart !== before.start ||
        el.selectionEnd !== before.end
      )
        throw Error("STALE_SELECTION");
      el.setRangeText(text, before.start, before.end, "select");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }
    if (/[\x00-\x1f]/.test(text)) throw Error("仅支持单行文本替换");
    const excel = kind() === "excel";
    if (excel && /^\s*[=+@-]/.test(text)) throw Error("仅支持普通文本单元格");
    await frame.contentWindow.officeModel.selection(
      kind(),
      excel ? { op: "values", values: [[text]] } : { op: "text", text },
      JSON.stringify(before),
    );
  }
  window.addEventListener("message", (event) => {
    if (
      port ||
      event.source !== parent ||
      event.data !== "sparrow:document:1" ||
      !event.ports[0]
    )
      return;
    port = event.ports[0];
    window.notifyDocument = (data) => port.postMessage(data);
    port.onmessage = async ({ data }) => {
      const { id, op } = data;
      try {
        let value;
        if (op === "open" && !opened && data.file instanceof File) {
          opened = true;
          if (data.hostSave === true) {
            snapshot = data.file;
            window.writeToHost = writeToHost;
          }
          await loadDocument(data.file);
        } else if (op === "written") {
          if (transaction?.id === id) acknowledgement?.(data.error);
          return;
        } else if (op === "save" && execute && window.writeToHost) {
          await saveToHost(id, data.saveAs);
        } else if (op === "action" && execute) await execute(data.action);
        else if (op === "read") value = await read(data.scope);
        else if (op === "replace") await replace(data);
        else throw Error("不支持此操作");
        port.postMessage({ id, value });
      } catch (e) {
        port.postMessage({ id, error: e.message || "文档操作失败" });
      }
    };
    port.postMessage({ ready: true, hostToolbar: true, hostSave: true });
  });
}
