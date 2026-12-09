import { mkdirSync, writeFileSync } from "node:fs";
import lint, { configForPreset } from "@textoic/enlint";
import { loadParser } from "../../src/node/index.js";
import {
  applyGuidelines,
  completionFor,
  styleGuide,
  type GuidelineMethod,
  type ReasoningEffort,
} from "../../src/rewrite/index.js";
import { here, keyFrom, readParagraphs, type Paragraph } from "./fixture.js";
import { judgeRewrite } from "./judge.js";
import { reportOf, type Arm, type Row } from "./report.js";
import { scoreRewrite } from "./score.js";

const usage = `Usage: node --import tsx/esm eval/guidelines/run.ts --models a,b [--methods sentences,passage] [--runs 1] [--reasoning none|low|medium|high] [--judge model] [--env path]

Sends every paragraph of eval/guidelines/paragraphs.json to each model through OpenRouter.
Reads the key from OPENROUTER_KEY, or from the env file given (default: the workspace .env).`;

const argv = process.argv.slice(2);
const option = (name: string, fallback: string) => {
  const at = argv.indexOf(`--${name}`);
  return at === -1 ? fallback : argv[at + 1];
};

const models = option("models", "").split(",").filter(Boolean);
if (models.length === 0) {
  console.log(usage);
  process.exit(1);
}

const methods = option("methods", "sentences").split(",") as GuidelineMethod[];
const runs = Number(option("runs", "1"));
const reasoning = option("reasoning", "none") as ReasoningEffort;
const judgeModel = option("judge", "");
const apiKey = keyFrom(option("env", here("../../../.env")));
const paragraphs = readParagraphs();
const parser = await loadParser();
const everyRule = configForPreset("ai");
const issuesIn = (text: string) => lint(parser(text), everyRule).length;

const openRouter = (model: string) =>
  completionFor({ kind: "openrouter", model, apiKey });

const judged = async (paragraph: Paragraph, replacement: string) => {
  if (judgeModel === "") {
    return { judgeCostUsd: 0 };
  }

  const { verdicts, costUsd } = await judgeRewrite(paragraph, replacement, {
    complete: openRouter(judgeModel),
    guide: styleGuide,
  });
  return { verdicts, judgeCostUsd: costUsd };
};

const runOne = async (
  arm: Arm,
  run: number,
  paragraph: Paragraph,
): Promise<Row> => {
  const began = Date.now();
  const rewrite = await applyGuidelines(paragraph.text, {
    complete: openRouter(arm.model),
    method: arm.method,
    reasoning,
  });
  const ms = Date.now() - began;
  return {
    ...arm,
    run,
    paragraph: paragraph.id,
    replacement: rewrite.replacement,
    ...(rewrite.failed == null
      ? {}
      : { failed: rewrite.failed, answer: rewrite.completion.content }),
    costUsd: rewrite.completion.costUsd ?? 0,
    ms,
    scored: scoreRewrite(paragraph, rewrite.replacement, issuesIn),
    ...(await judged(paragraph, rewrite.replacement)),
  };
};

const runArm = async (arm: Arm, run: number) => {
  const done = await Promise.all(
    paragraphs.map((paragraph) =>
      runOne(arm, run, paragraph).catch((error: unknown) => {
        console.error(
          `${arm.model} ${arm.method} ${paragraph.id}: ${String(error)}`,
        );
        return null;
      }),
    ),
  );
  console.error(`done: ${arm.model} ${arm.method} run ${run + 1}`);
  return done.filter((row): row is Row => row != null);
};

const arms: Arm[] = models.flatMap((model) =>
  methods.map((method) => ({ model, method })),
);
const jobs = arms.flatMap((arm) =>
  Array.from({ length: runs }, (_, run) => ({ arm, run })),
);
const rows = await jobs.reduce(
  async (previous: Promise<Row[]>, { arm, run }) => [
    ...(await previous),
    ...(await runArm(arm, run)),
  ],
  Promise.resolve([]),
);

const stamp = new Date().toISOString().replace(/[:.]/gu, "-").slice(0, 19);
mkdirSync(here("./results"), { recursive: true });
writeFileSync(
  here(`./results/${stamp}.json`),
  `${JSON.stringify(rows, null, 2)}\n`,
);

const guidelines = [
  ...new Set(
    paragraphs.flatMap(({ marks }) => marks.map(({ guideline }) => guideline)),
  ),
];
console.log(
  `Results: eval/guidelines/results/${stamp}.json (${runs} run(s) each, reasoning ${reasoning}, judge ${judgeModel || "none"})\n`,
);
console.log(reportOf(rows, arms, guidelines));
