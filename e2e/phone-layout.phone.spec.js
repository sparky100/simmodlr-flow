// Every main screen must fit a phone. Runs only in the phone-* projects.
import { expect, test } from "@playwright/test";
import { cleanup, getService, importExample, makeAccount, signIn } from "./support/app.js";
import { sidewaysOverflow, walkModelScreens } from "./support/phone.js";

test.describe("phone layout", () => {
  let service;
  let account;

  test.beforeAll(async () => {
    service = getService();
    account = await makeAccount(service, "e2e-phone", "E2E Phone");
  });

  test.afterAll(async () => {
    await cleanup(service, [account]);
  });

  // A large model with sections and long names, and a small one with a wide table in its notes.
  for (const example of ["glasgow-qeuh-ae", "santa-grotto"]) {
    test(`no screen runs off the side: ${example}`, async ({ page }, testInfo) => {
      test.setTimeout(120_000);
      const check = async name => {
        await testInfo.attach(name, { body: await page.screenshot(), contentType: "image/png" });
        expect.soft(await sidewaysOverflow(page), `${name} should fit the screen`).toEqual([]);
      };

      await signIn(page, account);
      await check("library");
      await importExample(page, `examples/${example}.json`);
      await walkModelScreens(page, check);
    });
  }
});
