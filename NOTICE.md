# Sparrow Office Electron · 2026-12-27

Independent modified build. Based on Euro-Office Lite by delmarguillen, Euro-Office and the original ONLYOFFICE software developed by Ascensio System SIA. No affiliation or endorsement. Distributed locally under AGPL v3, without warranty. See LICENSE, the retained per-file notices and native/Resources/licenses.

- https://github.com/delmarguillen/euro-office-lite/tree/78f0ae3b023c4b35fa04daefb92ea0ef4f7de2fa
- https://github.com/Euro-Office/sdkjs/tree/ab0a5cf561f54291d03cb867707edd50ec7c71a5
- https://github.com/Euro-Office/web-apps/tree/53dd1a19a7a9a7dc670545e6a04443b7b8a31ea1
- The original Resources and Frameworks come from the macOS aarch64 DMG at https://github.com/delmarguillen/euro-office-lite/releases/tag/v0.18.18-alpha . Upstream converter sources and notices must be matched to the actual binary before public redistribution. See https://github.com/ONLYOFFICE/core and https://github.com/ONLYOFFICE/sdkjs .

Modifications 2026-12-27: new Electron host, TypeScript API, Rust conversion sidecar, IPC adapter, resource protocol, save queue integration, Chinese locale, explicit ColorPaletteExt dependency, service worker guard, test harness. Engine sources staged with upstream patches, desktop develop scripts, bundled font metadata and generated thumbnails. Third party terms remain applicable.

2026-12-27 · 0.2.0-alpha.1 adds typed selection APIs, JSON tool definitions, guarded editing and local integration tests.
0.3.0-alpha.1 adds an isolated AI panel and four provider adapters.
0.4.0-alpha.1 adds SSE streaming, scoped conversations, read-only document tools, approval-based tool loops and optional Keychain-backed storage.
0.5.0-alpha.1 adds the desktop workspace, local file history, favorites, drag and drop, and assistant draft handoff.
0.6.0-alpha.1 changes engine/index.html, adds a unified document title bar and synchronized Office/AI themes, and adds PDF conversion and a macOS PDFKit print helper.
0.6.0-alpha.2 moves document search to the title bar, balances ribbon spacing and animates the assistant alongside the editor with reduced-motion support.

0.7.0-alpha.1 · 2026-12-27. Standalone editor. Removes the embedded AI application. Adds MCP stdio, a standalone launcher, and conversion to editable OOXML copies for DOC, XLS and PPT. Native office-sidecar is rebuilt from sidecar/src. The legacy fixtures were converted from blank templates with LibreOffice. Original GUI assets and technical writing retain the upstream CC BY-SA 4.0 terms where indicated, https://creativecommons.org/licenses/by-sa/4.0/ . No trademark rights are asserted.

Local update 2026-12-27: support legacy files through the macOS file chooser and validate extensions after selection.

Local modification 2026-12-27. Silent conversion UI, guarded document close and app quit, and unified save failure reporting in engine/bridge.js.

2026-12-27. Added Markdown editor, PDF loading/saving, PDFKit extraction, and extension filters. tests/fixtures/pages.pdf is pdf-five-pages-table.pdf from Euro-Office Lite tests/fixtures (see upstream notices). Markdown vendor licenses are kept in engine/markdown/vendor.

Bundled fonts and copyright notices are listed in native/Resources/licenses/fonts.txt. The included OFL texts apply to these fonts. Sparrow adds Noto Sans CJK SC and Noto Serif CJK SC, a local font index cache and fallback mappings.

2026-12-31. Added independent Node.js local server, browser adapter and download-copy workflow. Original editor notices and licenses apply.

2026-12-31. Added an optional document message channel for host-selected files, reading text, and confirming selection replacements. Web mode uses the shared editor model functions and the local font catalog.

2026-12-31. Adapted the Sparrow Office Electron title bar for embedded documents, including host panel controls and print support.

2026-12-31. Separated editor setup from the standalone title bar and added document actions and state notifications for embedded mode.
