// Keep open editors alive if an MCP host terminates its stdio transport.
const { spawn } = require("node:child_process");
const path = require("node:path");
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const child = spawn(
  require("electron"),
  [path.join(__dirname, "../demo.cjs"), "--mcp", ...process.argv.slice(2)],
  { env, detached: true, stdio: ["pipe", "pipe", "inherit"] },
);
child.on("error", (err) => {
  console.error(err.message);
  process.exit(1);
});
child.on("exit", (code) => process.exit(code ?? 1));
child.stdin.on("error", () => process.exit(1));
process.stdin.pipe(child.stdin);
child.stdout.pipe(process.stdout);
process.stdin.once("end", () => {
  child.stdin.end(() => process.exit(0));
});
