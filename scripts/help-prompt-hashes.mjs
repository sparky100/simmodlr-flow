// Prints the SHA-256 of each app's Help system prompt, as llm-proxy checks it
// (supabase/functions/llm-proxy/helpPromptHashes.ts). Run it from this repo
// after changing a Help prompt or a guide that feeds it, then add the new
// hash to that file. Keep older hashes while older app builds are still live.
//
//   node scripts/help-prompt-hashes.mjs [--loop ../sd-studio] [--lens ../lens]
//
// Flow's prompt is always checked. Loop and Lens are checked when their
// repos are given (Vite loads their prompt modules from here).
import { createServer } from "vite";
import { createHash } from "node:crypto";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf(`--${name}`); return i >= 0 ? resolve(args[i + 1]) : null; };

// Vite loads each prompt module (it understands the `?raw` guide imports).
const server = await createServer({
  root: resolve(here, ".."), configFile: false, appType: "custom", logLevel: "silent",
  server: { middlewareMode: true, fs: { strict: false } },
});

async function promptHash(file) {
  const mod = await server.ssrLoadModule(file);
  const text = mod.buildHelpAssistantSystemPrompt();
  return createHash("sha256").update(text, "utf8").digest("hex");
}

const targets = [["flow", resolve(here, "../src/llm/help-assistant-prompt.js")]];
if (opt("loop")) targets.push(["loop", join(opt("loop"), "src/llm/helpAssistant.js")]);
if (opt("lens")) targets.push(["lens", join(opt("lens"), "src/llm/helpAssistant.js")]);
for (const [app, file] of targets) console.log(`${app}  ${await promptHash(file)}`);
await server.close();
