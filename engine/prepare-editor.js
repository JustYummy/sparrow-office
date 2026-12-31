(() => {
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const theme = () => (dark.matches ? "theme-night" : "theme-white");
  localStorage.setItem("ui-theme-id", theme());
  // Mark only new-feature tours as dismissed before the editor starts.
  // Leave synchronization, connection, save and validation warnings enabled.
  const tours = {
    cellFormat: "sse-help-tip-cellFormat",
    solver: "sse-help-tip-solver",
    tableTab: "sse-help-tip-table-tab",
    commentFilter: "help-tip-comment-filter",
    chartElements: "help-tip-chart-elements",
    multipageViewStatusbar: "de-help-tip-multipage-view-statusbar",
    multipageViewToolbar: "de-help-tip-multipage-view-toolbar",
    headerFooterTab: "de-help-tip-header-footer-tab",
    signature: "de-help-tip-signature",
    masterTab: "pe-help-tip-master-tab",
    gifPlayback: "pe-help-tip-gif-payback",
    annotRect: "pdfe-help-tip-annot-rect",
    redactTab: "help-tip-redact-tab",
    createLink: "pdfe-help-tip-create-link"
  };
  for (const key of Object.values(tours)) localStorage.setItem(key, "1");
  window.prepareEditor = () => {
    const w = frames.frameEditor,
      D = w.document;
    const tips = w.Common.UI.TooltipManager;
    for (const [step,key] of Object.entries(tours)) {
      w.Common.localStorage.setItem(key, 1);
      tips?.closeTip(step, false, true);
      tips?.removeTip(step);
    }
    const css = D.createElement("style");
    css.textContent =
      "#app-title,#slot-btn-search{display:none!important}" +
      "#toolbar .box-tabs{padding-top:6px!important;box-sizing:content-box!important}";
    // The native title bar replaces #app-title. The engine still includes
    // its height in the inline offset it assigns to the File panel.
    const tabs = D.querySelector("#toolbar .box-tabs");
    const fileMenu = D.getElementById("file-menu-panel");
    if (tabs && fileMenu) {
      css.textContent += `
        #file-menu-panel { top: var(--sp-tabs-end) !important; }
        @media (prefers-reduced-motion: no-preference) {
          #file-menu-panel .panel-menu > .fm-btn { animation: sp-file-enter 165ms cubic-bezier(.2,.75,.25,1); }
          @keyframes sp-file-enter {
            from { opacity: .84; transform: translateX(-5px); }
          }
        }`;
      const alignMenu = () => {
        if (tabs.offsetHeight)
          fileMenu.style.setProperty("--sp-tabs-end", tabs.offsetTop + tabs.offsetHeight + "px");
      };
      alignMenu();
      new w.ResizeObserver(alignMenu).observe(tabs);
    }
    D.head.append(css);
    function sync() {
      w.Common.UI.Themes.setTheme(theme());
      w.dispatchEvent(new w.Event("resize"));
    }
    sync();
    dark.addEventListener("change", sync);
    return D;
  };
})();
