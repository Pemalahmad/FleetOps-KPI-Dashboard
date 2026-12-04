import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { labelHasText, labelKey } from "./label-key";

const Icon = () => null;

describe("button label helpers", () => {
  it("keys text and element names so a new label or icon is a new key", () => {
    expect(labelKey("Save")).toBe("Save");
    expect(labelKey([createElement(Icon), "Save"])).toBe("<Icon>Save");
  });

  it("knows a label with visible text from an icon-only label", () => {
    expect(labelHasText("Save")).toBe(true);
    expect(labelHasText(createElement(Icon))).toBe(false);
    expect(labelHasText([createElement(Icon), " "])).toBe(false);
    expect(labelHasText(createElement("span", null, "Go"))).toBe(true);
    expect(labelHasText(0)).toBe(true);
  });

  it("counts text that looks like markup as text", () => {
    expect(labelHasText("<>")).toBe(true);
    expect(labelHasText("<b>")).toBe(true);
  });
});
