import { test } from "node:test";
import assert from "node:assert/strict";
import { parseErby, classify, parseDuration, parseDate } from "../js/importer.js";

test("reconoce los tipos de Erby", () => {
  assert.equal(classify("Orina").tipo, "pis");
  assert.equal(classify("Deposición").tipo, "caca");
  assert.equal(classify("Vomito").tipo, "vomito");
  assert.equal(classify("Baño").tipo, "bano");
  assert.deepEqual(classify("LM - Izquierda"), { tipo: "teta", lado: "izq" });
  assert.deepEqual(classify("Derecha"), { tipo: "teta", lado: "der" });
  assert.equal(classify("Sueño nocturno").sueno, "noche");
  assert.equal(classify("Mamadera").tipo, "mamadera");
  assert.equal(classify("Extracción"), null);
});

test("duraciones", () => {
  assert.equal(parseDuration("4 min 33 seg"), 273_000);
  assert.equal(parseDuration("1 hr 38 min"), 98 * 60_000);
  assert.equal(parseDuration("00:04:33"), 273_000);
  assert.equal(parseDuration(12), 720_000);
});

test("fechas", () => {
  assert.equal(parseDate("16/12/2026 07:02"), new Date(2026, 11, 16, 7, 2).getTime());
  assert.equal(parseDate("2026-12-16 07:02:30"), new Date(2026, 11, 16, 7, 2, 30).getTime());
  assert.equal(parseDate("16/12/2026", "19:42"), new Date(2026, 11, 16, 19, 42).getTime());
});

test("tabla completa", () => {
  const rows = [
    ["Exportado de Erby"],
    ["Tipo", "Inicio", "Fin", "Duración", "Cantidad", "Notas"],
    ["Lactancia materna - Izquierda", "16/12/2026 07:02", "16/12/2026 07:06", "4 min 33 seg", null, null],
    ["Orina", "16/12/2026 07:00", null, null, null, null],
    ["Sueño nocturno", "15/12/2026 19:42", "16/12/2026 06:56", null, null, null],
    ["Mamadera", "15/12/2026 18:00", null, null, "120 ml", null],
    ["Extracción", "15/12/2026 17:00", null, null, null, null],
  ];
  const { events, skipped } = parseErby(rows);
  assert.equal(events.length, 4);
  assert.equal(skipped, 1);
  const feed = events.find((e) => e.tipo === "teta");
  assert.equal(feed.lado, "izq");
  assert.equal(feed.fin - feed.inicio, 4 * 60_000);
  assert.equal(events.find((e) => e.tipo === "sueno").sueno, "noche");
  assert.equal(events.find((e) => e.tipo === "mamadera").ml, 120);
});
