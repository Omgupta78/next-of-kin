// Gemini counts its limits for each model. When the visitor's model is full, the next one
// answers with the same key. Every agent runs in this page, so one wrapped fetch covers all.
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
// Chat models with a free tier, read on 27 December 2026: aistudio.google.com/docs/pricing
export const MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.6-flash", "gemini-3-flash-preview", "gemini-2.5-flash-lite", "gemini-4-hydrogen", "gemini-helium"];
// Full, overloaded, or not offered to this key.
const NEXT = [404, 429, 500, 503];
const bare = (model) => String(model).replace(/^models\//, "");

// A model refuses a tool call signed by another model. Google's own value skips that check.
const unsigned = (messages) => messages.map((message) => (message.tool_calls ? {
  ...message,
  tool_calls: message.tool_calls.map((call) => ({ ...call, extra_content: { google: { thought_signature: "skip_thought_signature_validator" } } })),
} : message));

/**
 * :param fetch: The browser's own fetch.
 * :param onSwitch: Called with the full model and the one that answers next.
 */
export function withEveryGeminiModel(fetch, onSwitch = () => {}) {
  let at = 0;
  return async (input, init) => {
    if (input !== ENDPOINT || typeof init?.body !== "string") return fetch(input, init);
    const body = JSON.parse(init.body);
    const models = [bare(body.model), ...MODELS.filter((model) => model !== bare(body.model))];
    let response;
    for (let tries = 0; tries < models.length; tries += 1) {
      const turn = at;
      const model = models[turn % models.length];
      response = await fetch(input, turn ? { ...init, body: JSON.stringify({ ...body, model, messages: unsigned(body.messages) }) } : init);
      if (!NEXT.includes(response.status)) return response;
      // Agents ask side by side. Only the first refusal moves everyone on.
      if (at === turn) {
        at += 1;
        onSwitch(model, models[at % models.length]);
      }
    }
    return response;
  };
}
