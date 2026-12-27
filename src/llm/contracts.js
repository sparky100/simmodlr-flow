export const LLM_CONTRACT_VERSION = "2026-05-05";

export const LLM_TASKS = Object.freeze({
  NARRATIVE: "narrative",
  COMPARISON: "comparison",
  SENSITIVITY: "sensitivity",
  MODEL_BUILDER: "model_builder",
  SUGGESTION: "suggestion",
  QUERY: "query",
  BATCH_ANALYSIS: "batch_analysis",
  PROPOSE_STUDY: "propose_study",
  PROPOSE_NEXT_STUDY: "propose_next_study",
});

export const LLM_RESPONSE_FORMATS = Object.freeze({
  TEXT: "text",
  JSON: "json",
});

// Features an admin can give their own model (Admin > AI Settings). The ids
// are stored in platform_config 'llm'.featureModels and shared by Flow, Loop and
// Lens, so never rename one. Whole-model building keeps its own setting
// (buildModel). Each prompt kind maps to at most one feature; a kind with no
// feature uses the main model.
export const LLM_FEATURES = Object.freeze([
  { id: "help", label: "Help assistant", kinds: ["help-assistant"] },
  { id: "results", label: "Results write-ups", kinds: ["narrative", "comparison", "sensitivity", "explainResults", "report-recommendations"] },
  { id: "model_description", label: "Model descriptions", kinds: ["model-description"] },
  { id: "run_assistant", label: "Run assistant suggestions", kinds: ["suggestion", "batch_analysis", "plan-refinement"] },
  { id: "ask_model", label: "Questions about a model", kinds: ["query", "model_query"] },
  { id: "study_proposals", label: "Study proposals", kinds: ["propose_study", "propose_next_study"] },
]);

export function featureForKind(kind) {
  return LLM_FEATURES.find(f => f.kinds.includes(kind))?.id;
}

const TASK_SET = new Set(Object.values(LLM_TASKS));
const FORMAT_SET = new Set(Object.values(LLM_RESPONSE_FORMATS));

function normaliseMessages(messages = []) {
  return messages
    .filter(message => message && typeof message === "object")
    .map(message => ({
      role: message.role === "assistant" || message.role === "assistant-confirm"
        ? "assistant"
        : message.role === "system"
          ? "system"
          : "user",
      content: String(message.content || ""),
    }))
    .filter(message => message.content.trim());
}

export function buildLlmRequest({
  kind = LLM_TASKS.NARRATIVE,
  messages = [],
  maxTokens = 450,
  stream = true,
  responseFormat = LLM_RESPONSE_FORMATS.TEXT,
  feature = featureForKind(kind),
} = {}) {
  const task = TASK_SET.has(kind) ? kind : LLM_TASKS.NARRATIVE;
  const format = FORMAT_SET.has(responseFormat) ? responseFormat : LLM_RESPONSE_FORMATS.TEXT;
  const tokenLimit = Math.min(Math.max(Number(maxTokens) || 450, 1), 16000);

  return {
    version: LLM_CONTRACT_VERSION,
    app: "flow",
    kind: task,
    ...(feature ? { feature } : {}),
    messages: normaliseMessages(messages),
    maxTokens: tokenLimit,
    stream: Boolean(stream),
    responseFormat: format,
  };
}
