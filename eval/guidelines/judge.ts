import type { ChatMessage, Complete } from "../../src/rewrite/index.js";
import { guidelineSections, type Paragraph } from "./fixture.js";

export type HabitVerdict = { fixed: boolean; faithful: boolean; note: string };
export type Judgement = { verdicts: HabitVerdict[]; costUsd: number };

const judgeSystem = `You grade an editor's work. The editor had to remove certain writing habits from a paragraph without changing what the paragraph says.

For each numbered habit you get the guideline that describes it and the original words that showed it. Compare them with the edited paragraph and answer two questions:
- fixed: the habit no longer shows in the edited paragraph.
- faithful: every fact and claim of those original words survives with the same meaning. Dropping empty framing, an announcement, a pointer, a verdict or an extra hedge is faithful, and so is any fix the guideline itself allows. Reversing or weakening a claim, losing a fact, or adding a fact, an image or a feeling is not.

Reply with a JSON list and nothing else, one item per habit, in order:
[{"habit": 1, "fixed": true, "faithful": true, "note": "a few words"}]`;

const habitLines = (paragraph: Paragraph, guide: string) => {
  const sections = guidelineSections(guide);
  return paragraph.marks
    .map(
      ({ guideline, quote }, at) =>
        `${at + 1}. ${guideline}: ${sections.get(guideline) ?? ""}\nOriginal words: "${quote}"`,
    )
    .join("\n\n");
};

export const judgeMessages = (
  paragraph: Paragraph,
  replacement: string,
  guide: string,
): ChatMessage[] => [
  { role: "system", content: judgeSystem },
  {
    role: "user",
    content: `Habits:\n\n${habitLines(paragraph, guide)}\n\nOriginal paragraph:\n${paragraph.text}\n\nEdited paragraph:\n${replacement}`,
  },
];

const isHabitVerdict = (value: unknown): value is HabitVerdict =>
  typeof value === "object" &&
  value != null &&
  typeof (value as HabitVerdict).fixed === "boolean" &&
  typeof (value as HabitVerdict).faithful === "boolean";

export const parsedVerdicts = (content: string, count: number) => {
  const start = content.indexOf("[");
  const end = content.lastIndexOf("]");
  if (start === -1 || end < start) {
    return null;
  }

  try {
    const items = JSON.parse(content.slice(start, end + 1)) as unknown[];
    const verdicts = items.filter(isHabitVerdict);
    return verdicts.length === count ? verdicts : null;
  } catch {
    return null;
  }
};

const askJudge = async (
  paragraph: Paragraph,
  replacement: string,
  { complete, guide }: { complete: Complete; guide: string },
) => {
  const completion = await complete({
    messages: judgeMessages(paragraph, replacement, guide),
    maxOutputTokens: 1500,
    temperature: 0,
    reasoning: "low",
  });
  return {
    verdicts: parsedVerdicts(completion.content, paragraph.marks.length),
    costUsd: completion.costUsd ?? 0,
  };
};

export const judgeRewrite = async (
  paragraph: Paragraph,
  replacement: string,
  judge: { complete: Complete; guide: string },
): Promise<Judgement> => {
  if (paragraph.marks.length === 0) {
    return { verdicts: [], costUsd: 0 };
  }

  const first = await askJudge(paragraph, replacement, judge);
  const answer =
    first.verdicts == null
      ? await askJudge(paragraph, replacement, judge)
      : first;
  if (answer.verdicts == null) {
    throw new Error(`The judge did not grade every habit in ${paragraph.id}`);
  }

  return {
    verdicts: answer.verdicts,
    costUsd: first.costUsd + (answer === first ? 0 : answer.costUsd),
  };
};
