// Phone layout walk shared by e2e/phone-layout.phone.spec.js.
// Opens each main screen and fails if anything runs off the side.

/** Visible elements that stick out past the right edge and cannot be scrolled to. */
export async function sidewaysOverflow(page) {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const reachable = el => {
      for (let node = el; node && node !== document.body; node = node.parentElement) {
        // The diagram is panned and zoomed, so its nodes may sit off screen.
        if (node.classList.contains("react-flow")) return true;
        if (node === el) continue;
        const { overflowX, textOverflow } = getComputedStyle(node);
        const insideScreen = node.getBoundingClientRect().right <= width + 2;
        // A strip or table made to scroll sideways, not a page that spills over.
        const sidewaysOnly = node.scrollWidth > node.clientWidth && node.scrollHeight <= node.clientHeight + 2;
        if (insideScreen && /auto|scroll/.test(overflowX) && sidewaysOnly) return true;
        if (insideScreen && overflowX === "hidden" && textOverflow === "ellipsis") return true;
      }
      return false;
    };
    return [...document.querySelectorAll("body *")]
      .filter(el => {
        const box = el.getBoundingClientRect();
        return box.width > 0 && box.height > 0 && box.right > width + 2
          && getComputedStyle(el).visibility !== "hidden" && !el.closest("svg") && !reachable(el);
      })
      .slice(0, 5)
      .map(el => `${el.tagName.toLowerCase()} "${(el.innerText || el.getAttribute("aria-label") || "").slice(0, 40)}" ends at ${Math.round(el.getBoundingClientRect().right)} of ${width}px`);
  });
}

const DESIGN_SECTIONS = [
  /^Describe/, /^Entity Types/, /^Queues/, /^Model Data/, /^Bound Events/,
  /^Conditional Events/, /^Sections/, /^Time/, /^Goals/, /^Evidence/, /^Model Health/,
];

const button = (page, name) => page.getByRole("button", { name, exact: true }).first();

/** With a model open, visit every screen and call check(name) on each. */
export async function walkModelScreens(page, check) {
  await button(page, "Overview").click();
  await check("overview");

  await button(page, "Design").click();
  await page.locator(".react-flow__node").first().waitFor();
  await button(page, "Fit the whole model on screen").waitFor();
  await check("draw");

  for (const section of DESIGN_SECTIONS) {
    await page.getByRole("button", { name: /^Design section/ }).click();
    const choice = page.getByRole("dialog").getByRole("button", { name: section }).first();
    await page.getByRole("dialog").getByRole("button", { name: /^Draw/ }).waitFor();
    // Model Health is only listed when the model has something to check.
    if (section.source === "^Model Health" && !(await choice.count())) {
      await page.keyboard.press("Escape");
      continue;
    }
    await choice.click();
    const expand = page.getByRole("button", { name: "Expand all", exact: true });
    if (await expand.count()) await expand.click();
    await check(`design ${section.source.slice(1)}`);
  }

  await button(page, "Run").click();
  await button(page, "Step").waitFor();
  await check("run");
  await button(page, "More run controls").click();
  await page.getByTestId("phone-run-controls").waitFor();
  await check("run controls");
  await page.keyboard.press("Escape");
  await button(page, "Experiments").click();
  await check("experiments");
  await button(page, "Studies").click();
  await check("studies");

  await button(page, "Results").click();
  await check("results");
}
