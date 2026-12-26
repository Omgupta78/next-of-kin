// Mounts the assistant and asks before anything that cannot be undone. Both the family's
// site and the desks use it. Based on templates/site.js in the agentify-website skill.

const element = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

/**
 * :param greeting: The first chat message once the visitor has a key.
 * :param dialogs: Words for each irreversible action: {title, sentence, confirm, decline}.
 */
export async function startAssistant({ greeting, dialogs = {} }) {
  const status = document.querySelector("#assistant-status");
  const base = new URL("./", import.meta.url).href;
  try {
    const { boot } = await import("./runtime/index.js");
    const { engine } = await boot("#agent-app", { originUrl: base, sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", base).href });
    const runtimeReview = engine.onActionConfirm;
    engine.onActionConfirm = async (items) => {
      const own = (item) => item.origin === location.origin && Object.hasOwn(dialogs, item.action);
      // A chat form could bundle a clearing action with others and hide it. Refuse that.
      if (items.length > 1 && items.some(own)) throw new Error("Nothing ran. Ask for that on its own, so you can confirm it.");
      const confirmed = own(items[0]) ? await confirmDialog(dialogs[items[0].action]) : await runtimeReview(items);
      keepFocusInChat();
      return confirmed;
    };
    const runtimeConsent = engine.onConsent;
    engine.onConsent = async (info) => {
      const answer = runtimeConsent(info);
      focusConsentCard();
      const decision = await answer;
      keepFocusInChat();
      return decision;
    };
    const needsKey = !engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === "demo");
    status.textContent = needsKey
      ? "To chat, add a key from an AI provider in AI model settings below. The rest of the page works without one."
      : "The assistant is ready.";
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (!needsKey && first) first.textContent = greeting;
    return engine;
  } catch (error) {
    status.textContent = "The assistant could not load. The rest of the page still works.";
    console.error("Assistant startup failed", error);
    return null;
  }
}

/** Ask one yes-or-no question. Escape and the decline button both mean no. */
export function confirmDialog({ title, sentence, body = [], confirm, decline }) {
  return new Promise((resolve) => {
    // Focus starts on the heading, so a stray Enter confirms nothing.
    const heading = element("h2", { textContent: title, tabIndex: -1, autofocus: true });
    const dialog = element("dialog", { className: "ask" }, heading, element("p", { textContent: sentence }), ...body);
    dialog.setAttribute("aria-label", title);
    dialog.append(element("div", { className: "actions" },
      element("button", { type: "button", textContent: confirm, onclick: () => dialog.close("yes") }),
      element("button", { type: "button", className: "secondary", textContent: decline, onclick: () => dialog.close("no") })));
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue === "yes");
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

// The runtime's consent card has no role. Name it and move focus to it, unless the
// visitor is typing elsewhere on the page.
function focusConsentCard() {
  const card = [...document.querySelectorAll("#ns-msgs .ns-consent")].at(-1);
  const title = card?.querySelector(".ns-consent-title");
  if (!title) return;
  card.setAttribute("role", "group");
  card.setAttribute("aria-label", title.textContent);
  const active = document.activeElement;
  if (active && active !== document.body && !active.closest("#agent-app")) return;
  title.tabIndex = -1;
  title.focus();
}

function keepFocusInChat() {
  if (!document.activeElement || document.activeElement === document.body) document.querySelector("#ns-input")?.focus();
}
