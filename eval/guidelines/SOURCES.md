# Where the eval paragraphs come from

Every paragraph in `paragraphs.json` was written by a model released between
August and December 2026. Each was proposed by a cheap judge, then checked by
hand against the guide. Every habit in a paragraph is marked, not only the one
it was picked for. A few words were changed only where enlint itself flagged
the paragraph: the guideline pass runs after enlint's fixes, so the paragraphs
must start with no enlint issue.

## Public datasets (CC BY 4.0)

- `political-philosophy`: Claude Sonnet 5.5, from the AI Humanizer Benchmark,
  December 2026 cycle (github.com/AIHumanizerBenchmark/AIHumanizerBenchmark).
- `shell-model` (GLM-5.3), `lp-batches` (DeepSeek V4 Pro 0813), `music-studio`
  (GPT-6 Sol), `used-corolla` (Gemini 3.8 Flash), `print-dialog` (Qwen3.8 Max
  0902): from the WasItAIGenerated AI detector benchmark, September 2026
  (huggingface.co/datasets/wasitaigeneratedcom/ai-detector-benchmark-2026-09).
  Changed: "behaviour" to "behavior" in `shell-model`; the middle "For Type 2"
  opener in `lp-batches`.

## Textoic's own drafts

The other paragraphs are first drafts that Textoic asked models to write from a
one-line brief, with no style instructions, in November 2026: MiMo v2.6 Flash,
Claude Opus 5.5, DeepSeek V4.1 Flash 1017, Kimi K3.1 Pro, GLM-5.3 Flash, Gemini
3.8 Flash and GPT-6 Luna. Changed: `heist-romance` is cut to three sentences;
`earned-length` loses ", not filler"; `least-insane` loses its italics and
brackets; `four-orders` loses "Do not ask how." and its italics.
