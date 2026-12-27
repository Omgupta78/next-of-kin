// A model that follows each agent's instructions, in place of an AI provider.
import assert from "node:assert/strict";

const DESK_TOOLS = ["nilgai", "chinkara", "hornbill", "palash"].map((id) => `${id}_claim_desk`);
const call = (name, args = {}) => ({ name, args });

export function decide(body) {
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

/** An answer the way a provider streams it. */
export function stream(answer, id) {
  const delta = typeof answer === "string" ? { role: "assistant", content: answer } : {
    role: "assistant", content: null,
    tool_calls: answer.map(({ name, args }, index) => ({ index, id: `call_${id}_${index}`, type: "function", function: { name, arguments: JSON.stringify(args) } })),
  };
  const chunk = (choice) => `data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", choices: [{ index: 0, ...choice }] })}\n\n`;
  return `${chunk({ delta, finish_reason: null })}${chunk({ delta: {}, finish_reason: typeof answer === "string" ? "stop" : "tool_calls" })}data: [DONE]\n\n`;
}

/** Answer every model request in this browser, and keep what was sent and what went wrong. */
export async function scriptModel(context, modelRequests, problems) {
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
    return route.fulfill({
      status: 200, headers: { ...cors, "content-type": "text/event-stream" },
      body: stream(answer, modelRequests.length),
    });
  });
}
