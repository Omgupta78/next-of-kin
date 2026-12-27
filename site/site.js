import { startAssistant } from "./assistant.js";
import { useOwnWindowPrompt } from "./ask.js";
import { withEveryGeminiModel } from "./gemini-models.js";

window.fetch = withEveryGeminiModel(window.fetch.bind(window), (full, next) => {
  document.querySelector("#assistant-status").textContent = `${full} is at its limit, so ${next} answers now.`;
});

await startAssistant({
  greeting: "Tell me what a bank, fund or insurer asked you for, and I will check it against the rule. I can also ask the claims desks on this page. Please leave out names and account numbers.",
  dialogs: {
    start_own_case: {
      title: "Clear this case?",
      sentence: "Every institution, paper and note on the page is deleted from this browser. You then start with an empty case.",
      confirm: "Clear and start mine",
      decline: "Keep this case",
    },
  },
});
useOwnWindowPrompt();
