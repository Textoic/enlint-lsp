import assert from "node:assert/strict";
import type { LintError } from "@textoic/enlint/types";
import { describe, it } from "node:test";
import {
  applyEdits,
  applyGuidelines,
  fixThenApplyGuidelines,
  guidelineBlocks,
  preferringNoReasoning,
  ProviderError,
  guidelinePassageMessages,
  guidelineSentenceMessages,
  parsedEdits,
  rewriteMessages,
  sentencesIn,
  styleGuide,
  type Complete,
  type CompletionRequest,
} from "../src/rewrite/index.js";

const passage =
  "Here's the problem: the cache never expires. We tried three fixes.\n\nThat's the whole game.";

const answering =
  (content: string): Complete =>
  () =>
    Promise.resolve({ content, truncated: false });

describe("sentencesIn", () => {
  it("splits on sentence ends and paragraph breaks and keeps offsets", () => {
    const sentences = sentencesIn(passage);
    assert.deepEqual(
      sentences.map(({ text }) => text),
      [
        "Here's the problem: the cache never expires.",
        "We tried three fixes.",
        "That's the whole game.",
      ],
    );
    sentences.forEach(({ start, end, text }) =>
      assert.equal(passage.slice(start, end), text),
    );
  });
});

describe("parsedEdits", () => {
  it("reads a JSON list, fenced or not", () => {
    assert.deepEqual(parsedEdits('```json\n[{"from": 1, "text": "x"}]\n```'), [
      { from: 1, text: "x" },
    ]);
    assert.deepEqual(parsedEdits("[]"), []);
  });

  it("refuses an answer that is not a list of edits", () => {
    assert.equal(parsedEdits("The passage is fine."), null);
    assert.equal(parsedEdits('[{"text": "no number"}]'), null);
  });
});

describe("applyEdits", () => {
  const sentences = sentencesIn(passage);

  it("replaces only the sentences named and keeps the paragraph break", () => {
    assert.equal(
      applyEdits(passage, sentences, [
        { from: 1, text: "The cache never expires." },
      ]),
      "The cache never expires. We tried three fixes.\n\nThat's the whole game.",
    );
  });

  it("deletes a sentence given empty text", () => {
    assert.equal(
      applyEdits(passage, sentences, [{ from: 3, text: "" }]),
      "Here's the problem: the cache never expires. We tried three fixes.",
    );
  });

  it("ignores edits outside the passage and overlapping edits", () => {
    assert.equal(
      applyEdits(passage, sentences, [
        { from: 9, text: "nowhere" },
        { from: 1, to: 2, text: "One." },
        { from: 2, text: "Two." },
      ]),
      "One.\n\nThat's the whole game.",
    );
  });
});

describe("applyEdits on text it does not touch", () => {
  it("keeps indentation, hard breaks and code blocks when there are no edits", () => {
    const text =
      "- Item one.\n  - Nested item.\n\nLine one  \nLine two.\n\n    indented code";
    assert.equal(applyEdits(text, sentencesIn(text), []), text);
  });

  it("closes the gap where a sentence in the middle of a line is deleted", () => {
    const text = "One.  Two. Three.\n  - Four.";
    assert.equal(
      applyEdits(text, sentencesIn(text), [{ from: 2, text: "" }]),
      "One.  Three.\n  - Four.",
    );
  });

  it("ignores an edit whose range runs backwards", () => {
    const text = "One. Two. Three. Four. Five.";
    assert.equal(
      applyEdits(text, sentencesIn(text), [{ from: 4, to: 2, text: "X." }]),
      text,
    );
  });
});

describe("guidelineBlocks", () => {
  it("packs whole paragraphs up to the word limit", () => {
    const text = "One two three.\n\nFour five six.\n\nSeven eight nine.";
    assert.deepEqual(
      guidelineBlocks(text, { maxWords: 6, maxChars: 1000, maxProblems: 1 }),
      [
        { start: 0, end: 30 },
        { start: 32, end: 49 },
      ],
    );
  });
});

describe("prompts", () => {
  it("sends the style guide verbatim in both methods", () => {
    const [passageSystem] = guidelinePassageMessages(passage);
    const [sentenceSystem] = guidelineSentenceMessages(sentencesIn(passage));
    assert.ok(passageSystem.content.endsWith(styleGuide));
    assert.ok(sentenceSystem.content.endsWith(styleGuide));
  });

  it("leaves the style guide out of the issue pass when none is given", () => {
    const [system] = rewriteMessages({
      passage,
      problems: [],
      offset: 0,
    });
    assert.ok(!system.content.includes("style guide"));
  });
});

describe("applyGuidelines", () => {
  it("applies sentence edits by default", async () => {
    const result = await applyGuidelines(passage, {
      complete: answering(
        '[{"from": 3, "text": "", "guideline": "Verdict closers"}]',
      ),
    });
    assert.equal(
      result.replacement,
      "Here's the problem: the cache never expires. We tried three fixes.",
    );
    assert.equal(result.edits?.length, 1);
  });

  it("keeps the passage when the answer is not a list", async () => {
    const result = await applyGuidelines(passage, {
      complete: answering("Sure! Here it is."),
    });
    assert.equal(result.replacement, passage);
    assert.ok(result.failed != null);
  });

  it("returns the model's passage in passage mode", async () => {
    const result = await applyGuidelines(passage, {
      complete: answering("The cache never expires."),
      method: "passage",
    });
    assert.equal(result.replacement, "The cache never expires.");
  });
});

describe("fixThenApplyGuidelines", () => {
  const problems = [
    { id: "no-bad-words", start: 0, end: 4, message: "m" },
  ] as LintError[];

  const scripted =
    (answers: string[], seen: CompletionRequest[]): Complete =>
    (request) => {
      seen.push(request);
      return Promise.resolve({
        content: answers[seen.length - 1] ?? "",
        truncated: false,
        costUsd: 0.001,
      });
    };

  it("stops after the fix when the guidelines are not asked for", async () => {
    const seen: CompletionRequest[] = [];
    const answer = await fixThenApplyGuidelines(
      {
        passage: "Utilize it. That's the whole game.",
        problems,
        guidelines: false,
      },
      { complete: scripted(["Use it. That's the whole game."], seen) },
    );
    assert.equal(seen.length, 1);
    assert.ok(!seen[0].messages[0].content.includes("# Style guidelines"));
    assert.equal(answer.replacement, "Use it. That's the whole game.");
  });

  it("applies the guidelines to the fixed text, not to the original", async () => {
    const seen: CompletionRequest[] = [];
    const answer = await fixThenApplyGuidelines(
      {
        passage: "Utilize it. That's the whole game.",
        problems,
        guidelines: true,
      },
      {
        complete: scripted(
          [
            "Use it. That's the whole game.",
            '[{"from": 2, "text": "", "guideline": "Verdict closers"}]',
          ],
          seen,
        ),
      },
    );
    assert.equal(seen.length, 2);
    assert.match(seen[1].messages[1].content, /1\. Use it\./u);
    assert.equal(seen[1].reasoning, "none");
    assert.equal(answer.replacement, "Use it.");
    assert.equal(answer.costUsd, 0.002);
  });

  it("runs only the guidelines when there is nothing to fix", async () => {
    const seen: CompletionRequest[] = [];
    const answer = await fixThenApplyGuidelines(
      {
        passage: "Use it. That's the whole game.",
        problems: [],
        guidelines: true,
      },
      {
        complete: scripted(
          ['[{"from": 2, "text": "", "guideline": "Verdict closers"}]'],
          seen,
        ),
      },
    );
    assert.equal(seen.length, 1);
    assert.equal(answer.replacement, "Use it.");
  });

  it("keeps the fix and says why when the guideline answer is unusable", async () => {
    const answer = await fixThenApplyGuidelines(
      { passage: "Utilize it.", problems, guidelines: true },
      { complete: scripted(["Use it.", "no list here"], []) },
    );
    assert.equal(answer.replacement, "Use it.");
    assert.equal(
      answer.guidelinesFailed,
      "the model did not answer with a list of edits",
    );
  });

  it("keeps the paid fix when the guideline call fails", async () => {
    let calls = 0;
    const answer = await fixThenApplyGuidelines(
      { passage: "Utilize it.", problems, guidelines: true },
      {
        complete: () => {
          calls += 1;
          return calls === 1
            ? Promise.resolve({
                content: "Use it.",
                truncated: false,
                costUsd: 0.001,
              })
            : Promise.reject(new ProviderError("down", 502, 503));
        },
      },
    );
    assert.equal(answer.replacement, "Use it.");
    assert.equal(answer.costUsd, undefined);
    assert.match(answer.guidelinesFailed ?? "", /failed/u);
  });

  it("keeps the fix when the guideline answer is cut off", async () => {
    let calls = 0;
    const answer = await fixThenApplyGuidelines(
      { passage: "Utilize it.", problems, guidelines: true },
      {
        method: "passage",
        complete: () => {
          calls += 1;
          return Promise.resolve(
            calls === 1
              ? { content: "Use it.", truncated: false, costUsd: 0.001 }
              : { content: "Us", truncated: true, costUsd: 0.001 },
          );
        },
      },
    );
    assert.equal(answer.replacement, "Use it.");
    assert.equal(answer.costUsd, 0.002);
    assert.match(answer.guidelinesFailed ?? "", /ran out of room/u);
  });
});

describe("preferringNoReasoning", () => {
  it("retries with the provider's default when reasoning cannot be turned off", async () => {
    const seen: CompletionRequest[] = [];
    const complete = preferringNoReasoning((request) => {
      seen.push(request);
      return request.reasoning === "none"
        ? Promise.reject(new ProviderError("answered 400", 502, 400))
        : Promise.resolve({ content: "ok", truncated: false });
    });
    const answer = await complete({ messages: [], maxOutputTokens: 10 });
    assert.equal(answer.content, "ok");
    assert.deepEqual(
      seen.map(({ reasoning }) => reasoning),
      ["none", undefined],
    );
  });

  it("does not retry other failures", async () => {
    const complete = preferringNoReasoning(() =>
      Promise.reject(new ProviderError("down", 502, 503)),
    );
    await assert.rejects(
      complete({ messages: [], maxOutputTokens: 10 }),
      /down/u,
    );
  });
});
