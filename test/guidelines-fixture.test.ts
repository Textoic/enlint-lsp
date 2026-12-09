import assert from "node:assert/strict";
import { describe, it } from "node:test";
import lint, { configForPreset } from "@textoic/enlint";
import { loadParser } from "../src/node/index.js";
import { styleGuide } from "../src/rewrite/index.js";
import {
  guidelineSections,
  readParagraphs,
  spanOf,
} from "../eval/guidelines/fixture.js";

const paragraphs = readParagraphs();
const sections = guidelineSections(styleGuide);
const marks = paragraphs.flatMap(({ marks: found }) => found);

describe("the guideline eval paragraphs", () => {
  it("quote only words that are in their paragraph", () => {
    paragraphs.forEach((paragraph) => {
      paragraph.marks.forEach((mark) => {
        assert.doesNotThrow(() => spanOf(paragraph.text, mark), mark.quote);
      });
    });
  });

  it("name only guidelines that the style guide has", () => {
    marks.forEach(({ guideline }) => {
      assert.ok(sections.has(guideline), guideline);
    });
  });

  it("mark every guideline at least three times", () => {
    [...sections.keys()].forEach((guideline) => {
      const count = marks.filter((mark) => mark.guideline === guideline).length;
      assert.ok(count >= 3, `${guideline}: ${count}`);
    });
  });

  it("keep some paragraphs with no habit at all", () => {
    assert.ok(paragraphs.some((paragraph) => paragraph.marks.length === 0));
  });

  it("have no issue that enlint itself flags", async () => {
    const parser = await loadParser();
    paragraphs.forEach(({ id, text }) => {
      assert.deepEqual(
        lint(parser(text), configForPreset("ai")).map(({ id: rule }) => rule),
        [],
        id,
      );
    });
  });
});
