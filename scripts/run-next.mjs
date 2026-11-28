import { spawn } from "node:child_process";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

// The managed macOS runtime may reject Next's unsigned native SWC binary.
// Use the version-matched WebAssembly package instead, without hard-coded paths.
const wasmEntry = fileURLToPath(import.meta.resolve("@next/swc-wasm-nodejs/wasm.js"));
const nextCli = fileURLToPath(import.meta.resolve("next/dist/bin/next"));
process.env.NEXT_TEST_WASM_DIR = dirname(wasmEntry);

const child = spawn(process.execPath, [nextCli, ...process.argv.slice(2)], { stdio: "inherit", env: process.env });
child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exitCode = code ?? 1;
});
