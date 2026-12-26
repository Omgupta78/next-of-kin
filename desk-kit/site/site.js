import { startAssistant } from "./assistant.js";
import { DESK } from "./desk.js";

await startAssistant({ greeting: `Tell me about the account and who is claiming, and I will list the papers ${DESK.name} asks for. Please leave out names and account numbers.` });
