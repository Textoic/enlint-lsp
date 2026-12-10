# Architecture and findings: enlint-lsp

This file is the only place in this repository where prose about the code is
allowed to live. The linter rejects comments in source files, so everything a
comment would have said belongs here. Newest entries at the top, dated, one
finding each.

## 2026-12-10, eval paragraphs from real model output

The owner judged the hand-written eval paragraphs too easy: any model scored
high on them. `eval/guidelines/paragraphs.json` now holds 24 paragraphs that
models released since August 2026 wrote themselves (21 with habits, 3 with
none). Each guideline is marked 3 to 6 times, and `SOURCES.md` lists where each
paragraph came from and the few words changed to clear enlint issues. The
scorer works sentence by sentence, so a mark quotes every sentence of its
habit, the setup and the knock-down alike.

The owner rebuilt the guide the same day, then removed "Abstractions acting like
people" (ordinary academic subjects like "The study examines" fit it) and
"Circular reasons" (2 real cases in about 670 recent-model texts). The owner
ruled that the rebuttal frame "Defenders will say X. But …" is a straw man.
Results from before this date used the old paragraphs and do not compare.

## 2026-12-09, guide changes after the owner's decisions

- Stacked hedges left the guide; enlint's `no-stacked-hedges` rule flags them
  now. The eval's three stacked-hedge sentences were cut to one hedge each, so
  they count as clean sentences.
- Unnamed somebody: the model may name an actor the passage names elsewhere
  when the passage makes clear they did it. An actor the passage never names
  is still forbidden.
- Straw men: drop the wrong reading, keep the writer's own denial as a plain
  statement, and never promote the next sentence into the main claim.

DeepSeek V4.1 Flash, two runs, judged by Claude Sonnet 5.5: 82% good fixes
(64 of 78), 1 of 114 clean sentences changed, $0.0036 for the model, $0.09
for the judge. The council case now passes. Still judged wrong: "Someone cut
the third post" became "The hospital cut the third post" when the paragraph
only says the hospital plans to restore it, and "That reading is wrong"
became "Cycling does not prevent heart disease", a stronger claim.

## 2026-12-09, the server's rewrites take `guidelines`

`enlint/rewrite` and `enlint/rewriteAll` accept `guidelines: true`. `rewriteSpan`
then runs `guidelinesAfterFix` on the model's fix before it lints the result,
so the verdict (more problems than before, cut off, out of proportion) judges
the final text. A failed guideline call keeps the fix and sets
`guidelinesFailed`. VS Code, the desktop app and the site now share one
sequence: fix the listed problems with no guide, then apply `styleGuide` with
the sentence method.

## 2026-12-09, issue rewrites carry no style guide; the guideline pass keeps the fix

`rewriteSpan` and `rewritePassage` no longer default `guide` to `styleGuide`.
A fix prompt now lists only the problems, so the VS Code rewrite command sends
no guide after the next `npm update`. The desktop app passes
`guide: styleGuide` itself (`packages/core/src/lint/rewrite.ts`), so it still
glues the whole guide onto every fix until it moves to
`fixThenApplyGuidelines`. That is left for the desktop work.

`fixThenApplyGuidelines` returns the fix with `guidelinesFailed` when the
guideline call throws, answers without a list, or is cut off, so a paid fix is
never thrown away. It rethrows only on abort, or when there was no fix to keep.
`costUsd` is left out when either call did not report one, so callers can
charge their flat reserve instead of a partial sum.

`applyEdits` used to run whitespace clean-up over the whole passage, which
flattened nested lists, Markdown hard breaks and indented code even with no
edits. It now touches only the replaced spans: a deleted sentence takes the
spaces after it, or before it at a line end, or the blank lines before it at
the end of the passage. Edits whose `to` comes before `from` are dropped.

## Log

### 2026-12-09, which model applies the style guidelines best per dollar

`eval/guidelines/run.ts` sends the 16 paragraphs of
`eval/guidelines/paragraphs.json` to models on OpenRouter and scores each
answer. The paragraphs carry 42 marked habits, three for each of the 14
guidelines, and 54 sentences with no habit. Two paragraphs have none at all.
`test/guidelines-fixture.test.ts` keeps that true offline: every quote is in
its paragraph, every guideline name is a heading of the guide, every guideline
has three marks, and enlint finds nothing in the paragraphs themselves.

Three measures, two of them deterministic:

- **habits changed**: the sentence holding a marked habit no longer appears
  word for word. This only shows the model touched it.
- **clean sentences changed**: the same test on unmarked sentences.
- **good fixes**: with `--judge <model>`, a second model reads the guideline,
  the original words and the edited paragraph, and answers whether the habit
  is gone and whether the meaning survived. The judge reads the same guide, so
  its standard moves when the guide changes.

Results with the sentences method (numbered sentences in, a JSON list of
replacements out), two runs each, Claude Sonnet 5.5 as judge:

| model | habits changed | good fixes | clean changed | cost per 16 paragraphs |
| --- | --- | --- | --- | --- |
| DeepSeek V4.1 Flash | 96% | 69% | 0 of 108 | $0.0018 |
| GPT-6 Luna | 81-88% | 60-67% | 0 | $0.0007-0.0016 |
| Qwen4 35B-A3B | 82-94% | 47-49% | 0 | $0.0012 |
| Gemini 2.5 Flash Lite | 82% | 40% | 0 | $0.0016 |
| Claude Haiku 5.5 | 83% | 40% | 0 | $0.0034 |

No model changed a clean sentence. The passage method (whole passage back)
changed fewer habits for every model (55-83% against 81-98%), and with
reasoning on DeepSeek rewrote 44 of 54 clean sentences, so the sentences
method is the default.

Reasoning must be off. With it on, DeepSeek spent the whole output budget
thinking and returned no list in 6 of 16 calls; MiniMax M3.1 Flash and Claude
Sonnet 5.5 refuse to run with it off. `CompletionRequest.reasoning` now sends
OpenRouter `reasoning: { enabled: false }` or an effort. Ollama already sends
`think: false`.

"Habits changed" overstates the result by 20 to 40 points. The first judged
run showed why: the guide told the model to show a named feeling, so it
invented actions ("she wiped her eyes"); "say the fact plainly" dropped who
made a claim. Rewording Named feelings, Abstractions, Unnamed somebody and
Stacked hedges took DeepSeek's Named feelings from 1 to 6 good fixes of 6 and
Abstractions from 1 to 4. The total stayed at 69%: other cells moved by two
either way, which is the noise at six cases a cell. Open questions for the
owner: whether "the council" counts as named when the paragraph opens with
"The council met"; whether "suggest" counts as a hedge; and Straw men, where
models sometimes reverse the claim ("That reading is wrong" became "Cycling
prevents heart disease").

The whole comparison, including the judge, cost about $1.00.

### 2026-12-06, serverInfo reports the package version

The server answered `initialize` with version 0.1.0 through 0.3.0, because the
number was typed into `server.ts`. `src/` also runs in a browser worker and
cannot read `package.json` at run time, so the version lives in
`src/version.ts`. `npm version` runs `tools/write-version.js`, which writes the
file from `package.json` and stages it; `test/version.test.ts` fails when the
two differ, which catches a version edited by hand.

### 2026-12-06, eight AI mannerisms live only in the style guide

enlint dropped eight pattern rules (announcements, deny-then-assert pairs,
circular reasons, clipped runs, verdict closers, reveal frames, an unnamed
"somebody", named feelings). The owner wants rewrites to avoid them without
the checker flagging them, so `assets/style-guide.md` gains
an "AI mannerisms" section that lists them with the owner's wording. enlint's
`replacedRuleIds` maps each old id to no rule, so `resolveConfig` loads a saved
config that names one without a problem report.

### 2026-12-06, each preset keeps its own rule choices

The owner wants the editors to keep separate rule choices for human writing
and AI editing. `TextoicConfig` has an optional `presetRules` field for this.
`rules` always holds the choices of the preset in use. `presetRules` holds the
choices of the other presets, keyed by preset name.

`switchPreset` stores the current `rules` under the preset being left and
loads the saved rules of the new one, or none. `recommended` is the old name of
`human`, so its rules are stored under `human`. `resetToPreset` empties `rules`
and leaves the other presets alone. The locale is shared by all presets.

`resolveConfig` never reads `presetRules`, so a stored choice for another preset
cannot leak into linting. A `textoic.config.json` has no reason to carry the
field; only the editors write it. `withPreset` still exists for callers that
want to change the preset and keep the rules, such as a project config.

### 2026-12-06, presets human and ai, and an auto locale

enlint 0.3.0 defines the presets (`human`, the default, and `ai`) and a
severity per rule, so `presetSeverity` here reads them instead of mapping
enlint's booleans to `warn`. `recommended` stays as an old name for `human`,
and `all` still turns every rule on at `warn`.

enlint split `no-bad-sentence-structures` into 19 rules. `resolveConfig`
expands that id to the rules in `replacedRuleIds` before merging, so an old
config keeps working and a later entry for a single split rule still wins.

The default locale is now `auto`: `DocumentLinter.lint` runs enlint's
`preferredDialect` over the parsed document and lints with that locale. It
reports the choice in `lintStats` (`locale`, `localeDetected`) for the editors
to label. The detection reuses the parse, so it costs four extra passes of the
dialect rule and no extra parsing.

### 2026-12-04, pass weights.json as shipped

artisan now reads the `{ featureSet, weights }` file itself and throws on
anything else, so this repo no longer unwraps it. Before, a caller that passed
the file whole got the rules-alone parse with no error (see artisan's
`docs/architecture.md`, same date).

### 2026-09-30, rewrite all works in chunks of about 500 words, and "apply all" fixes first

One model call per paragraph failed two ways. textoic.com caps a passage at
4,000 characters, so a pasted document with no blank lines, or one long
paragraph, stopped the whole run. And a document of short paragraphs cost one
call each. `rewriteDocument` now packs flagged paragraphs into chunks of at
most 500 words, 3,500 characters and 40 problems (textoic.com accepts 50). 500 words is where models still return
the whole passage and follow the guide; it is a starting point to tune, not a
measurement. Clean paragraphs between two flagged ones join the chunk when
they fit, because the prompt already tells the model to leave untouched words
alone. An oversized paragraph splits at sentence ends, and a sentence that is
still too long at spaces, but a split never lands inside a problem, since a
problem cut in two would be sent to neither half.

"Apply all" exists at three levels (a case, a rule, the file) and in two
modes. The rules' own fixes are exact, so they apply at once without a
preview: `enlint/fixAll` takes the first suggestion of each problem and drops
one that overlaps a fix already taken. What a rewrite will say is unknown
until the model answers, so the second mode applies the fixes first and then
runs `rewriteAll` on the same scope, which by then only holds the problems no
rule could fix. The results come back one chunk at a time for the client to
preview.

### 2026-09-29, an ignored instance is its rule, its words and its sentence

"Ignore this instance" has to survive edits elsewhere in the document, so
offsets will not do. The instance is `{ rule, quote, context }`, where
`context` is the sentence around the problem with whitespace squeezed. The
same words in another sentence, or the same sentence under another rule,
still show. Editing the sentence brings the problem back, which is the honest
outcome: the writer ignored that sentence, not whatever replaced it. The
filter runs on published diagnostics and inside `lintFor`, so rewrites and
`enlint/lintText` for that URI respect it too. Clients own the storage; the
server only sees the list for each URI in the settings.

### 2026-09-29, rewrite all issues is one paragraph rewrite per paragraph

`rewriteDocument` lints the text once, widens each problem to its paragraph,
merges paragraphs that touch, and runs the single-passage rewrite on each with
the problems already found, so the document is not linted again per
paragraph. Each paragraph is judged on its own: one bad answer should not
throw away the good ones, so a failed model call becomes a rejected rewrite
with the error as its reason. An abort still rejects the whole run. Sending
the whole document to the model in one call was the other option; it makes
the answer hard to verify per paragraph and runs into output limits on long
documents.

Ollama runs one paragraph at a time because a local model serves one request
at a time anyway; OpenRouter runs three.

### 2026-09-29, a paragraph ends at a blank line in any line ending

`passageAround` looked for `

`, which a CRLF file never contains, so on
Windows a rewrite covered the whole file from the start to the end. It now
splits on `
?
[ ]\*
?
`. The last paragraph ends before trailing
whitespace, so a rewrite keeps the file's final newline.

### 2026-09-29, Ollama requests turn thinking off, and a cancelled rewrite aborts the model call

qwen3.8:27b thinks before it answers. With `stream: false` and a
`num_predict` of 225 tokens for a one-sentence passage, the thinking used the
whole budget: Ollama answered in 11 s with empty content and
`done_reason: "length"`, and every rewrite came back rejected as empty. The
request now sends `think: false`. The same prompt then answered in 0.8 s with
the rewrite. granite4.1:3b, which has no thinking mode, accepts the flag.

`enlint/rewrite` honours LSP cancellation. The handler turns the request's
cancellation token into an `AbortSignal` that reaches `fetch`, so cancelling
the editor's progress notification stops a slow local model. An aborted fetch
keeps its `AbortError` instead of becoming "Cannot reach the host".

### 2026-09-27, the server was lifted out of the textoic app, and its core runs in a browser

The first language server lived in `textoic/packages/lsp` and took its linter
from `@textoic/core`, which reads files, holds sessions and calls models. The
VS Code extension and the website need the linting without the rest, so the
server moved here with its incremental linter and Markdown masking. The desktop
app now depends on this package.

`src/` compiles with `lib: ["es2022", "webworker"]` and no Node types;
`src/node/` compiles separately with Node types. The server imports
`vscode-languageserver`'s root entry, which is the transport-neutral common
API. `src/node` and `src/browser.ts` pick the transport. That split is what
lets textoic.com run the same server in a Web Worker.

### 2026-09-27, the idle delay dropped from four seconds to 750 ms

The desktop app waited four seconds after the last keystroke before linting.
An editor extension that behaves like eslint has to feel immediate, and a
re-lint after an edit re-parses only the blocks whose text changed, so a
typical keystroke costs one paragraph's parse. Clients set `debounceMs`; the
desktop app keeps its own setting.

### 2026-09-27, a document is linted at once on first sight and debounced after

`TextDocuments` fires `onDidChangeContent` for the open as well as for every
edit. Handling `onDidOpen` separately linted every new document twice. The
server now keeps a set of the documents it has seen: the first content event
lints at once, and later ones reset the debounce timer.

### 2026-09-27, the client owns settings, and the server only reads them

Ignoring a case or turning off a rule has to write somewhere: VS Code user
settings, the desktop app's settings file, or the browser. The server cannot
know which, so its code actions carry commands (`textoic.ignoreCase`,
`textoic.disableRule`) that each client implements and follows with a
`workspace/didChangeConfiguration`. Project files are the exception: the Node
server reads `textoic.config.json` itself, like eslint, because every Node
client would otherwise have to find it the same way.

### 2026-09-27, ignored cases union across layers; severity and options override

A user who ignores "delve into" in their editor and works in a repository that
ignores "utilize" expects both to be quiet. Severity and options follow eslint:
the later layer wins. `withIgnoredCase` writes `["warn", { ignore }]` when the
layer has no setting for the rule yet. All three case rules are on in both
presets, so that never switches a rule on by accident, but a client layer that
ignores a case can re-enable a rule a lower layer switched off.

### 2026-09-27, a project config that fails to load is reported, not fatal

On Windows `fileURLToPath` throws for `file:///virtual/doc.md`, which has no
drive letter, and the first test run timed out because the exception aborted
every lint. The server now catches any failure to load a project config, logs
it once, and lints with the client's settings alone.

### 2026-09-27, the rewrite pipeline takes its model and linter as arguments

`rewritePassage` receives `complete` and `lint` rather than building them, so
tests and clients can supply their own. textoic.com splits the pipeline: its
backend builds the prompt with `rewriteMessages` and calls OpenRouter with the
site's key, and the browser lints the answer and judges it with
`rejectionOf`. All three editors therefore judge a rewrite the same way. The style guide is a TypeScript string generated from
`assets/style-guide.md`, because a browser bundle cannot read a file; a test
fails when the two differ.
