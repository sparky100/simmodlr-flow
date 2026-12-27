// llm-proxy only treats a request as free Help when its system prompt matches a
// hash in supabase/functions/llm-proxy/helpPromptHashes.ts. If this fails, Flow's
// Help prompt (or help-reference.md behind it) changed: run
//   node scripts/help-prompt-hashes.mjs
// and ADD the new hash to that file (keep the old one while old builds are live).
import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { buildHelpAssistantSystemPrompt } from "../../src/llm/help-assistant-prompt.js";

describe("Help prompt hash known to llm-proxy", () => {
  it("lists the hash of Flow's current Help system prompt", () => {
    const hash = createHash("sha256").update(buildHelpAssistantSystemPrompt().replace(/\r\n/g, "\n"), "utf8").digest("hex");
    const file = readFileSync(new URL("../../supabase/functions/llm-proxy/helpPromptHashes.ts", import.meta.url), "utf8");
    expect(file).toContain(`"${hash}": "flow"`);
  });
});
