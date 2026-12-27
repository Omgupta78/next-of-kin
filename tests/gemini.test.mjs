import { test } from "node:test";
import assert from "node:assert/strict";
import { MODELS, withEveryGeminiModel } from "../site/gemini-models.js";

const URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const signed = [{ role: "user", content: "hi" }, { role: "assistant", tool_calls: [{ id: "a", extra_content: { google: { thought_signature: "from-3.8" } } }] }];
const ask = (fetch, model = "models/gemini-3.8-flash") => fetch(URL, { method: "POST", headers: { Authorization: "Bearer k" }, body: JSON.stringify({ model, messages: signed }) });

/** A Gemini where each model answers this many times, then is full. */
function gemini(limit, status = 429) {
  const used = {};
  const sent = [];
  return { sent, fetch: async (url, init) => {
    const body = JSON.parse(init.body);
    const model = body.model.replace("models/", "");
    sent.push({ model, key: init.headers.Authorization, signature: body.messages[1].tool_calls[0].extra_content.google.thought_signature });
    used[model] = (used[model] || 0) + 1;
    return { status: used[model] > limit ? status : 200 };
  } };
}

test("the next Gemini model answers when one is full, with the same key", async () => {
  const google = gemini(5);
  const switches = [];
  const fetch = withEveryGeminiModel(google.fetch, (from, to) => switches.push([from, to]));
  for (let n = 0; n < 14; n += 1) assert.equal((await ask(fetch)).status, 200);
  assert.deepEqual(switches, [["gemini-3.8-flash", MODELS[1]], [MODELS[1], MODELS[2]]]);
  assert.deepEqual([...new Set(google.sent.map((entry) => entry.key))], ["Bearer k"]);
  assert.equal(google.sent[0].signature, "from-3.8", "nothing changes before a switch");
  assert.equal(google.sent.at(-1).signature, "skip_thought_signature_validator");
});

test("agents that ask side by side move on one model, not several", async () => {
  const google = gemini(2);
  const switches = [];
  const fetch = withEveryGeminiModel(google.fetch, (...pair) => switches.push(pair));
  const replies = await Promise.all([1, 2, 3, 4].map(() => ask(fetch)));
  assert.deepEqual(replies.map((reply) => reply.status), [200, 200, 200, 200]);
  assert.equal(switches.length, 1);
});

test("when every model is full the refusal is shown, after one try each", async () => {
  const google = gemini(0);
  assert.equal((await ask(withEveryGeminiModel(google.fetch))).status, 429);
  assert.deepEqual(google.sent.map((entry) => entry.model), MODELS);
});

test("a wrong key, and every other address, is left alone", async () => {
  const google = gemini(0, 401);
  assert.equal((await ask(withEveryGeminiModel(google.fetch))).status, 401);
  assert.equal(google.sent.length, 1);
  const seen = [];
  const fetch = withEveryGeminiModel(async (...args) => { seen.push(args); return { status: 429 }; });
  const init = { body: "{}" };
  await fetch("https://api.otari.ai/api/v1/chat/completions", init);
  assert.deepEqual(seen, [["https://api.otari.ai/api/v1/chat/completions", init]]);
});
