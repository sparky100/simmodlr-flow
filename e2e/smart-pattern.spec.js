// E2E-SMART-PATTERN: the whole Smart pattern journey in a real browser, with the AI's replies stubbed:
// open Draw, ask, answer the question with a bare "Yes", see the draft, Apply, save, Undo.
// Run at desktop and phone size, on an empty model and on a model that already has content.
// Unit tests missed two bugs here (a model that looked "changed" while the AI worked, and a silent
// "Yes"), so this walks the real screens with the real save path.
import { setTimeout as sleep } from "node:timers/promises";
import { test, expect } from "@playwright/test";
import { cleanup, getService, makeAccount, openSavedModel, openTemplate, signIn } from "./support/app.js";

const EMPTY = { entityTypes: [], stateVariables: [], bEvents: [], cEvents: [], queues: [] };

// A clinic where each service needs two kinds of staff together, in the engine's own words, as the AI would return it.
function clinic() {
  return {"entityTypes":[{"id":"pat_customer","name":"Customer","role":"customer","attrDefs":[]},{"id":"pat_sq_server","name":"Server","role":"server","count":1,"attrDefs":[]},{"id":"et_doctor","name":"Doctor","role":"server","count":1,"attrDefs":[]}],"stateVariables":[],"queues":[{"id":"pat_sq_queue","name":"Service Queue","customerType":"Customer","discipline":"FIFO"}],"bEvents":[{"id":"pat_sq_arrive","name":"Customer Arrival","scheduledTime":"0","effect":["ARRIVE(Customer, Service Queue)"],"schedules":[{"eventId":"pat_sq_arrive","dist":"Exponential","distParams":{"mean":"5"}}]},{"id":"pat_sq_done","name":"Service Complete","scheduledTime":"9999","effect":["COMPLETE()"],"schedules":[]}],"cEvents":[{"id":"pat_sq_serve","name":"Service","priority":1,"condition":"queue(Service Queue).length > 0 AND idle(Server).count > 0 AND idle(Doctor).count > 0","effect":["COSEIZE(Service Queue, Server, Doctor)"],"cSchedules":[{"eventId":"pat_sq_done","dist":"Exponential","distParams":{"mean":"4"},"useEntityCtx":true}]}],"sections":[{"id":"sec_single_queue_service","name":"Single queue service","color":"#4A90D9","description":"Customers arrive, wait in one line and are served by one server","memberIds":["pat_sq_queue","pat_sq_server","pat_sq_arrive","pat_sq_done","pat_sq_serve"]}]};
}

const QUESTION = "How often do customers arrive on average (for example, one every 10 minutes)?";

async function stubAi(page, seen) {
  let call = 0;
  await page.route("**/functions/v1/llm-proxy**", async route => {
    const request = route.request();
    const cors = { "access-control-allow-origin": "*" };
    if (request.method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: { ...cors, "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
    }
    const body = JSON.parse(request.postData() || "{}");
    if (body.kind !== "model_builder") {
      // Background narrative requests get a harmless answer so they never use the scripted ones.
      return route.fulfill({ status: 200, headers: { ...cors, "content-type": "text/event-stream" }, body: 'data: {"text":"Background AI stub."}\n\ndata: [DONE]\n\n' });
    }
    const lastMessage = body.messages[body.messages.length - 1].content;
    seen.push(lastMessage);
    call += 1;
    const answer = call === 1
      ? { intent: "clarify", questions: [QUESTION] }
      : { intent: "refine", explanation: "I built a clinic where a nurse and a doctor see each customer together.", proposedModel: { ...clinicOnTopOf(lastMessage) } };
    // Slow enough that anything the app does in the background (stats, layout, saves) lands mid-wait.
    await sleep(call === 1 ? 300 : 2500);
    if (body.stream) {
      return route.fulfill({ status: 200, headers: { ...cors, "content-type": "text/event-stream" }, body: `data: ${JSON.stringify({ text: JSON.stringify(answer) })}\n\ndata: [DONE]\n\n` });
    }
    return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(answer) });
  });
}

// If the message carries the current model, keep it and add a doctor; if it says the model is empty, build the clinic.
function clinicOnTopOf(message) {
  const marker = "Current model (refine this, do not replace unless asked):\n";
  const at = message.indexOf(marker);
  if (at === -1) return clinic();
  const current = JSON.parse(message.slice(at + marker.length));
  current.entityTypes.push({ id: "et_doctor", name: "Doctor", role: "server", count: 1, attrDefs: [] });
  return current;
}

async function savedModel(service, ownerId, name) {
  const { data, error } = await service.from("des_models").select("id, model_json").eq("owner_id", ownerId).eq("name", name).limit(1);
  if (error) throw new Error(error.message);
  return data?.[0] || null;
}

const sizes = [
  { label: "desktop", viewport: { width: 1280, height: 900 }, phone: false },
  { label: "phone", viewport: { width: 390, height: 844 }, phone: true },
];

for (const size of sizes) {
  test.describe(`Smart pattern journey (${size.label})`, () => {
    test.use({ viewport: size.viewport, hasTouch: size.phone });
    let service;
    let account;

    test.beforeAll(async () => {
      service = getService();
      account = await makeAccount(service, `e2e-smart-${size.label}`, "Smart Tester");
    });
    test.afterAll(async () => { await cleanup(service, [account]); });

    async function openSmartPattern(page) {
      await page.getByRole("button", { name: "Design", exact: true }).click();
      // Design opens on Draw; a phone has no separate Draw tab to press.
      if (!size.phone) await page.getByRole("button", { name: "Draw", exact: true }).click();
      if (size.phone) await page.getByRole("button", { name: "＋ Add" }).click();
      await page.getByLabel(/add pattern/i).selectOption("smart-pattern");
      await page.getByRole("button", { name: /open smart pattern/i }).click();
      await expect(page.getByLabel("What do you want?")).toBeVisible();
    }

    async function ask(page, text) {
      await page.getByLabel("What do you want?").fill(text);
      await page.getByRole("button", { name: "Send", exact: true }).click();
    }

    async function journey(page, name, { hadContent }) {
      const seen = [];
      await stubAi(page, seen);
      await openSmartPattern(page);

      await ask(page, "Each service needs a nurse and a doctor together");
      await expect(page.getByText(QUESTION)).toBeVisible();

      // A bare "Yes" to a question with an example accepts the example, and always gets an answer.
      await ask(page, "Yes");
      await expect(page.getByLabel("Proposed change")).toBeVisible({ timeout: 30_000 });
      expect(seen[1]).toMatch(/Use the example or value you suggested/);
      expect(seen[0]).toContain(hadContent ? "Current model (refine this" : "The model is empty");

      // Let background work (stats, layout, saves) settle: none of it is a change to the model.
      await page.waitForTimeout(3000);
      await expect(page.getByText(/changed the model|model changed/i)).toHaveCount(0);
      await expect(page.getByText(/Doctor \(staff\)/)).toBeVisible();
      await expect(page.getByText(/Model rules\./)).toBeVisible();
      const apply = page.getByRole("button", { name: "Apply" });
      await expect(apply).toBeEnabled();

      await apply.click();
      if (size.phone) {
        // On a phone the chat covers the diagram, so it closes and the model is visible with Undo.
        await expect(page.getByLabel("What do you want?")).toHaveCount(0);
      } else {
        await expect(page.getByText(/Applied\. Undo is above the diagram/)).toBeVisible();
      }

      await page.getByRole("button", { name: /save model/i }).click();
      await expect.poll(async () => {
        const row = await savedModel(service, account.id, name);
        return row?.model_json?.entityTypes?.some(type => type.name === "Doctor") ?? false;
      }, { timeout: 20_000 }).toBe(true);
      const afterApply = await savedModel(service, account.id, name);
      expect(afterApply.model_json.entityTypes.some(type => type.role === "customer")).toBe(true);

      // One Undo takes the whole change back.
      await page.getByRole("button", { name: /undo/i }).first().click();
      if (hadContent) {
        await page.getByRole("button", { name: /save model/i }).click();
        await expect.poll(async () => {
          const row = await savedModel(service, account.id, name);
          return row?.model_json?.entityTypes?.some(type => type.name === "Doctor") ?? true;
        }, { timeout: 20_000 }).toBe(false);
      } else {
        // Back to the empty canvas in one step (the app does not save a blank model over a saved one).
        await expect(page.getByText("Canvas is empty")).toBeVisible();
      }
    }

    test("an empty model: question, Yes, draft, Apply, Undo", async ({ page }) => {
      const name = `Smart empty ${size.label}`;
      const { error } = await service.from("des_models").insert({
        owner_id: account.id, name, description: "", visibility: "private", access: {},
        entity_types: [], state_variables: [], b_events: [], c_events: [], queues: [], goals: [], tags: [],
        model_json: { ...EMPTY, name },
      });
      if (error) throw new Error(error.message);
      await signIn(page, account);
      await openSavedModel(page, name);
      await journey(page, name, { hadContent: false });
    });

    test("a model that already has content reaches the AI and keeps its parts", async ({ page }) => {
      await signIn(page, account);
      await openTemplate(page, "M/M/1 Queue");
      await expect(page.getByText(/results saved/i).first()).toBeVisible({ timeout: 30_000 });
      const { data } = await service.from("des_models").select("name").eq("owner_id", account.id).order("created_at", { ascending: false }).limit(1);
      await journey(page, data[0].name, { hadContent: true });
    });
  });
}
