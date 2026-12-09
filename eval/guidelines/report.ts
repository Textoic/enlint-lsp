import type { GuidelineMethod } from "../../src/rewrite/index.js";
import type { HabitVerdict } from "./judge.js";
import type { Scored } from "./score.js";

export type Row = {
  model: string;
  method: GuidelineMethod;
  run: number;
  paragraph: string;
  replacement: string;
  failed?: string;
  answer?: string;
  costUsd: number;
  judgeCostUsd: number;
  ms: number;
  scored: Scored;
  verdicts?: HabitVerdict[];
};

export type Arm = { model: string; method: GuidelineMethod };

const sum = (values: number[]) =>
  values.reduce((total, value) => total + value, 0);

const percent = (part: number, whole: number) =>
  `${Math.round((part / Math.max(1, whole)) * 100)}% (${part}/${whole})`;

const isGood = (verdict?: HabitVerdict) =>
  verdict?.fixed === true && verdict.faithful;

const goodFixes = (group: Row[]) => {
  const verdicts = group.flatMap(({ verdicts = [] }) => verdicts);
  return verdicts.length === 0
    ? "not judged"
    : percent(verdicts.filter(isGood).length, verdicts.length);
};

const issuesAdded = (group: Row[]) =>
  sum(
    group.map(({ scored }) =>
      Math.max(0, scored.issuesAfter - scored.issuesBefore),
    ),
  );

const averageSeconds = (group: Row[]) =>
  sum(group.map(({ ms }) => ms)) / 1000 / Math.max(1, group.length);

const armRow = (group: Row[], { model, method }: Arm) => {
  const marks = group.flatMap(({ scored }) => scored.marks);
  const caught = marks.filter(({ caught }) => caught).length;
  const clean = sum(group.map(({ scored }) => scored.changedClean));
  const cleanTotal = sum(group.map(({ scored }) => scored.cleanSentences));
  const failed = group.filter(({ failed }) => failed != null).length;
  const cost = sum(group.map(({ costUsd }) => costUsd));
  return `| ${model} | ${method} | ${percent(caught, marks.length)} | ${goodFixes(group)} | ${clean}/${cleanTotal} | ${issuesAdded(group)} | ${failed}/${group.length} | $${cost.toFixed(4)} | ${averageSeconds(group).toFixed(1)}s |`;
};

const rowsOf = (rows: Row[], { model, method }: Arm) =>
  rows.filter((row) => row.model === model && row.method === method);

const guidelineCell = (group: Row[], guideline: string) => {
  const marks = group
    .flatMap(({ scored, verdicts }) =>
      scored.marks.map((mark, at) => ({ ...mark, verdict: verdicts?.[at] })),
    )
    .filter((mark) => mark.guideline === guideline);
  const caught = marks.filter(({ caught }) => caught).length;
  const good = marks.filter(({ verdict }) => isGood(verdict)).length;
  const judged = marks.some(({ verdict }) => verdict != null);
  return judged
    ? `${caught}/${marks.length}, good ${good}`
    : `${caught}/${marks.length}`;
};

const armName = ({ model, method }: Arm) =>
  `${model.split("/").at(-1) ?? model} ${method}`;

export const reportOf = (rows: Row[], arms: Arm[], guidelines: string[]) => {
  const judgeCost = sum(rows.map(({ judgeCostUsd }) => judgeCostUsd));
  return [
    "| model | method | habits changed | good fixes (judge) | clean sentences changed | lint issues added | failed calls | cost | avg time |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...arms.map((arm) => armRow(rowsOf(rows, arm), arm)),
    "",
    `| guideline | ${arms.map(armName).join(" | ")} |`,
    `| --- |${arms.map(() => " --- |").join("")}`,
    ...guidelines.map(
      (guideline) =>
        `| ${guideline} | ${arms.map((arm) => guidelineCell(rowsOf(rows, arm), guideline)).join(" | ")} |`,
    ),
    "",
    `Judge cost: $${judgeCost.toFixed(4)}`,
  ].join("\n");
};
