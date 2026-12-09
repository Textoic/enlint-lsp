import {
  completionFor,
  guidelineSentenceMessages,
  sentencesIn,
  type ReasoningEffort,
} from "../../src/rewrite/index.js";
import { here, keyFrom, readParagraphs } from "./fixture.js";

const [model = "", id = "", reasoning = "none"] = process.argv.slice(2);
const paragraph = readParagraphs().find((entry) => entry.id === id);
if (model === "" || paragraph == null) {
  console.log(
    "Usage: node --import tsx/esm eval/guidelines/peek.ts <model> <paragraph id> [reasoning]\n\nPrints one raw answer of the sentences method.",
  );
  process.exit(1);
}

const complete = completionFor({
  kind: "openrouter",
  model,
  apiKey: keyFrom(here("../../../.env")),
});
const answer = await complete({
  messages: guidelineSentenceMessages(sentencesIn(paragraph.text)),
  maxOutputTokens: 2000,
  temperature: 0.2,
  reasoning: reasoning as ReasoningEffort,
});
console.log(JSON.stringify(answer, null, 2));
