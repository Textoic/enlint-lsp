import { sentencesIn, type Sentence } from "../../src/rewrite/index.js";
import { spanOf, type Paragraph, type Span } from "./fixture.js";

export type Scored = {
  marks: { guideline: string; caught: boolean }[];
  changedTargets: number;
  changedClean: number;
  cleanSentences: number;
  issuesBefore: number;
  issuesAfter: number;
};

const squeeze = (text: string) => text.replace(/\s+/gu, " ").trim();

const overlaps = (sentence: Sentence, span: Span) =>
  sentence.start < span.end && span.start < sentence.end;

export const scoreRewrite = (
  paragraph: Paragraph,
  replacement: string,
  issuesIn: (text: string) => number,
): Scored => {
  const sentences = sentencesIn(paragraph.text);
  const output = squeeze(replacement);
  const changed = (sentence: Sentence) =>
    !output.includes(squeeze(sentence.text));
  const spans = paragraph.marks.map((mark) => spanOf(paragraph.text, mark));
  const isTarget = (sentence: Sentence) =>
    spans.some((span) => overlaps(sentence, span));
  const clean = sentences.filter((sentence) => !isTarget(sentence));
  return {
    marks: paragraph.marks.map(({ guideline }, at) => ({
      guideline,
      caught: sentences
        .filter((sentence) => overlaps(sentence, spans[at]))
        .some(changed),
    })),
    changedTargets: sentences.filter(isTarget).filter(changed).length,
    changedClean: clean.filter(changed).length,
    cleanSentences: clean.length,
    issuesBefore: issuesIn(paragraph.text),
    issuesAfter: issuesIn(replacement),
  };
};
