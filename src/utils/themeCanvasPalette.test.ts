import test from "node:test";
import assert from "node:assert/strict";
import {
  blendRgb,
  formatRgba,
  parseCssColorToRgb,
} from "./themeCanvasPalette";

test("parseCssColorToRgb parses space-separated, comma-separated, hex, and rgba values", () => {
  assert.deepEqual(parseCssColorToRgb("59 130 246"), [59, 130, 246]);
  assert.deepEqual(parseCssColorToRgb("16, 185, 129"), [16, 185, 129]);
  assert.deepEqual(parseCssColorToRgb("#f97316"), [249, 115, 22]);
  assert.deepEqual(parseCssColorToRgb("#0f8"), [0, 255, 136]);
  assert.deepEqual(
    parseCssColorToRgb("rgb(249 115 22 / 0.45)"),
    [249, 115, 22]
  );
  assert.deepEqual(
    parseCssColorToRgb("rgba(16, 185, 129, 0.8)"),
    [16, 185, 129]
  );
});

test("parseCssColorToRgb falls back safely on invalid input", () => {
  assert.deepEqual(parseCssColorToRgb("", [10, 20, 30]), [10, 20, 30]);
  assert.deepEqual(parseCssColorToRgb("not-a-color", [10, 20, 30]), [
    10,
    20,
    30,
  ]);
});

test("formatRgba and blendRgb clamp channels and alpha cleanly", () => {
  assert.equal(formatRgba([249, 115, 22], 0.018), "rgba(249, 115, 22, 0.018)");
  assert.equal(formatRgba([16, 185, 129], 1.5), "rgba(16, 185, 129, 1)");
  assert.deepEqual(blendRgb([0, 0, 0], [100, 200, 50], 0.5), [50, 100, 25]);
});
