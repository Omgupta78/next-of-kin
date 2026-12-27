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
    return new Response("", { status: used[model] > limit ? status : 200 });
  } };
}

test("the next Gemini model answers when one is full, with the same key", async () => {
  const google = gemini(5);
  const switches = [];
  const fetch = withEveryGeminiModel(google.fetch, (from, to) => switches.push([from, to]));
  for (let n = 0; n < 14; n += 1) assert.equal((await ask(fetch)).status, 200);
  assert.deepEqual(switches, [[MODELS[0], MODELS[1]], [MODELS[1], MODELS[2]]]);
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

test("a pasted key starts with the fast model, and a model the visitor chose comes first", async () => {
  const google = gemini(9);
  await ask(withEveryGeminiModel(google.fetch));
  await ask(withEveryGeminiModel(google.fetch), "gemini-3.8-flash");
  assert.deepEqual(google.sent.map((entry) => entry.model), [MODELS[0], "gemini-3.8-flash"]);
});

test("a silent model is given up, before or during its reply", async () => {
  for (const silent of ["headers", "body"]) {
    const asked = [];
    const fetch = withEveryGeminiModel((url, init) => new Promise((resolve, reject) => {
      asked.push(JSON.parse(init.body).model);
      if (asked.length > 1) return resolve(new Response("hello"));
      init.signal.addEventListener("abort", () => reject(init.signal.reason));
      if (silent === "body") resolve(new Response(new ReadableStream({ start(stream) { init.signal.addEventListener("abort", () => stream.error(init.signal.reason)); } })));
    }), () => {}, 30);
    assert.equal(await (await ask(fetch)).text(), "hello");
    assert.deepEqual(asked, MODELS.slice(0, 2));
  }
});

test("the visitor's stop is a stop, not a reason to switch", async () => {
  const stop = new AbortController();
  let asked = 0;
  const fetch = withEveryGeminiModel((url, init) => new Promise((resolve, reject) => { asked += 1; init.signal.addEventListener("abort", () => reject(init.signal.reason)); }));
  const reply = fetch(URL, { signal: stop.signal, body: JSON.stringify({ model: "gemini-3.8-flash", messages: [] }) });
  stop.abort();
  await assert.rejects(reply, { name: "AbortError" });
  assert.equal(asked, 1);
});

test("a first 400 is shown, and a 400 after a switch moves on", async () => {
  const google = gemini(0, 400);
  assert.equal((await ask(withEveryGeminiModel(google.fetch))).status, 400);
  assert.equal(google.sent.length, 1);
  const statuses = [429, 400, 200];
  const fetch = withEveryGeminiModel(async () => new Response("", { status: statuses.shift() }));
  assert.equal((await ask(fetch)).status, 200);
});
