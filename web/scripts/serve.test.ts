import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { fileFor } from "../offline/serve.mjs";

let root: string;
let outside: string;

beforeAll(() => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "fleetops-serve-")));
  root = join(base, "app");
  outside = join(base, "secret.txt");
  mkdirSync(join(root, "docs"), { recursive: true });
  writeFileSync(join(root, "index.html"), "home");
  writeFileSync(join(root, "docs", "index.html"), "docs");
  writeFileSync(join(root, "about.html"), "about");
  writeFileSync(outside, "do not serve");
  symlinkSync(outside, join(root, "leak.txt"));
  symlinkSync(base, join(root, "up"));
});

describe("offline server path resolution", () => {
  it("serves files inside the app folder, with index.html and .html fallbacks", () => {
    expect(fileFor("/", root)).toBe(join(root, "index.html"));
    expect(fileFor("/docs/", root)).toBe(join(root, "docs", "index.html"));
    expect(fileFor("/about?x=1", root)).toBe(join(root, "about.html"));
  });

  it("refuses paths that climb out of the app folder", () => {
    expect(fileFor("/../secret.txt", root)).toBeNull();
    expect(fileFor("/%2e%2e/secret.txt", root)).toBeNull();
    expect(fileFor("/docs/../../secret.txt", root)).toBeNull();
  });

  it("refuses symlinks that point outside the app folder", () => {
    expect(fileFor("/leak.txt", root)).toBeNull();
    expect(fileFor("/up/secret.txt", root)).toBeNull();
  });

  it("refuses malformed encodings and null bytes", () => {
    expect(fileFor("/%E0%A4%A", root)).toBeNull();
    expect(fileFor("/index.html%00.png", root)).toBeNull();
  });
});
