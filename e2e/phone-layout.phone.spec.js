// Every main screen must fit a phone. Runs only in the phone-* projects.
import { expect, test } from "@playwright/test";
import { cleanup, getService, makeAccount, openTemplate, signIn } from "./support/app.js";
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

  test("no screen runs off the side", async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    const check = async name => {
      await testInfo.attach(name, { body: await page.screenshot(), contentType: "image/png" });
      expect.soft(await sidewaysOverflow(page), `${name} should fit the screen`).toEqual([]);
    };

    await signIn(page, account);
    await check("library");
    await openTemplate(page, "M/M/1 Queue");
    await walkModelScreens(page, check);
  });
});
