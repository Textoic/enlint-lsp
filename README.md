# enlint-lsp

The language server behind the Textoic editors. It lints English prose with
[enlint](https://github.com/Textoic/enlint) as you type, offers the rules'
replacements as quick fixes, lets you ignore a single case of a rule or turn a
rule off, and rewrites a flagged passage with a model you choose, then checks
the rewrite with the same rules before offering it.

One server serves every client:

| Client                                                            | Transport                   |
| ----------------------------------------------------------------- | --------------------------- |
| [textoic-code](https://github.com/Textoic/textoic-code) (VS Code) | stdio, `enlint-lsp --stdio` |
| [textoic-desktop](https://github.com/Textoic/textoic-desktop)     | stdio or in-process         |
| [textoic.com](https://textoic.com)                                | a Web Worker in the browser |

```sh
npm install @textoic/enlint-lsp
npx enlint-lsp --stdio
```

## Configuration

Configuration works like eslint's: a preset, then rules by id, each with a
severity and optional options. Layers merge in order, so a later layer
overrides severity and options, and ignored cases add up across layers.

```json
{
  "extends": "human",
  "locale": "auto",
  "rules": {
    "no-passive-sentences": "off",
    "no-mixed-dialects": "warn",
    "no-high-lexical-density": ["info", { "nounPercentage": 45 }],
    "no-explained-intensifiers": ["warn", { "ignore": ["dirty"] }],
    "no-bad-words": ["warn", { "ignore": ["delve into"] }]
  }
}
```

| Key       | Values                                                                      |
| --------- | --------------------------------------------------------------------------- |
| `extends` | `human` (the default), `ai` (adds the rules aimed at AI mannerisms), `all` (every rule on, as `warn`); `recommended` is an old name for `human` |
| `locale`  | `auto` (the default: the dialect with the fewest `no-mixed-dialects` reports in each document), `en-US`, `en-GB`, `en-CA` or `en-AU` |
| `rules`   | severity `off`, `hint`, `info`, `warn` or `error`, or `[severity, options]` |

The presets come from enlint (`presetSeverity`), so every editor shows the same
severities. The old rule id `no-bad-sentence-structures` still works in a
config: it sets every rule it was split into (`replacedRuleIds` in enlint), and
a later entry for one of those rules overrides it. `lintStats` reports the
locale each run used, and `localeDetected` says whether it came from `auto`, so
an editor can label a detected dialect.

`ignore` works on the three rules with cases: `no-bad-words` (the expression,
as listed in [enlint's catalog](https://github.com/Textoic/enlint#the-rule-catalog)),
`no-explained-intensifiers` (the word after "very") and `no-explained-antonyms`
(the word after "not"). Every other key in the options object goes to the rule.

The server builds each document's config from two layers:

1. **Client settings.** The editor sends `{ config, debounceMs, rewrite, ignoredInstances }` as
   `initializationOptions` and again under `textoic` in
   `workspace/didChangeConfiguration`. VS Code stores them in user settings;
   the desktop app in its settings file; the website in the browser.
2. **Project config.** The Node server reads the nearest `textoic.config.json`
   or `.textoicrc.json` above the document, and drops its cache when the client
   reports `workspace/didChangeWatchedFiles`.

Unknown rules and bad severities are logged to the client's output and
otherwise skipped, so a typo never stops linting.

## Protocol

Standard LSP: `textDocument/publishDiagnostics` and `textDocument/codeAction`.
The server lints a document as soon as it opens and again `debounceMs`
(750 by default) after the last change. Only the Markdown blocks whose text
changed are parsed again.

Each diagnostic carries the rule id as `code`, a link to the rule on
textoic.com as `codeDescription`, and `data: { rule, case?, fixes }`.

Code actions on a diagnostic, in order:

1. one quick fix per replacement the rule offers,
2. `textoic.rewrite` with `{ uri, range }`, when the client set `rewrite: true`,
3. `textoic.applyAll` with `{ uri, scope, label }`, "Apply all …", once for
   the problem's case, once for its rule and once for the whole file, each
   only when that level holds more than one problem. `scope` is
   `{ rule?, case? }`; `{}` means the file. The client asks whether to apply
   only the rules' own fixes or the fixes and then AI rewrites for what is left
   (see below),
4. `textoic.ignoreInstance` with `{ uri, instance }`, "Ignore this instance",
5. `textoic.ignoreCase` with `{ rule, case }`, for a problem with a case,
6. `textoic.disableRule` with `{ rule }`.

An ignored instance is `{ rule, quote, context }`: the rule, the flagged words
and the sentence around them, with whitespace squeezed. The client keeps them
per document and sends them as `ignoredInstances: { [uri]: IgnoredInstance[] }`.
The server hides a problem whose rule, words and sentence all match, so the
ignore survives edits elsewhere in the document and lapses once that sentence
changes. The main export also has the helpers the editors' issue panels use:
`instanceOf`, `withInstance`, `withoutInstance`, `groupedByRule` (most issues
first) and `overlapping` (issues in the visible range).

The commands are the client's to implement: only the client knows where
its settings live. It then sends the new settings back through
`workspace/didChangeConfiguration`, and the server lints again.

Custom methods:

| Method                   | Direction | Params                                                               | Result                                                                                        |
| ------------------------ | --------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `enlint/relint`          | request   | `{ uri }`                                                            | `{ ok, problems }`                                                                            |
| `enlint/lintText`        | request   | `{ text, languageId?, uri? }`                                        | `{ problems }`, with the config for `uri`                                                     |
| `enlint/rewrite`         | request   | `{ uri, range, provider }`                                           | the rewrite, its `range`, and whether it passed                                               |
| `enlint/fixAll`          | request   | `{ uri, scope? }`                                                    | `{ edits, remaining }`: the fixes to apply, and how many problems in the scope need a rewrite |
| `enlint/rewriteAll`      | request   | `{ uri, provider, scope? }`                                          | `{ rewrites }`, one per chunk with a problem                                                  |
| `enlint/rewriteProgress` | notify    | `{ uri, done, total, rewrite?, index? }`                             | each finished chunk comes with its rewrite                                                    |
| `enlint/lintStats`       | notify    | `{ uri, version, problems, locale, localeDetected, parsedBlocks, reusedBlocks, durationMs }` |                                                                                               |

`provider` is `{ kind: "ollama", model, baseUrl? }` or
`{ kind: "openrouter", model, apiKey }`. The server widens the range to its
paragraph, sends the paragraph and the problems in it to the model, and lints
the answer. It sends no style guide: the guide is a separate, opt-in pass
(`fixThenApplyGuidelines` in `@textoic/enlint-lsp/rewrite`). It marks the rewrite as rejected, with a reason,
when the answer is empty, cut off, less than half or more than twice the
length, or has more problems than the original.

`enlint/rewriteAll` lints the document once, keeps the problems in `scope`,
and packs the paragraphs that have one into chunks of at most 500 words and
3,500 characters, with no more than 40 problems (`chunksWithProblems`). Clean paragraphs between two flagged
ones ride along when they fit; a paragraph longer than the limit is split at
sentence ends, never inside a problem. Each chunk is rewritten and judged on
its own, so the client can apply the ones that passed and skip the rest. It
sends `enlint/rewriteProgress` with each finished chunk, runs one chunk at a
time for Ollama and three for OpenRouter, and stops when the client cancels
the request. A chunk whose model call fails comes back rejected, with the
error as its reason.

"Apply all" is two steps. `enlint/fixAll` returns the first fix of every
problem in the scope that has one, dropping fixes that overlap an earlier one;
the client applies them as one edit. In "fixes and rewrites" mode the client
then calls `enlint/rewriteAll` with the same scope, which now only finds the
problems no rule could fix. `@textoic/enlint-lsp/fixes` has the same logic as
plain functions (`applyFixes`, `fixEditsFor`, `problemsInScope`, `countsIn`)
for clients that lint in-process.

## Using it as a library

```ts
import { resolveConfig, toEnlintConfig, lintText } from "@textoic/enlint-lsp";
import { loadParser } from "@textoic/enlint-lsp/node";

const parse = await loadParser();
const config = toEnlintConfig(
  resolveConfig({ rules: { "no-similes": "off" } }),
);
lintText(parse, "The report was written by the committee.", config);
```

In a browser, start the server inside a worker and point it at artisan's data
files, which the page serves as static assets:

```ts
import { startWorkerServer } from "@textoic/enlint-lsp/browser";

startWorkerServer({
  dictionary: "/artisan/dictionary.json",
  weights: "/artisan/weights.json",
});
```

`@textoic/enlint-lsp/rewrite` exports the rewrite pipeline on its own
(`rewritePassage`, `rewriteDocument`, `chunksWithProblems`, `passagesWithProblems`, `withRewrites`), and
`@textoic/enlint-lsp/config` the config helpers (`withIgnoredCase`,
`withSeverity`, ...) that clients use to edit settings.

## Development

```sh
npm install
npm test        # node:test, with the real artisan parser
npm run lint
npm run typecheck
```

Read [AGENTS.md](AGENTS.md) before changing anything, and
[docs/architecture.md](docs/architecture.md) for the decisions behind the code.
