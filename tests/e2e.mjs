// The whole journey in a real Chrome, with a scripted model in place of an AI provider.
//   node build.mjs && node serve.mjs     in one terminal
//   node tests/e2e.mjs page|assistant|phone|hindi [screenshot folder]
// Set SITE to test a published address instead.
// The four parts do not depend on each other, so they can run at the same time.
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "playwright-core";

const SITE = process.env.SITE || "http://127.0.0.1:8080/";
const [part, shots] = process.argv.slice(2);
const browser = await chromium.launch({ channel: "chrome" });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
context.setDefaultTimeout(process.env.SITE ? 30000 : 8000);
const modelRequests = [];
const problems = [];

// ---- a scripted model: each agent does what its instructions say -------------------------

const DESK_TOOLS = ["nilgai", "chinkara", "hornbill", "palash"].map((id) => `${id}_claim_desk`);
const call = (name, args = {}) => ({ name, args });

function decide(body) {
  const tools = (body.tools || []).map((tool) => tool.function.name);
  const text = (message) => (typeof message.content === "string" ? message.content : JSON.stringify(message.content ?? ""));
  const lastUser = body.messages.findLastIndex((message) => message.role === "user");
  const request = text(body.messages[lastUser]);
  const done = body.messages.slice(lastUser).flatMap((message) => (message.tool_calls || []).map((entry) => entry.function.name));
  const result = (name) => {
    const id = body.messages.flatMap((message) => message.tool_calls || []).findLast((entry) => entry.function.name === name)?.id;
    return text(body.messages.findLast((message) => message.role === "tool" && message.tool_call_id === id) || {});
  };
  if (tools.includes("desk_messenger")) {
    if (/clear/i.test(request)) return done.length ? "The page is empty now." : [call("website_start_own_case")];
    if (done.length) return "Done. The page shows each verdict.";
    return [call("desk_messenger", { request: /objection/i.test(request) ? "Hand in the objection to nilgai." : "Ask every desk." })];
  }
  if (tools.includes("website_get_questions")) {
    if (/objection/i.test(request)) {
      if (!done.length) return [call("website_write_objection", { desk: "nilgai" })];
      if (done.length === 1) return [call("nilgai_claim_desk", { request: "Please open your objection window. The family's letter comes as private context." })];
      if (done.length === 2) return [call("website_file_desk_replies")];
      return "Nilgai Bank answered the objection.";
    }
    if (!done.length) return [call("website_get_questions")];
    if (done.length === 1) {
      const asks = [...result("website_get_questions").matchAll(/Papers\? [^"\\]+/g)].map((match) => match[0]);
      assert.equal(asks.length, 4, "four questions");
      return DESK_TOOLS.map((name, index) => call(name, { request: asks[index] }));
    }
    if (!done.includes("website_file_desk_replies")) return [call("website_file_desk_replies")];
    return "Every desk answered.";
  }
  // A desk's clerk.
  if (done.length) return "Those are the papers.";
  if (/objection window/.test(request)) return [call("website_hand_in_objection")];
  const said = (pattern) => request.match(pattern)[1];
  return [call("website_get_claim_papers", {
    product: said(/Papers\? (\w+)/), amount: Number(said(/Rs (\d+)/)), relation: said(/claimant (\w+)/), nominee: said(/nominee (\w+)/) === "yes",
    joint: said(/joint (\w+)/) === "yes", otherHeirs: said(/other heirs (\w+)/) === "yes", will: said(/will (\w+)/) === "yes", disputed: said(/disputed (\w+)/) === "yes",
  })];
}

await context.route(/api\.otari\.ai/, async (route) => {
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  if (route.request().method() !== "POST") return route.fulfill({ status: 200, headers: cors, json: { data: [] } });
  const body = route.request().postDataJSON();
  modelRequests.push(route.request().postData());
  let answer;
  try {
    answer = decide(body);
  } catch (error) {
    problems.push(`scripted model: ${error.stack}`);
    answer = "I could not do that.";
  }
  const delta = typeof answer === "string" ? { role: "assistant", content: answer } : {
    role: "assistant", content: null,
    tool_calls: answer.map(({ name, args }, index) => ({ index, id: `call_${modelRequests.length}_${index}`, type: "function", function: { name, arguments: JSON.stringify(args) } })),
  };
  const chunk = (choice) => `data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", choices: [{ index: 0, ...choice }] })}\n\n`;
  return route.fulfill({
    status: 200, headers: { ...cors, "content-type": "text/event-stream" },
    body: `${chunk({ delta, finish_reason: null })}${chunk({ delta: {}, finish_reason: typeof answer === "string" ? "stop" : "tool_calls" })}data: [DONE]\n\n`,
  });
});

// ---- helpers ---------------------------------------------------------------------------

const page = await context.newPage();
page.on("pageerror", (error) => problems.push(`page: ${error.message}`));
page.on("console", (message) => { if (message.type() === "error") problems.push(`console: ${message.text()}`); });
const shot = (name, target = page) => (shots ? target.screenshot({ path: join(shots, `${name}.png`) }) : null);
const cell = (paper, column) => page.locator("#grid tbody tr").filter({ has: page.locator("th[scope=row]", { hasText: paper }) }).locator("td").nth(column).innerText();
const headline = (pattern) => page.locator("#headline").filter({ hasText: pattern }).waitFor();
const press = (scope, name) => scope.getByRole("button", { name, exact: true }).click();
const office = (name) => page.locator(".office").filter({ has: page.locator("h3", { hasText: name }) });
const send = async (text) => {
  await page.fill("#ns-input", text);
  await page.click("#ns-send");
};

async function answerWindow(popup, choice, name) {
  await popup.getByText("Hand in this objection?").waitFor();
  assert.match(await popup.locator(".letter").innerText(), /Anand Deshmukh/, "the family sees the names in their own letter");
  await shot(`${name}-family`, popup);
  await press(popup, "Hand it in");
  await popup.getByText("A family objects to our list").waitFor();
  await shot(`${name}-clerk`, popup);
  const closed = popup.waitForEvent("close");
  await press(popup, choice);
  await closed;
}

// ---- without a key ---------------------------------------------------------------------

async function keyless() {
  await page.goto(SITE);
  await page.locator("#assistant-status", { hasText: "add a key" }).waitFor();
  await shot("01-first-view");
  await press(page, "Ask all four offices");
  await shot("02-what-is-sent");
  await press(page, "Ask them");
  await headline(/Four offices asked for 23 papers\. You can refuse 3 and swap 1/);
  assert.equal(await page.locator("#subline").innerText(), "That means no civil court, no tehsil office and no guarantor.");
  assert.equal(await cell("Succession certificate", 0), "Refuse");
  assert.equal(await cell("Legal heir certificate", 0), "Swap");
  assert.equal(await cell("Declaration by someone", 0), "Give this instead");
  assert.equal(await cell("Indemnity bond", 1), "Refuse");
  assert.equal(await cell("Original policy", 2), "Not checked");
  await page.waitForTimeout(700);
  await shot("03-checked");

  let popup = context.waitForEvent("page");
  await press(office("Nilgai Bank"), "Hand it to Nilgai Bank");
  await answerWindow(await popup, "Withdraw the demands", "04-nilgai");
  await office("Nilgai Bank").getByText("They withdrew 3 demands").waitFor();
  assert.equal(await cell("Succession certificate", 0), "Withdrawn");

  popup = context.waitForEvent("page");
  await press(office("Chinkara"), "Hand it to Chinkara Co-operative Bank");
  await answerWindow(await popup, "Stand by them", "05-chinkara");
  await office("Chinkara").getByText("RBI Ombudsman within 90 days").waitFor();
  await office("Chinkara").scrollIntoViewIfNeeded();
  await shot("06-stood-by");
  assert.equal(modelRequests.length, 0, "no AI was used");
  console.log("ok  without a key: ask, check, object, withdraw, stand by");
}

// ---- with the assistant ----------------------------------------------------------------

async function assistant() {
  await page.goto(SITE);
  await page.locator("#assistant-status", { hasText: "add a key" }).waitFor();
  await page.fill("#ns-key", "otk_v1_test_not_a_real_key");
  await page.click("#ns-apply");
  // Applying a key reloads the page.
  await page.locator("#assistant-status", { hasText: "is ready" }).waitFor();
  await send("Ask every desk what it wants.");
  for (let index = 0; index < 4; index += 1) {
    const card = page.locator(".ns-consent").filter({ has: page.locator(".ns-consent-actions") }).first();
    await card.waitFor();
    if (!index) await shot("07-consent-card");
    assert.match(await card.innerText(), /Papers\? \w+, Rs \d+.*disputed no/s, "the card shows the whole question");
    await card.locator("button").first().click();
  }
  await headline(/Four offices asked for 23 papers/);
  await page.getByText("Done. The page shows each verdict.").waitFor();
  await shot("08-assistant-asked");
  console.log("ok  the assistant asked four agents on four other sites, one consent each");

  const popup = context.waitForEvent("page");
  await send("Hand in the objection to Nilgai Bank.");
  const card = page.locator(".ns-consent").filter({ has: page.locator(".ns-consent-actions") }).first();
  await card.waitFor();
  await card.locator("button").first().click();
  const open = page.getByRole("button", { name: "Open the window" });
  await Promise.race([open.waitFor(), popup]);
  if (await open.count()) await open.click();
  await answerWindow(await popup, "Withdraw the demands", "09-assistant");
  await office("Nilgai Bank").getByText("They withdrew 3 demands").waitFor();
  console.log("ok  the assistant handed the letter over as private context");

  const sent = modelRequests.join("\n");
  assert.ok(modelRequests.length > 15);
  assert.doesNotMatch(sent, /Deshmukh|Anand|Meera/, "no name ever reached the model");
  assert.doesNotMatch(sent, /Head office asks for it|Branch practice above/, "no desk's free text ever reached the model");
  console.log(`ok  ${modelRequests.length} model requests held no name and no desk's free text`);

  await send("Clear this case.");
  await page.locator("dialog").getByText("Clear this case?").waitFor();
  await press(page.locator("dialog"), "Keep this case");
  await headline(/asked for/);
  await send("Clear this case, please.");
  await press(page.locator("dialog"), "Clear and start mine");
  await headline(/After a death/);
  assert.ok(await page.locator("#papers").isHidden());
  console.log("ok  clearing the case waits for the visitor's own yes");
}

// ---- a family's own case, on a phone ---------------------------------------------------

async function phone() {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(SITE);
  await press(page, "Use my own family's details");
  await press(page.locator("dialog"), "Start mine");
  await page.getByLabel("Name of the person claiming").fill("R. Sharma");
  await press(page.locator("dialog"), "Save");
  await press(page, "Add an institution");
  await page.getByLabel("Name", { exact: true }).fill("My town's bank");
  await page.getByLabel("Amount in rupees").fill("300000");
  await page.getByLabel(/registered nominee/).check();
  await press(page, "Save");
  await press(office("My town's bank"), "Enter what they told me");
  await page.getByRole("checkbox", { name: "Succession certificate" }).check();
  await page.getByRole("checkbox", { name: "Claim form" }).check();
  await press(page, "Save");
  await headline(/One office asked for 2 papers\. You can refuse 1/);
  assert.match(await office("My town's bank").locator(".letter").textContent(), /paragraph 9/);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(wide <= 0, `the page is ${wide}px too wide on a phone`);
  await page.evaluate(() => scrollTo(0, 0));
  await shot("10-phone");
  await page.reload();
  await headline(/One office asked for 2 papers/);
  console.log("ok  a family's own case on a phone, kept after a reload");
}

// ---- a real bank, a pasted message, in Hindi ---------------------------------------------

async function hindi() {
  // Lines that still show English words, leaving out names, links and the chat's own text.
  const english = () => page.evaluate(() => {
    const own = /^(Next of Kin|English|https?:.*|[₹\d,. ]+)$/;
    const names = /Nilgai Bank|Chinkara Co-operative Bank|Hornbill Life Insurance|Palash \w+ \w+|Palash Mutual Fund|Nilgai|Chinkara|Hornbill|Palash|Anand Deshmukh|Meera Deshmukh|State Bank of India|Punjab National Bank|Union Bank of India|ICICI Bank|UCO Bank|SBI|RBI Ombudsman|\b(RBI|SEBI|IRDAI|SCORES|AI)\b/g;
    const found = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const node = walk.currentNode;
      if (!node.parentElement.checkVisibility() || node.parentElement.closest("#agent-app, #assistant-status, .letter, #sources, option")) continue;
      const text = node.textContent.trim();
      if (!own.test(text) && /[A-Za-z]{3,}/.test(text.replace(names, ""))) found.push(text);
    }
    return found;
  });
  await page.goto(SITE);
  await press(page, "हिन्दी");
  await shot("11-hindi");
  await press(page, "चारों दफ़्तरों से पूछें");
  assert.deepEqual((await english()).filter((text) => !/127\.0\.0\.1|localhost|netlify\.app|^Papers\? /.test(text)), [], "English left in the Hindi page");
  await press(page, "पूछें");
  await headline(/4 दफ़्तरों ने 23 काग़ज़ माँगे/);
  assert.deepEqual(await english(), [], "English left after the desks answered");
  await page.waitForTimeout(700);
  await shot("12-hindi-checked");

  await page.locator("#bank-rows li").filter({ hasText: "State Bank of India" }).getByRole("button").click();
  await press(page.locator("dialog"), "मेरा शुरू करें");
  await page.getByLabel("रक़म रुपयों में").fill("840000");
  await press(page.locator("dialog"), "सहेजें");
  await press(office("State Bank of India"), "उन्होंने जो कहा, लिखें");
  await page.locator("dialog textarea").fill("मृत्यु प्रमाण पत्र, आधार और दो ज़मानतदार लाइए। Affidavit नहीं चाहिए।");
  assert.deepEqual(await page.locator("dialog input:checked").evaluateAll((boxes) => boxes.map((box) => box.name).sort()), ["death_certificate", "id_proof", "surety"]);
  await shot("13-pasted");
  await press(page.locator("dialog"), "सहेजें");
  await office("State Bank of India").getByText("पुराना पेज").first().waitFor();
  assert.match(await office("State Bank of India").locator(".letter").textContent(), /Your own website asks for no third-party surety on claims up to ₹15,00,000/);
  assert.deepEqual(await english(), [], "English left on a real bank's claim");
  await office("State Bank of India").scrollIntoViewIfNeeded();
  await shot("14-real-bank-hindi");
  await press(page, "English");
  await office("State Bank of India").getByText("older page that asks for sureties above ₹5,00,000").waitFor();
  await page.locator("#banks").scrollIntoViewIfNeeded();
  await shot("15-real-banks");
  await page.reload();
  await page.getByRole("button", { name: "हिन्दी" }).waitFor();
  assert.equal(modelRequests.length, 0, "no AI was used");
  console.log("ok  Hindi throughout, a real bank's own page, a pasted message");
}

try {
  await { page: keyless, assistant, phone, hindi }[part]();
} catch (error) {
  problems.push(error.stack);
  problems.push(`chat: ${await page.locator("#ns-msgs").innerText().catch(() => "")}`);
}
await browser.close();
if (problems.length) {
  console.error(problems.join("\n"));
  process.exitCode = 1;
}
