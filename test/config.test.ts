import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  hasOwnRules,
  ignoredCasesIn,
  resetToPreset,
  resolveConfig,
  switchPreset,
  severityIn,
  toEnlintConfig,
  withIgnoredCase,
  withoutIgnoredCase,
  withSeverity,
} from "../src/config.js";

describe("resolveConfig", () => {
  it("starts from the human preset", () => {
    const { preset, rules, locale } = resolveConfig();
    assert.equal(preset, "human");
    assert.equal(locale, "auto");
    assert.equal(rules["no-passive-sentences"]?.severity, "warn");
    assert.equal(rules["no-convoluted-sentences"]?.severity, "info");
    assert.equal(rules["no-similes"], undefined);
    assert.equal(rules["no-triads"], undefined);
  });

  it("adds the AI-mannerism rules with the ai preset", () => {
    const { rules } = resolveConfig({ extends: "ai" });
    assert.equal(rules["no-similes"]?.severity, "info");
    assert.equal(rules["no-triads"]?.severity, "warn");
    assert.equal(rules["no-absolute-phrases"]?.severity, "warn");
  });

  it("reads recommended as the human preset", () => {
    assert.deepEqual(
      resolveConfig({ extends: "recommended" }).rules,
      resolveConfig().rules,
    );
  });

  it("sets every split rule through the old sentence-structure id", () => {
    const { rules, problems } = resolveConfig({
      extends: "ai",
      rules: { "no-bad-sentence-structures": "off", "no-triads": "info" },
    });
    assert.deepEqual(problems, []);
    assert.equal(rules["no-staged-examples"], undefined);
    assert.equal(rules["no-not-just-but"], undefined);
    assert.equal(rules["no-triads"]?.severity, "info");
  });

  it("loads a rule moved to the style guide without a problem", () => {
    const { rules, problems } = resolveConfig({
      extends: "ai",
      rules: { "no-staccato-runs": "error", "no-vague-actors": "off" },
    });
    assert.deepEqual(problems, []);
    assert.ok(!Object.keys(rules).includes("no-staccato-runs"));
    assert.equal(rules["no-triads"]?.severity, "warn");
  });

  it("turns every rule on with the all preset", () => {
    const { rules } = resolveConfig({ extends: "all" });
    assert.equal(rules["no-mixed-dialects"]?.severity, "warn");
  });

  it("lets a later layer override severity and merge options", () => {
    const { rules } = resolveConfig(
      {
        rules: {
          "no-high-lexical-density": ["info", { nounPercentage: 45 }],
        },
      },
      {
        rules: {
          "no-high-lexical-density": ["error", { minimumWords: 12 }],
          "no-passive-sentences": "off",
        },
      },
    );
    assert.deepEqual(rules["no-high-lexical-density"], {
      severity: "error",
      options: { nounPercentage: 45, minimumWords: 12 },
      ignore: [],
    });
    assert.equal(rules["no-passive-sentences"], undefined);
  });

  it("unions ignored cases across layers", () => {
    const { rules } = resolveConfig(
      { rules: { "no-bad-words": ["warn", { ignore: ["delve into"] }] } },
      {
        rules: {
          "no-bad-words": ["warn", { ignore: ["utilize", "delve into"] }],
        },
      },
    );
    assert.deepEqual(rules["no-bad-words"]?.ignore, ["delve into", "utilize"]);
  });

  it("reports unknown rules and severities without failing", () => {
    const { problems, rules } = resolveConfig({
      rules: {
        "no-such-rule": "warn",
        "no-similes": "loud" as never,
      },
    });
    assert.equal(problems.length, 2);
    assert.equal(rules["no-similes"], undefined);
  });
});

describe("toEnlintConfig", () => {
  it("passes options, ignores and the locale to enlint", () => {
    const config = toEnlintConfig(
      resolveConfig({
        locale: "en-GB",
        rules: {
          "no-high-lexical-density": ["warn", { nounPercentage: 45 }],
          "no-explained-intensifiers": ["warn", { ignore: ["dirty"] }],
          "no-similes": "off",
        },
      }),
    );
    assert.equal(config.locale, "en-GB");
    assert.deepEqual(config["no-high-lexical-density"], { nounPercentage: 45 });
    assert.equal(config["no-explained-intensifiers"], true);
    assert.equal(config["no-similes"], undefined);
    assert.deepEqual(config.ignore, { "no-explained-intensifiers": ["dirty"] });
  });
});

describe("config edits", () => {
  it("adds and removes an ignored case without touching severity", () => {
    const start = { rules: { "no-bad-words": "error" as const } };
    const ignored = withIgnoredCase(start, "no-bad-words", "delve into");
    assert.deepEqual(ignoredCasesIn(ignored, "no-bad-words"), ["delve into"]);
    assert.equal(severityIn(ignored, "no-bad-words"), "error");
    const restored = withoutIgnoredCase(ignored, "no-bad-words", "delve into");
    assert.deepEqual(ignoredCasesIn(restored, "no-bad-words"), []);
  });

  it("changes severity and keeps the options", () => {
    const start = {
      rules: { "no-bad-words": ["warn", { ignore: ["utilize"] }] as never },
    };
    const off = withSeverity(start, "no-bad-words", "off");
    assert.equal(severityIn(off, "no-bad-words"), "off");
    assert.deepEqual(ignoredCasesIn(off, "no-bad-words"), ["utilize"]);
  });

  it("reports no severity for a rule the config does not name", () => {
    assert.equal(severityIn({}, "no-similes"), undefined);
  });
});

describe("rules kept per preset", () => {
  const human = {
    extends: "human" as const,
    locale: "en-GB",
    rules: { "no-similes": "warn" as const },
  };

  it("loads nothing for a preset that has no saved rules", () => {
    const ai = switchPreset(human, "ai");
    assert.equal(ai.extends, "ai");
    assert.deepEqual(ai.rules, {});
    assert.deepEqual(ai.presetRules, { human: { "no-similes": "warn" } });
    assert.equal(ai.locale, "en-GB");
  });

  it("gives each preset back its own rules", () => {
    const ai = switchPreset(human, "ai");
    const edited = withSeverity(ai, "no-passive-sentences", "off");
    const back = switchPreset(edited, "human");
    assert.deepEqual(back.rules, { "no-similes": "warn" });
    assert.deepEqual(back.presetRules, {
      ai: { "no-passive-sentences": "off" },
    });
    assert.deepEqual(switchPreset(back, "ai").rules, {
      "no-passive-sentences": "off",
    });
  });

  it("keeps the old recommended preset's rules as the human ones", () => {
    const old = {
      extends: "recommended" as const,
      rules: { "no-similes": "error" as const },
    };
    const ai = switchPreset(old, "ai");
    assert.deepEqual(switchPreset(ai, "human").rules, {
      "no-similes": "error",
    });
  });

  it("resets only the current preset", () => {
    const both = switchPreset(switchPreset(human, "ai"), "human");
    const withAi = {
      ...both,
      presetRules: { ai: { "no-triads": "off" as const } },
    };
    const reset = resetToPreset(withAi);
    assert.equal(hasOwnRules(reset), false);
    assert.deepEqual(reset.presetRules, { ai: { "no-triads": "off" } });
    assert.equal(resolveConfig(reset).rules["no-similes"], undefined);
  });

  it("is ignored when the config is resolved", () => {
    const resolved = resolveConfig({
      extends: "human",
      presetRules: { ai: { "no-passive-sentences": "error" } },
    });
    assert.equal(resolved.problems.length, 0);
    assert.equal(resolved.rules["no-passive-sentences"]?.severity, "warn");
  });
});
