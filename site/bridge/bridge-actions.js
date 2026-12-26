// What this site shares with every other site's agents: the rule check, and nothing about
// the family. The bridge runs apart from the page, so it could not read the case anyway.
import { checkAction } from "../check-action.js";

export function registerActions(actions) {
  actions.register({ ...checkAction, availability: "bridge", callerOrigins: ["*"] });
}
