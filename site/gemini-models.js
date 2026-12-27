// Gemini counts its limits for each model. When a model is full or silent, the next one
// answers with the same key. Every agent runs in this page, so one wrapped fetch covers all.
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
// The fast ones first: every agent together has 90 seconds for a message.
// Chat models with a free tier, read on 27 December 2026: aistudio.google.com/docs/pricing
export const MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.8-flash", "gemini-3.6-flash", "gemini-3-flash-preview", "gemini-2.5-flash-lite", "gemini-4-hydrogen", "gemini-helium"];
// The settings panel fills this in for a pasted key, so it is not the visitor's own choice.
const PANEL_DEFAULT = "models/gemini-3.8-flash";
// Full, overloaded, or not offered to this key.
const NEXT = [404, 429, 500, 503];
const bare = (model) => String(model).replace(/^models\//, "");

// A model refuses a tool call signed by another model. Google's own value skips that check.
const unsigned = (messages) => messages.map((message) => (message.tool_calls ? {
  ...message,
  tool_calls: message.tool_calls.map((call) => ({ ...call, extra_content: { google: { thought_signature: "skip_thought_signature_validator" } } })),
} : message));

/** The whole reply, or null when the model takes too long. */
async function reply(fetch, input, init, patience) {
  const late = new AbortController();
  const timer = setTimeout(() => late.abort(), patience);
  try {
    const response = await fetch(input, { ...init, signal: AbortSignal.any([late.signal, ...(init.signal ? [init.signal] : [])]) });
    return new Response(await response.text(), { status: response.status, headers: response.headers });
  } catch (error) {
    if (init.signal?.aborted || !late.signal.aborted) throw error;
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * :param fetch: The browser's own fetch.
 * :param onSwitch: Called with the model that did not answer and the one that is asked next.
 * :param patience: Milliseconds a model gets for its whole reply.
 */
export function withEveryGeminiModel(fetch, onSwitch = () => {}, patience = 12000) {
  let at = 0;
  return async (input, init) => {
    if (input !== ENDPOINT || typeof init?.body !== "string") return fetch(input, init);
    const body = JSON.parse(init.body);
    const chosen = body.model === PANEL_DEFAULT ? MODELS[0] : bare(body.model);
    const models = [chosen, ...MODELS.filter((model) => model !== chosen)];
    let response;
    for (let tries = 0; tries < models.length; tries += 1) {
      const turn = at;
      const model = models[turn % models.length];
      const messages = turn ? unsigned(body.messages) : body.messages;
      response = await reply(fetch, input, { ...init, body: JSON.stringify({ ...body, model, messages }) }, patience);
      // A first 400 can be a wrong key. After a switch, it is a model that refuses the history.
      if (response && !NEXT.includes(response.status) && !(turn && response.status === 400)) return response;
      // Agents ask side by side. Only the first one to fail moves everyone on.
      if (at === turn) {
        at += 1;
        onSwitch(model, models[at % models.length]);
      }
    }
    return response || new Response("", { status: 504 });
  };
}
