import { defaultChunkLimits, type ChunkLimits } from "./chunks.js";
import {
  cleanedAnswer,
  outputTokensFor,
  paragraphsIn,
  type Span,
} from "./prompt.js";
import type {
  ChatMessage,
  Complete,
  Completion,
  ReasoningEffort,
} from "./providers.js";
import { styleGuide } from "./style-guide.js";

export type GuidelineMethod = "passage" | "sentences";

export const guidelineMethods: GuidelineMethod[] = ["passage", "sentences"];

const wordsIn = (text: string) => (text.match(/\S+/gu) ?? []).length;

const joinsTheBlock = (
  text: string,
  block: Span,
  paragraph: Span,
  limits: ChunkLimits,
) =>
  wordsIn(text.slice(block.start, paragraph.end)) <= limits.maxWords &&
  paragraph.end - block.start <= limits.maxChars;

export const guidelineBlocks = (
  text: string,
  limits: ChunkLimits = defaultChunkLimits,
): Span[] =>
  paragraphsIn(text).reduce((blocks: Span[], paragraph) => {
    const last = blocks.at(-1);
    if (last != null && joinsTheBlock(text, last, paragraph, limits)) {
      return [
        ...blocks.slice(0, -1),
        { start: last.start, end: paragraph.end },
      ];
    }

    return [...blocks, paragraph];
  }, []);

const passageSystem = (guide: string) =>
  `You are an English editor. You are given a passage and the style guidelines you edit by. Apply the guidelines to the passage. Return only the edited passage, with its paragraph breaks and Markdown formatting: no preamble, no notes, no quotation marks or code fences around it. If no sentence shows a habit from the guidelines, return the passage unchanged.

${guide}`;

export const guidelinePassageMessages = (
  passage: string,
  guide: string = styleGuide,
): ChatMessage[] => [
  { role: "system", content: passageSystem(guide) },
  {
    role: "user",
    content: `The passage to edit:\n\n${passage}\n\nReturn the edited passage and nothing else.`,
  },
];

export type Sentence = Span & { text: string };

const sentenceEnds = /(?<=[.!?]["'”’)\]]*)\s+(?=\S)|\s*\n\s*/gu;

export const sentencesIn = (passage: string): Sentence[] => {
  const gaps = [...passage.matchAll(sentenceEnds)].map(
    ({ index, 0: found }) => ({ from: index, to: index + found.length }),
  );
  const starts = [0, ...gaps.map(({ to }) => to)];
  const ends = [...gaps.map(({ from }) => from), passage.length];
  return starts
    .map((start, at) => ({
      start,
      end: ends[at],
      text: passage.slice(start, ends[at]),
    }))
    .filter(({ text }) => text.trim() !== "");
};

const numbered = (sentences: Sentence[]) =>
  sentences.map(({ text }, at) => `${at + 1}. ${text}`).join("\n");

const sentencesSystem = (guide: string) =>
  `You are an English editor. You are given numbered sentences of a passage and the style guidelines you edit by. Find the sentences that show a habit from the guidelines and rewrite only those.

Reply with a JSON list and nothing else. Each item replaces one sentence, or a run of neighbouring sentences, by their numbers, and names the guideline it applies:
[{"from": 4, "text": "the new sentence 4", "guideline": "Verdict closers"}, {"from": 7, "to": 8, "text": "the new text of sentences 7 and 8", "guideline": "Clipped runs"}]
Leave "to" out when you replace one sentence. An empty "text" deletes the sentences. Do not list a sentence you leave as it is. Reply [] when no sentence shows a habit.

${guide}`;

export const guidelineSentenceMessages = (
  sentences: Sentence[],
  guide: string = styleGuide,
): ChatMessage[] => [
  { role: "system", content: sentencesSystem(guide) },
  { role: "user", content: numbered(sentences) },
];

export type SentenceEdit = {
  from: number;
  to?: number;
  text: string;
  guideline?: string;
};

const isEdit = (value: unknown): value is SentenceEdit => {
  const edit = value as Partial<SentenceEdit> | null;
  return (
    typeof edit === "object" &&
    edit != null &&
    Number.isInteger(edit.from) &&
    typeof edit.text === "string" &&
    (edit.to == null || Number.isInteger(edit.to))
  );
};

const jsonListIn = (answer: string) => {
  const cleaned = cleanedAnswer(answer);
  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");
  return start === -1 || end < start ? null : cleaned.slice(start, end + 1);
};

export const parsedEdits = (answer: string): SentenceEdit[] | null => {
  const list = jsonListIn(answer);
  try {
    const parsed: unknown = list == null ? null : JSON.parse(list);
    return Array.isArray(parsed) && parsed.every(isEdit) ? parsed : null;
  } catch {
    return null;
  }
};

const lastOf = ({ from, to }: SentenceEdit) => Math.max(from, to ?? from);

const isInside = (count: number) => (edit: SentenceEdit) =>
  edit.from >= 1 &&
  (edit.to ?? edit.from) >= edit.from &&
  lastOf(edit) <= count;

const byFrom = (one: SentenceEdit, other: SentenceEdit) =>
  one.from - other.from;

const withoutOverlaps = (edits: SentenceEdit[]) =>
  edits.reduce(
    (kept: SentenceEdit[], edit) =>
      kept.length > 0 && edit.from <= lastOf(kept[kept.length - 1])
        ? kept
        : [...kept, edit],
    [],
  );

export const usableEdits = (edits: SentenceEdit[], count: number) =>
  withoutOverlaps(edits.filter(isInside(count)).sort(byFrom));

const spanOf = (sentences: Sentence[], edit: SentenceEdit): Span => ({
  start: sentences[edit.from - 1].start,
  end: sentences[lastOf(edit) - 1].end,
});

const isLineSpace = (character: string | undefined) =>
  character === " " || character === "\t";

const spaceStartBefore = (text: string, start: number) => {
  let at = start;
  while (at > 0 && isLineSpace(text[at - 1])) {
    at -= 1;
  }

  return at;
};

const spaceEndAfter = (text: string, end: number) => {
  let at = end;
  while (isLineSpace(text[at])) {
    at += 1;
  }

  return at;
};

const deletedSpan = (text: string, { start, end }: Span): Span => {
  const after = spaceEndAfter(text, end);
  if (after === text.length) {
    return { start: text.slice(0, start).trimEnd().length, end };
  }

  return text[after] === "\n"
    ? { start: spaceStartBefore(text, start), end }
    : { start, end: after };
};

const replacedSpan = (text: string, edit: SentenceEdit, span: Span) =>
  edit.text.trim() === "" ? deletedSpan(text, span) : span;

export const applyEdits = (
  passage: string,
  sentences: Sentence[],
  edits: SentenceEdit[],
) =>
  [...usableEdits(edits, sentences.length)].reverse().reduce((text, edit) => {
    const { start, end } = replacedSpan(text, edit, spanOf(sentences, edit));
    return `${text.slice(0, start)}${edit.text.trim()}${text.slice(end)}`;
  }, passage);

export type GuidelineRewrite = {
  original: string;
  replacement: string;
  edits?: SentenceEdit[];
  completion: Completion;
  failed?: string;
};

export type GuidelineDependencies = {
  complete: Complete;
  guide?: string;
  method?: GuidelineMethod;
  model?: string;
  signal?: AbortSignal;
  temperature?: number;
  reasoning?: ReasoningEffort;
};

const sentenceOutputTokens = (passage: string) =>
  Math.min(4000, Math.ceil(passage.length / 2) + 1200);

const byPassage = async (
  passage: string,
  {
    complete,
    guide,
    signal,
    temperature = 0.2,
    reasoning,
  }: GuidelineDependencies,
): Promise<GuidelineRewrite> => {
  const completion = await complete({
    messages: guidelinePassageMessages(passage, guide),
    maxOutputTokens: outputTokensFor(passage),
    temperature,
    reasoning,
    signal,
  });
  return {
    original: passage,
    replacement: cleanedAnswer(completion.content),
    completion,
  };
};

const bySentences = async (
  passage: string,
  {
    complete,
    guide,
    signal,
    temperature = 0.2,
    reasoning,
  }: GuidelineDependencies,
): Promise<GuidelineRewrite> => {
  const sentences = sentencesIn(passage);
  const completion = await complete({
    messages: guidelineSentenceMessages(sentences, guide),
    maxOutputTokens: sentenceOutputTokens(passage),
    temperature,
    reasoning,
    signal,
  });
  const edits = parsedEdits(completion.content);
  return edits == null
    ? {
        original: passage,
        replacement: passage,
        completion,
        failed: completion.truncated
          ? "the model ran out of room before finishing its list of edits"
          : "the model did not answer with a list of edits",
      }
    : {
        original: passage,
        replacement: applyEdits(passage, sentences, edits),
        edits: usableEdits(edits, sentences.length),
        completion,
      };
};

export const applyGuidelines = (
  passage: string,
  dependencies: GuidelineDependencies,
): Promise<GuidelineRewrite> =>
  (dependencies.method ?? "sentences") === "passage"
    ? byPassage(passage, dependencies)
    : bySentences(passage, dependencies);
