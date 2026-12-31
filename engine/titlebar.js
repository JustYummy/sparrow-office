(() => {
  const icons = {
    save: "M4 3h13l4 4v14H3V3h1 M8 3v6h8V3 M7 21v-8h10v8",
    print: "M6 9V3h12v6 M6 17H3V9h18v8h-3 M6 14h12v7H6z M17 11.5h1",
    undo: "M9 4 3 10l6 6 M3 10h11a7 7 0 0 1 7 7v2",
    redo: "M15 4l6 6-6 6 M21 10H10a7 7 0 0 0-7 7v2",
    search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6",
  };
  window.installTitlebar = (name) => {
    const D = window.prepareEditor();
    const bar = document.createElement("div");
    bar.id = "sp-bar";
    if (windowControls.mac) bar.className = "mac";
    bar.innerHTML = '<nav></nav><strong></strong><div id="sp-actions"></div>';
    const nav = bar.firstChild,
      title = bar.querySelector("strong"),
      actions = bar.lastChild;
    title.textContent = name;
    title.title = name;
    const status = document.createElement("output");
    let timer;
    function message(text) {
      clearTimeout(timer);
      status.textContent = text;
      timer = setTimeout(() => (status.textContent = ""), 2800);
    }
    function add(id, label, key, run) {
      const b = document.createElement("button");
      b.id = "sp-" + id;
      b.title = label + "  " + (windowControls.mac ? "⌘" : "Ctrl+") + key;
      b.setAttribute("aria-label", label);
      b.innerHTML =
        '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round"><path d="' +
        icons[id] +
        '"/></svg>';
      b.onmousedown = (e) => e.preventDefault();
      b.onclick = async () => {
        try {
          await run();
        } catch (err) {
          message(label + "失败");
          console.error(err);
        }
      };
      (id === "search" ? actions : nav).append(b);
      return b;
    }
    const save = add("save", "保存", "S", async () => {
      save.disabled = true;
      try {
        await window.sparrowSave();
        message("已保存");
      } finally {
        save.disabled = false;
      }
    });
    const print = add("print", "打印", "P", async () => {
      print.disabled = true;
      try {
        await window.AscDesktopEditor.Print();
      } finally {
        print.disabled = false;
      }
    });
    for (const id of ["undo", "redo"]) {
      const original = () => D.querySelector("#slot-btn-dt-" + id + " button");
      const b = add(
        id,
        id === "undo" ? "撤销" : "重做",
        id === "undo" ? "Z" : "⇧Z",
        () => original()?.click(),
      );
      function refresh() {
        const o = original();
        b.disabled = !o || o.disabled || o.classList.contains("disabled");
      }
      refresh();
      new MutationObserver(refresh).observe(D.getElementById("app-title"), {
        attributes: true,
        attributeFilter: ["class", "disabled"],
        childList: true,
        subtree: true,
      });
    }
    nav.append(status);
    const find = () => D.querySelector("#slot-btn-search button");
    const search = add("search", "搜索文档", "F", () => find()?.click());
    function updateSearch() {
      const b = find();
      search.disabled = !b || b.disabled || b.classList.contains("disabled");
      search.setAttribute(
        "aria-pressed",
        String(!!b?.classList.contains("active")),
      );
    }
    updateSearch();
    new MutationObserver(updateSearch).observe(D.querySelector("#toolbar"), {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["class", "disabled"],
    });
    document.body.append(bar);
  };
})();
