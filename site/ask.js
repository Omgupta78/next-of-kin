// Talk to a claim desk without an AI model: the page calls the desk's shared actions
// itself, through the same bridge its agent uses.
import { ActionBridgeClient, setActionWindowPrompt } from "./runtime/action-transport.js";
import { letterKey, replyKey } from "./protocol.js";

async function run(desk, name, args, slyData, ownWindow) {
  const client = new ActionBridgeClient(`${desk.origin}/bridge/action-bridge.html`, desk.name);
  try {
    // Nothing is sent before it connects, so a second try is safe. A closed window is a no.
    await client.connect(ownWindow).catch((error) => {
      if (ownWindow) throw error;
      return client.connect();
    });
    return await client.request("execute", { name, args, requestId: crypto.randomUUID(), slyData });
  } finally {
    client.dispose();
  }
}

/** Ask a desk for its papers. Resolves with its reply, or {ok: false, reason}. */
export async function askDesk(desk, facts) {
  const result = await run(desk, "get_claim_papers", facts, {}, false);
  return result.ok ? result.sly_data?.[replyKey(desk.id)] : result;
}

/**
 * Open a desk's window. A browser only allows it right after a click, so when the
 * assistant asks for one there is no fresh click and the visitor gets a button.
 */
function openWindow({ url, origin, brand, signal }) {
  const open = () => window.open(url, "_blank", "popup,width=720,height=760");
  const popup = navigator.userActivation?.isActive ? open() : null;
  if (popup) return Promise.resolve(popup);
  return new Promise((resolve, reject) => {
    const dialog = document.createElement("dialog");
    const heading = Object.assign(document.createElement("h2"), { textContent: `Open ${brand}'s window?`, tabIndex: -1, autofocus: true });
    const text = Object.assign(document.createElement("p"), { textContent: `You read the letter there and hand it in yourself. It opens on ${new URL(origin).host}.` });
    const buttons = Object.assign(document.createElement("div"), { className: "actions" });
    const yes = Object.assign(document.createElement("button"), { type: "button", textContent: "Open the window" });
    const no = Object.assign(document.createElement("button"), { type: "button", textContent: "Not now", className: "secondary" });
    let opened = null;
    yes.onclick = () => {
      opened = open();
      if (opened) dialog.close();
      else text.textContent = "Your browser blocked the window. Allow pop-ups for this page, then try again.";
    };
    no.onclick = () => dialog.close();
    signal?.addEventListener("abort", () => dialog.close(), { once: true });
    dialog.addEventListener("close", () => {
      dialog.remove();
      if (opened) resolve(opened);
      else reject(new Error("The family did not open the window. Nothing was handed in."));
    });
    buttons.append(yes, no);
    dialog.append(heading, text, buttons);
    document.body.append(dialog);
    dialog.showModal();
  });
}

/** Use the window above in place of the runtime's, which asks inside the chat. */
export const useOwnWindowPrompt = () => setActionWindowPrompt(openWindow);

/** Open the desk's own window, where the family hands the letter in. */
export async function handIn(desk, packet) {
  useOwnWindowPrompt();
  const result = await run(desk, "hand_in_objection", {}, { [letterKey(desk.id)]: packet }, true);
  return result.ok ? result.sly_data?.[replyKey(desk.id)] : result;
}
