import type { LintError } from "@textoic/enlint/types";
import {
  applyGuidelines,
  type GuidelineMethod,
  type GuidelineRewrite,
} from "./guidelines.js";
import { cleanedAnswer, outputTokensFor, rewriteMessages } from "./prompt.js";
import {
  ProviderError,
  type Complete,
  type CompletionRequest,
} from "./providers.js";

export type FixRequest = {
  passage: string;
  problems: LintError[];
  guidelines: boolean;
};

export type FixAnswer = {
  replacement: string;
  truncated: boolean;
  costUsd?: number;
  guidelinesFailed?: string;
};

export type FixDependencies = {
  complete: Complete;
  guide?: string;
  method?: GuidelineMethod;
  signal?: AbortSignal;
};

const refusesToTurnReasoningOff = (cause: unknown) =>
  cause instanceof ProviderError && cause.upstreamStatus === 400;

export const preferringNoReasoning =
  (complete: Complete): Complete =>
  async (request: CompletionRequest) => {
    try {
      return await complete({ ...request, reasoning: "none" });
    } catch (cause) {
      if (refusesToTurnReasoningOff(cause)) {
        return complete(request);
      }

      throw cause;
    }
  };

const fixProblems = async (
  { passage, problems }: FixRequest,
  { complete, signal }: FixDependencies,
): Promise<FixAnswer> => {
  if (problems.length === 0) {
    return { replacement: passage, truncated: false, costUsd: 0 };
  }

  const completion = await complete({
    messages: rewriteMessages({ passage, problems, offset: 0 }),
    maxOutputTokens: outputTokensFor(passage),
    temperature: 0.3,
    signal,
  });
  return {
    replacement: cleanedAnswer(completion.content),
    truncated: completion.truncated,
    ...(completion.costUsd == null ? {} : { costUsd: completion.costUsd }),
  };
};

const summedCost = (one?: number, other?: number) =>
  one == null || other == null ? undefined : one + other;

const withoutTheGuidelines = (
  fixed: FixAnswer,
  reason: string,
  costUsd?: number,
): FixAnswer => ({
  replacement: fixed.replacement,
  truncated: false,
  ...(costUsd == null ? {} : { costUsd }),
  guidelinesFailed: reason,
});

const failureReason = (cause: unknown) =>
  cause instanceof Error && cause.message !== ""
    ? `the model call failed (${cause.message})`
    : "the model call failed";

const isAbort = (cause: unknown, signal?: AbortSignal) =>
  signal?.aborted === true ||
  (cause instanceof Error && cause.name === "AbortError");

const guidedFrom = (fixed: FixAnswer, applied: GuidelineRewrite): FixAnswer => {
  const costUsd = summedCost(fixed.costUsd, applied.completion.costUsd);
  if (applied.completion.truncated) {
    return withoutTheGuidelines(
      fixed,
      "the model ran out of room before finishing",
      costUsd,
    );
  }

  return applied.failed == null
    ? {
        replacement: applied.replacement,
        truncated: false,
        ...(costUsd == null ? {} : { costUsd }),
      }
    : withoutTheGuidelines(fixed, applied.failed, costUsd);
};

const skipsTheGuidelines = (request: FixRequest, fixed: FixAnswer) =>
  !request.guidelines || fixed.truncated || fixed.replacement.trim() === "";

export const guidelinesAfterFix = async (
  fixed: FixAnswer,
  dependencies: FixDependencies,
  keepsTheFixOnFailure: boolean,
): Promise<FixAnswer> => {
  try {
    const applied = await applyGuidelines(fixed.replacement, {
      ...dependencies,
      complete: preferringNoReasoning(dependencies.complete),
    });
    return guidedFrom(fixed, applied);
  } catch (cause) {
    if (isAbort(cause, dependencies.signal) || !keepsTheFixOnFailure) {
      throw cause;
    }

    return withoutTheGuidelines(fixed, failureReason(cause));
  }
};

export const fixThenApplyGuidelines = async (
  request: FixRequest,
  dependencies: FixDependencies,
): Promise<FixAnswer> => {
  const fixed = await fixProblems(request, dependencies);
  return skipsTheGuidelines(request, fixed)
    ? fixed
    : guidelinesAfterFix(fixed, dependencies, request.problems.length > 0);
};
