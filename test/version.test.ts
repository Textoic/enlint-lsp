import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { VERSION } from "../src/version.js";

const packageVersion = (
  JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  ) as {
    version: string;
  }
).version;

describe("version", () => {
  it("matches package.json, so serverInfo reports the published version", () => {
    assert.equal(VERSION, packageVersion);
  });
});
