import { test } from "node:test";
import assert from "node:assert/strict";
import { dur, ago } from "../js/format.js";

const H = 3600_000;

test("más de 24 h se muestra en días y horas", () => {
  assert.equal(dur(95 * 60_000), "1 h 35 min");
  assert.equal(dur(23 * H + 59 * 60_000), "23 h 59 min");
  assert.equal(dur(24 * H), "1 día");
  assert.equal(dur(28 * H), "1 día y 4 horas");
  assert.equal(dur(25 * H), "1 día y 1 hora");
  assert.equal(dur(50 * H), "2 días y 2 horas");
  assert.equal(ago(Date.now() - 28 * H), "hace 1 día y 4 horas");
});
