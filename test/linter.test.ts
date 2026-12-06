import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveConfig, toEnlintConfig } from "../src/config.js";
import { DocumentLinter } from "../src/linter.js";
import { loadParser } from "../src/node/index.js";

const dialectRuns = async (text: string, locale?: string) => {
  const parser = await loadParser();
  const config = toEnlintConfig(resolveConfig({ locale }));
  return new DocumentLinter(parser).lint(text, config);
};

const dialectProblems = (problems: { id: string }[]) =>
  problems.filter(({ id }) => id === "no-mixed-dialects").length;

describe("the dialect of a document", () => {
  it("is detected from the text when the locale is auto", async () => {
    const run = await dialectRuns("The colour of the theatre faded.");
    assert.equal(run.locale, "en-GB");
    assert.equal(run.localeDetected, true);
    assert.equal(dialectProblems(run.problems), 0);
  });

  it("follows a locale the writer chose", async () => {
    const run = await dialectRuns("The colour of the theatre faded.", "en-US");
    assert.equal(run.locale, "en-US");
    assert.equal(run.localeDetected, false);
    assert.equal(dialectProblems(run.problems), 2);
  });
});
