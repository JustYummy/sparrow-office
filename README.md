# Sparrow Office

独立的 macOS Apple Silicon 编辑器。开发版，包含 Euro-Office Lite、Euro-Office、ONLYOFFICE 组件。按 AGPL-3.0-only 管理修改后的编辑器，第三方素材沿用原有许可。见 LICENSE、NOTICE.md、NOTICE-upstream.md。

## 使用

本地已构建时运行 `npm start`。重新构建需要 Node 22、Rust 和 Xcode 命令行工具，执行 `npm ci`、`npm run build`。无需 AI 应用、密钥或 DocumentServer。测试命令有 `npm test`、`npm run test:home`、`npm run test:legacy`。

仅处理可信文件。DOCX、XLSX、PPTX 的保存写回当前文件。每次选择 DOC、XLS、PPT 时，先用本地 x2t 转换，在同目录创建新版副本。重名时追加编号。原目录需可写。后续请打开副本或最近记录，避免重复转换。未支持二进制原格式回写、密码和宏保真。复杂排版、字体、图表及公式需要复核。

## MCP stdio

将 MCP 客户端的 command 设为 node，args 设为只包含本项目 src/stdio.cjs 绝对路径的数组。使用本地标准输入输出，不监听 TCP。不要把 npm 的运行日志混入协议通道。独立启动可使用 npm start。两个模式是不同会话。

只连接可信客户端。连接的客户端可直接读取、修改、保存或请求关闭本工作区打开的所有文档。客户端负责确认写入。open_document 只弹系统选择器，不接受路径。测试入口可在启动命令后附加 --file 和指定的文件路径。断开连接后，已打开文档保留在编辑器中，手动保存并退出。

- list_documents、open_document 无参数。返回的 documentId 仅对本次打开有效。
- get_selection、read_document、save_document、close_document 均需要 documentId。
- set_style、replace_text、set_values 还需要刚获取的 selectionId 以及 style、text 或 values。通过 tools/list 查看 JSON Schema。写入后重新读取选区。Excel 数组尺寸必须匹配，不接受公式。Word 和演示只替换单行纯文本。
- 仅当指定的客户端主动调用时传输内容。工作台历史仅保存在本机。

## 分发前检查

此包为本地开发快照。尚需核对 x2t 和 PDF 脚本的匹配版本、提供对应源码和构建说明、补齐字体及图标授权、复核法律声明和商标。不包含 AI 主程序或其密钥。没有签名或公证。

## Markdown 与 PDF

通过工作台选择 .md、.markdown 或 .pdf。Markdown 支持 UTF-8 文本、分栏预览和保存，限制 10 MB，保留 BOM 与主要换行方式。预览不执行 HTML，不加载网络资源。PDF 使用内置编辑器，编辑后可保存；签名、表单及加密文件不保证兼容，建议先备份。全文读取针对已保存 PDF 的可提取文字，不含 OCR。测试命令为 npm run test:formats。

## 字体和发布检查

- 随包提供 Carlito、Liberation Mono/Sans/Serif 和简体中文 Noto Sans/Serif CJK SC 常规体。版权声明与 OFL 原文在 `native/Resources/licenses/`。优先使用已安装字体，缺失的常见中文字体由 Noto 替代，替代后的分页和字宽可能变化。
- 打开文档时并行准备字体和转换文件。索引保存在当前用户的 `userData/font-cache/catalog.json`，含本机字体路径，仅供本机使用。应用关闭后可以删除此文件，下次打开会重建。
- 每次打开检查系统及用户字体目录、内置字体和 x2t 的文件状态。无变化时复用内存或磁盘索引。字体增删或更新后，由 x2t 重建完整索引，已打开的窗口需重新打开才能使用新字体。
- 运行 `npm run test:fonts` 验证缓存及打包规则。使用 npm 打包时，prepack 依据 `scripts/fonts.json` 核对文件名和 SHA-256。更换字体时先核对许可和来源，再更新清单。第三方库的文档字体通过 `engine/.npmignore` 排除。直接复制源码目录制作安装包时也需要排除这些目录，另行检查最终产物。

## 独立本机文档服务

在 Apple Silicon Mac 使用 Node.js 22 运行 `npm run server`，浏览器打开终端中包含临时凭证的完整地址。服务只监听随机回环端口，无需 Electron 窗口。不要分享此地址或将端口转发到外网。本服务用于可信本地文件，不具备公网多租户隔离能力。使用 Ctrl+C 停止。

编辑器页面一次处理一个文件，单文件上限 32 MB。保存会请求浏览器下载副本，确认下载完成后再关闭页面。转换目录随会话清理，崩溃或强制退出可能留下临时文件。未提供多人协同、打印及任意路径读写。桌面应用原有启动入口不变。

- `npm run test:server` 检查本机认证、字体目录和 DOCX/XLSX 转换。
- `npm run package:server -- 0.1.4` 生成独立 tgz 和包含 SHA-256 的 JSON。解压后运行 `node server/main.mjs`。打包使用仓库中的 dist/font-cache.js、引擎和 native 目录，变更后应先重新构建。
- 当前构建产物供本地开发验证。对外发布前按上方分发检查清单核对对应源码、字体、原生依赖、商标及许可，并在发布页提供版本一致的源码和构建方法。


### 文档协议 v1

支持嵌入的首页添加 `?desktop=1`。宿主在 iframe 加载后向指定来源发送 `sparrow:document:1` 和一个 MessagePort，编辑器返回 `{ ready: true, hostToolbar: true }`。宿主只在收到就绪消息后发送一次 `{id,op:"open",file}`，其中 file 是用户选择的 File 对象。后续用 `{id,op:"read",scope:"selection"|"document"}` 读取文本。可替换的选区返回一次性 selectionId，用户确认后才发送 `{id,op:"replace",selectionId,text}`。编辑器对比选区快照后决定是否写入。请求响应为 `{id,value}` 或 `{id,error}`。另有 dirty 和 saving 状态通知。服务不需要 Desktop 登录信息。

宿主绘制顶栏并控制侧栏。发送 `{id,op:"action",action}` 执行 save、print、undo、redo、search。编辑器通过 `{controls:{undo,redo,search,searching}}` 通知可用状态和搜索框开关。Markdown 支持 save、print、write、both、read。从 0.1.8 起，支持 hostSave 的宿主在 open 时传 hostSave:true，使用 {id,op:"save",saveAs} 请求保存。收到 {write:id,blob} 后由宿主写入，并回复 {id,op:"written",error?}。独立网页仍下载副本。
