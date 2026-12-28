// Smart pattern: turn what the user said into a proposed model, using the same AI path as Describe.
//
// It reuses Describe's instructions (the full schema guide), its message builder, its tidy-up of
// the AI's reply and the model-rule retry loop. What is different: it asks for the smallest
// change, may be told which card the user selected, and never asks the user to confirm in
// words (the preview is the confirmation).

import { callModelBuilder, streamModelBuilder } from "../../../llm/apiClient.js";
import { buildModelBuilderSystemPrompt, buildModelBuilderUserMessage } from "../../../llm/model-builder-prompts.js";
import { unwrapProposedModel, sanitiseRawModel } from "../../editors/AiGeneratedModelPanel.jsx";
import { staffQuestion } from "./smartPatternFit.js";
import { anchorSentence, whichOneQuestion } from "./smartPatternContext.js";
import { validateModel } from "../../../engine/validation.js";
import { applyChangesOnly, CHANGES_ONLY_RULE } from "./smartPatternPatch.js";
import { matchStandardPattern, runStandardPattern } from "./smartPatternRecipes.js";
import { repairPriorityLink } from "./smartPatternRepair.js";

export const SMART_PATTERN_ID = "smart-pattern";
const MAX_MODEL_RETRIES = 2;
const MAX_MISSING_RETRIES = 1;

export const SMART_RULES = [
  "Make the smallest change that does what I ask, inside the model I already have. Do not build a second model beside it, unless I explicitly ask for a separate service or stream (for example a pharmacy with its own arrivals).",
  "If staff or resources I name already exist in the model (same name, or the same thing with a different number or plural), use them: keep their numbers, shifts and breakdowns. Add only what is missing. Leave arrivals, queues and routes alone unless I ask about them.",
  "\"Each service\" or \"every service\" (also all, both, every activity) means all of the services in the model, not just one. If I selected a card, my request is about that card only. If nothing is selected, there are several services or waiting areas and my request names none and does not say each or all, ask which one I mean and give their names.",
  "Keep every other element, name, id and number exactly as it is. Do not rename, reorder or remove anything I did not mention.",
  "If staff need weekly shifts and the model has no epoch, set one that starts on a Monday at 00:00.",
  "You always have the model you need: it is sent with this message, or the message says it is empty. Never ask me to paste, send or show the model, and never use technical words such as JSON, C-events, B-events or schema when you talk to me; speak in plain words about customers, staff, queues and services.",
  "If I name staff needed at a service and the service is run today by something with a different name, do not just create all the named staff: the existing one may be one of them. If I have answered that it is one of them, rename that one (keep its id, count, shifts and breakdowns) and add only the staff still missing; if I said it is someone else, keep it and add all the named staff, so the service needs them all together. If every named staff type already exists, use them and do not ask.",
  "Ask at most one short question, and only when my request truly could mean two different things (for example which of several services I mean, or whether new staff replace the current ones or join them). If a number is missing, assume a sensible one instead and say so in the explanation. Otherwise do not ask me to confirm and just make the change.",
  CHANGES_ONLY_RULE,
].join(" ");

const MODEL_PARTS = ["entityTypes", "stateVariables", "bEvents", "cEvents", "queues"];

/** True when the model has nothing in it yet (the AI is then told so, since there is no model to send). */
export function isEmptyModel(model) {
  return !MODEL_PARTS.some(k => Array.isArray(model?.[k]) && model[k].length);
}

export const EMPTY_MODEL_NOTE =
  "The model is empty: there is nothing to keep and nothing to ask. Build it now, with no questions first, as one complete, working model: arrivals, one waiting area, one service that needs every kind of staff I name together (for staff needed together use the engine's seize-together rule, so the service starts only when all of them are free), and an exit. Use sensible numbers for anything I did not give, and state the numbers you assumed in the explanation.";

const AFFIRMATIVE = /^\s*(yes|yeah|yep|yup|y|ok|okay|sure|fine|go ahead|go on|do it|please do|that'?s fine|sounds good|yes please)\W*$/i;
export const ACCEPT_TEXT =
  "Yes. Use the example or value you suggested. For any other number I haven't given, assume a sensible one and tell me what you assumed. Make the change now: respond with intent \"refine\" and only the new and changed items in proposedModel, and do not ask another question.";

/** A bare "yes" after a question from the assistant means "use your example": spell that out for the AI. */
export function expandReply(text, turns = []) {
  const last = turns[turns.length - 1];
  return last?.role === "assistant" && AFFIRMATIVE.test(String(text || "")) ? ACCEPT_TEXT : text;
}

const TYPE_WORDS = { source: "arrivals", queue: "waiting area", activity: "activity", sink: "exit", container: "container" };

/** A sentence telling the AI which card the user has selected, or "" when nothing is. */
export function anchorNote(anchor) {
  if (!anchor?.label) return "";
  const kind = TYPE_WORDS[anchor.type] || "card";
  return `The user has selected the ${kind} "${anchor.label}" on the diagram. Their request is about it unless they say otherwise.`;
}

const defaultClient = {
  system: () => buildModelBuilderSystemPrompt(),
  stream: (system, messages) => streamModelBuilder(system, messages, { onToken: () => {}, onError: () => {} }),
  call: (system, messages) => callModelBuilder(system, messages, () => {}, () => {}),
};

const wire = (turns = []) =>
  turns.filter(t => t && (t.role === "user" || t.role === "assistant")).slice(-20)
    .map(t => ({ role: t.role, content: t.wireContent ?? t.content }));

const asText = (v) => (Array.isArray(v) ? v.filter(Boolean).join("\n") : (typeof v === "string" ? v : ""));

/**
 * @param {{ model: object, turns?: object[], text: string, anchor?: {type?: string, label?: string}|null, client?: typeof defaultClient }} args
 * @returns {Promise<
 *   | { type: "clarify", question: string }
 *   | { type: "proposal", proposal: object, explanation: string, validation: object }
 *   | { type: "error", message: string }>}
 */
export async function draftSmartChange({ model, turns = [], text, anchor = null, client = defaultClient }) {
  // A request that is just a standard pattern on the selected card runs Add pattern's own code (no AI).
  const standard = matchStandardPattern(text, anchor);
  if (standard) {
    const done = runStandardPattern(model, anchor, standard);
    if (done) return done;
  }
  const system = client.system();
  const note = anchorSentence(model, anchor) || anchorNote(anchor);
  const userText = [expandReply(text, turns), note, isEmptyModel(model) ? EMPTY_MODEL_NOTE : "", SMART_RULES].filter(Boolean).join("\n\n");
  let messages = [...wire(turns), { role: "user", content: buildModelBuilderUserMessage(userText, model) }];

  let response;
  try {
    response = await client.stream(system, messages);
  } catch (err) {
    return { type: "error", message: err?.message || "The AI request failed." };
  }
  if (!response) return { type: "error", message: "The AI didn't answer. Try again." };

  // A question asking for the model or using internal words is never useful to the user: say so once.
  const ASKS_FOR_MODEL = /json|c-?events?|b-?events?|paste (the|your) model|schema/i;
  if (response.intent === "clarify" && ASKS_FOR_MODEL.test(asText(response.questions) || asText(response.explanation))) {
    messages = [...messages,
      { role: "assistant", content: JSON.stringify({ intent: "clarify", questions: response.questions || null }) },
      { role: "user", content: "You already have the model above (or it is empty). Do not ask me for it. Make the change now and respond with intent \"refine\" and only the new and changed items in proposedModel, or ask one plain question about what I want." }];
    try { response = (await client.call(system, messages)) || response; } catch { /* handled below */ }
  }

  if (response.intent === "clarify") {
    const question = asText(response.questions) || asText(response.explanation);
    if (question && !ASKS_FOR_MODEL.test(question)) return { type: "clarify", question };
    if (question) return { type: "error", message: "I couldn't work that out. Try saying it another way, or add a first card to the diagram." };
  }

  // "confirm" asks the user to say yes in words. The preview does that job, so say yes for them.
  if (response.intent === "confirm" && !response.proposedModel) {
    messages = [...messages,
      { role: "assistant", content: JSON.stringify({ intent: "confirm", summary: response.summary || response.explanation || "", proposedModel: null }) },
      { role: "user", content: buildModelBuilderUserMessage("yes, go ahead", model) }];
    try { response = (await client.call(system, messages)) || response; } catch { /* handled below */ }
  }

  for (let i = 0; i < MAX_MISSING_RETRIES && !response.proposedModel; i++) {
    messages = [...messages,
      { role: "assistant", content: JSON.stringify({ intent: response.intent, explanation: response.explanation || null }) },
      { role: "user", content: "Your last reply had no proposedModel. Respond again with the full JSON envelope, intent \"refine\", changesOnly true, and the new and changed items in proposedModel. Do not ask a question: where a number is missing, assume a sensible one and say so in the explanation." }];
    try { response = (await client.call(system, messages)) || response; } catch { break; }
  }
  if (!response.proposedModel) {
    // The AI answered in words but built nothing. Show what it said rather than going quiet.
    const said = asText(response.questions) || asText(response.explanation) || asText(response.summary);
    if (said && !ASKS_FOR_MODEL.test(said)) return { type: "clarify", question: said };
    return { type: "error", message: "I couldn't turn that into a change. Try saying it another way." };
  }

  const built = response.changesOnly ? applyChangesOnly(model, response) : response.proposedModel;
  let proposal = unwrapProposedModel(sanitiseRawModel(built));
  const repairs = [];
  const mend = () => { const r = repairPriorityLink(proposal); proposal = r.model; repairs.push(...r.notes); };
  mend();
  // Before putting new staff in place of whoever runs the service now, ask who that is (once).
  const staffAsk = staffQuestion(model, proposal, turns);
  if (staffAsk) return { type: "clarify", question: staffAsk, asked: "staff" };
  const which = whichOneQuestion({ before: model, after: proposal, text, anchor, turns });
  if (which) return { type: "clarify", question: which.question, asked: which.asked };
  let validation = validateModel(proposal);
  for (let i = 0; i < MAX_MODEL_RETRIES && validation.errors?.length; i++) {
    const detail = validation.errors.map(e => `[${e.code}] ${e.message}`).join("\n");
    const current = JSON.stringify({ entityTypes: proposal.entityTypes, queues: proposal.queues });
    messages = [...messages, { role: "user", content: `Fix these model errors. Return only the items you change, each complete (every field, with its existing id), with changesOnly true:\n\n${detail}\n\nThe customer types and queues as they are now:\n${current}` }];
    let next;
    try { next = await client.call(system, messages); } catch { break; }
    if (!next?.proposedModel) break;
    response = next;
    proposal = unwrapProposedModel(sanitiseRawModel(next.changesOnly ? applyChangesOnly(proposal, next) : next.proposedModel));
    mend();
    validation = validateModel(proposal);
    messages = [...messages, { role: "assistant", content: JSON.stringify({ intent: next.intent, proposedModel: next.proposedModel }) }];
  }
  const explanation = [response.explanation || "", ...repairs].filter(Boolean).join(" ");
  return { type: "proposal", proposal, explanation, validation };
}
