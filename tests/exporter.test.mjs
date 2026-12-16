import { test } from "node:test";
import assert from "node:assert/strict";
import { exportRows } from "../js/exporter.js";

test("filas del Excel", () => {
  const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime();
  const rows = exportRows([
    { tipo: "sueno", sueno: "noche", inicio: at(15, 19, 42), fin: at(16, 6, 56), por: "p@x" },
    { tipo: "teta", lado: "der", inicio: at(16, 7), fin: at(16, 7, 12), por: "p@x" },
    { tipo: "mamadera", ml: 120, inicio: at(16, 9), por: "n@x" },
  ], (e) => (e === "p@x" ? "Priscila" : "Niñera"));
  assert.equal(rows.length, 4);
  assert.deepEqual(rows[1], ["15/12/2026", "Sueño nocturno", "19:42", "16/12/2026", "06:56", "11 h 14 min", 674, "", "", "Priscila"]);
  assert.equal(rows[2][1], "Teta derecha");
  assert.equal(rows[3][7], 120);
  assert.equal(rows[3][9], "Niñera");
});
