// Opens the app on Alex's fake vault, in a fresh temporary folder: npm run build && node demo/serve.mjs [port]
// The real vault and the real Claude conversations of this computer are never read.
import { execFileSync, spawn } from "node:child_process"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "orrery-alex-")), vault = path.join(tmp, "vault"), none = path.join(tmp, "no-conversations"); fs.mkdirSync(none);
execFileSync(process.execPath, [path.join(here, "make-alex.mjs"), vault, new Date().toISOString().slice(0, 10)], { stdio: "inherit" });
spawn(process.execPath, [path.join(here, "../dist/cli.cjs"), "serve", "--vault", vault, "--port", process.argv[2] || "4799"], { stdio: "inherit", env: { ...process.env, ORRERY_VAULT: vault, ORRERY_CLAUDE_DIR: none } });
