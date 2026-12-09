import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** 본문 글씨 색과 배경 색의 대비가 WCAG AA(작은 글씨 4.5:1)를 지키는지 globals.css의 실제 색으로 확인한다. */
const css = readFileSync(path.join(process.cwd(), "app", "globals.css"), "utf8");
const color = (name: string): string => {
  const m = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css);
  if (!m) throw new Error(`--${name} 색을 찾지 못했습니다.`);
  return m[1];
};

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("글씨 색 대비", () => {
  it.each([
    ["foreground", "background"],
    ["muted", "background"],
    ["muted", "secondary"],
    ["primary", "background"],
  ])("%s 글씨가 %s 배경 위에서 4.5:1 이상", (fg, bg) => {
    expect(contrast(color(fg), color(bg))).toBeGreaterThanOrEqual(4.5);
  });
});
