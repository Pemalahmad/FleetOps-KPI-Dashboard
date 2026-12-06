import { describe, expect, it } from "vitest";
import { SHELL_ANCHORS, tabForHash, type MergedTab } from "./merged-page";

const View = () => null;
const tabs: MergedTab[] = [
  { id: "ehs", label: "EHS", View, owns: ["ehs-"] },
  { id: "team-cases", label: "Team cases", View, owns: ["inbox", "case-"] },
  { id: "iso", label: "ISO certification", View, owns: ["iso-"] },
];

describe("tabForHash", () => {
  it("opens the first tab with no hash", () => expect(tabForHash(tabs, "")).toBe("ehs"));
  it("opens a tab named in the hash", () => expect(tabForHash(tabs, "team-cases")).toBe("team-cases"));
  it("opens the tab that owns an exact anchor", () => expect(tabForHash(tabs, "inbox")).toBe("team-cases"));
  it("opens the tab that owns an anchor prefix", () => {
    expect(tabForHash(tabs, "case-41")).toBe("team-cases");
    expect(tabForHash(tabs, "ehs-procedure")).toBe("ehs");
  });
  it("sends an unclaimed anchor to the fallback tab", () => {
    expect(tabForHash(tabs, "8f2c-record", "iso")).toBe("iso");
    expect(tabForHash(tabs, "8f2c-record")).toBe("ehs");
  });
  it("treats the skip link as a shell anchor, not a tab anchor", () => expect(SHELL_ANCHORS.has("main-content")).toBe(true));
});
