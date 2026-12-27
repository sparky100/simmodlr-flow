import { describe, expect, it } from "vitest";
import {
  LLM_CONTRACT_VERSION,
  LLM_RESPONSE_FORMATS,
  LLM_TASKS,
  buildLlmRequest,
  featureForKind,
  LLM_FEATURES,
} from "../../src/llm/contracts.js";

describe("LLM provider-neutral contract", () => {
  it("builds a narrative request without exposing provider or model choices", () => {
    const request = buildLlmRequest({
      kind: LLM_TASKS.NARRATIVE,
      messages: [
        { role: "system", content: "Analyse results" },
        { role: "user", content: "Explain this run" },
      ],
      maxTokens: 550,
    });

    expect(request).toEqual(expect.objectContaining({
      version: LLM_CONTRACT_VERSION,
      kind: "narrative",
      maxTokens: 550,
      stream: true,
      responseFormat: "text",
    }));
    expect(request).not.toHaveProperty("provider");
    expect(request).not.toHaveProperty("model");
    expect(request.messages).toHaveLength(2);
  });

  it("supports model-builder JSON responses through the same request shape", () => {
    const request = buildLlmRequest({
      kind: LLM_TASKS.MODEL_BUILDER,
      messages: [{ role: "user", content: "Build a post office model" }],
      stream: false,
      responseFormat: LLM_RESPONSE_FORMATS.JSON,
    });

    expect(request.kind).toBe("model_builder");
    expect(request.stream).toBe(false);
    expect(request.responseFormat).toBe("json");
  });

  it("normalises invalid options to safe defaults", () => {
    const request = buildLlmRequest({
      kind: "provider-specific-task",
      responseFormat: "xml",
      maxTokens: "not-a-number",
      messages: [{ role: "tool", content: "hello" }, { role: "user", content: "" }],
    });

    expect(request.kind).toBe(LLM_TASKS.NARRATIVE);
    expect(request.responseFormat).toBe(LLM_RESPONSE_FORMATS.TEXT);
    expect(request.maxTokens).toBe(450);
    expect(request.messages).toEqual([{ role: "user", content: "hello" }]);
  });

  it("tags a request with its feature, from the prompt kind, and leaves model building untagged", () => {
    const msgs = [{ role: "user", content: "hi" }];
    expect(buildLlmRequest({ kind: "help-assistant", messages: msgs }).feature).toBe("help");
    expect(buildLlmRequest({ kind: "explainResults", messages: msgs }).feature).toBe("results");
    expect(buildLlmRequest({ kind: LLM_TASKS.MODEL_BUILDER, messages: msgs })).not.toHaveProperty("feature");
    expect(featureForKind("something-new")).toBeUndefined();
  });

  it("gives every feature a plain label and no prompt kind twice", () => {
    const kinds = LLM_FEATURES.flatMap(f => f.kinds);
    expect(new Set(kinds).size).toBe(kinds.length);
    for (const f of LLM_FEATURES) expect(f.label).toMatch(/^[A-Z][A-Za-z -]+$/);
  });
});
