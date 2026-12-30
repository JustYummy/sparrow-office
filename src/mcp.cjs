const { Server } = require("@modelcontextprotocol/sdk/server/index.js");
const {
  StdioServerTransport,
} = require("@modelcontextprotocol/sdk/server/stdio.js");
const {
  ListToolsRequestSchema,
  CallToolRequestSchema,
} = require("@modelcontextprotocol/sdk/types.js");
const { createOfficeTools } = require("../dist");
const { randomUUID } = require("node:crypto");
const { basename } = require("node:path");
const { app } = require("electron");
const ref = {
  documentId: {
    type: "string",
    description: "Opaque handle from list_documents",
  },
};
const definition = (name, description, properties = {}) => ({
  name,
  description,
  inputSchema: {
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  },
});
const edits = ["excel", "word"].flatMap(
  (kind) => createOfficeTools({ kind }).definitions,
);
const tools = [
  definition("list_documents", "List documents in this MCP workspace only."),
  definition(
    "open_document",
    "Show the local file picker. Only the user selects a path.",
  ),
  definition("read_document", "Read text of the selected document.", ref),
  definition(
    "save_document",
    "Persist current document. Call only with user approval.",
    ref,
  ),
  definition(
    "close_document",
    "Close one editor, respecting unsaved changes.",
    ref,
  ),
  ...[...new Map(edits.map((t) => [t.name, t])).values()].map((t) =>
    definition(t.name, t.description, { ...ref, ...t.parameters.properties }),
  ),
];
async function serve(ws) {
  const server = new Server(
    { name: "sparrow-office", version: require("../package.json").version },
    { capabilities: { tools: {} } },
  );
  const ids = new WeakMap();
  function entries() {
    return [...ws.docs.values()]
      .filter((d) => !d.window.isDestroyed())
      .map((d) => {
        if (!ids.has(d)) ids.set(d, randomUUID());
        return [
          d,
          {
            documentId: ids.get(d),
            name: basename(d.file),
            kind: d.api.kind,
            converted: d.file !== d.source,
          },
        ];
      });
  }
  async function invoke(name, args) {
    const spec = tools.find((t) => t.name === name);
    if (
      !spec ||
      Object.keys(args).length !== spec.inputSchema.required.length ||
      spec.inputSchema.required.some((k) => !Object.hasOwn(args, k))
    )
      throw Error("INVALID_ARGUMENTS");
    if (name === "list_documents") return entries().map(([, meta]) => meta);
    if (name === "open_document") {
      const opened = await ws.open();
      return {
        opened,
        documents: entries().map(([, meta]) => meta),
        selected: opened ? ids.get(ws.active()) : null,
      };
    }
    const { documentId, ...input } = args;
    const d = entries().find(([, meta]) => meta.documentId === documentId)?.[0];
    if (!d) throw Error("DOCUMENT_CLOSED");
    if (name === "read_document")
      return { text: await d.api.getDocumentText() };
    if (name === "save_document") {
      await d.save();
      return { saved: true };
    }
    if (name === "close_document") {
      return {closed:await d.close()};
    }
    if(["markdown","pdf"].includes(d.api.kind))throw Error("READ_ONLY_DOCUMENT")
    return createOfficeTools(d.api).execute(name, input);
  }
  let queue = Promise.resolve();
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));
  server.setRequestHandler(CallToolRequestSchema, ({ params }, extra) => {
    const run = async () => {
      try {
        if (extra.signal.aborted) throw Error("CANCELLED");
        const data = await invoke(params.name, params.arguments ?? {});
        return {
          content: [{ type: "text", text: JSON.stringify(data ?? null) }],
        };
      } catch (e) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: /^[A-Z_]+$/.test(e.message)
                ? e.message
                : "OFFICE_OPERATION_FAILED",
            },
          ],
        };
      }
    };
    queue = queue.then(run, run);
    return queue;
  });
  process.stdin.once("end", () => {
    ws.disconnect();
    void server.close();
    if (!ws.docs.size) app.quit();
  });
  await server.connect(new StdioServerTransport());
}
module.exports = { serve };
