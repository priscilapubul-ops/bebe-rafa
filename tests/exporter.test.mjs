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
  assert.deepEqual(rows[1], ["15/12/2026", "Sueño nocturno", "19:42", "16/12/2026", "06:56", "11 h 14 min", 674, "", "", "", "", "", "", "Priscila"]);
  assert.equal(rows[2][1], "Teta derecha");
  assert.equal(rows[3][7], 120);
  assert.equal(rows[3][13], "Niñera");
});

test("el Excel incluye los alérgenos y la reacción", () => {
  const at = (h, m = 0) => new Date(2026, 11, 20, h, m).getTime();
  const rows = exportRows([
    { tipo: "solidos", alergenos: ["huevo"], cantidad: "cucharadita", forma: "huevo duro", inicio: at(12), reaccion: { sintomas: ["ronchas"], gravedad: "leve", inicio: at(12, 40), nota: "" }, por: "p@x" },
  ]);
  assert.deepEqual(rows[1].slice(9, 13), ["Huevo", "Cucharadita", "huevo duro", "12:40 · Leve · Ronchas"]);
});
