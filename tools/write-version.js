import { readFileSync, writeFileSync } from "node:fs";
import { URL } from "node:url";

const packageFile = new URL("../package.json", import.meta.url);
const versionFile = new URL("../src/version.ts", import.meta.url);
const { version } = JSON.parse(readFileSync(packageFile, "utf8"));

writeFileSync(
  versionFile,
  `export const VERSION = ${JSON.stringify(version)};\n`,
);
