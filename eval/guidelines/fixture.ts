import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export type Mark = { guideline: string; quote: string };
export type Paragraph = { id: string; text: string; marks: Mark[] };
export type Span = { start: number; end: number };

export const here = (path: string) =>
  fileURLToPath(new URL(path, import.meta.url));

export const readParagraphs = (path = here("./paragraphs.json")): Paragraph[] =>
  JSON.parse(readFileSync(path, "utf8")) as Paragraph[];

export const spanOf = (text: string, { quote }: Mark): Span => {
  const start = text.indexOf(quote);
  if (start === -1) {
    throw new Error(`Quote not found: ${quote}`);
  }

  return { start, end: start + quote.length };
};

const headingPattern = /^## (.+)$/gmu;

export const guidelineSections = (guide: string) => {
  const headings = [...guide.matchAll(headingPattern)];
  return new Map(
    headings.map((heading, at) => [
      heading[1].trim(),
      guide
        .slice(
          (heading.index ?? 0) + heading[0].length,
          headings[at + 1]?.index ?? guide.length,
        )
        .trim(),
    ]),
  );
};

export const keyFrom = (envFile: string) =>
  process.env.OPENROUTER_KEY ??
  readFileSync(envFile, "utf8")
    .split(/\r?\n/u)
    .find((entry) => entry.startsWith("OPENROUTER_KEY="))
    ?.slice("OPENROUTER_KEY=".length)
    .trim() ??
  "";
