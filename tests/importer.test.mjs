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

test("formato real de Erby: fecha en una columna y horas sueltas", () => {
  const rows = [
    ["Datos recopilados de la aplicación: Erby", ""],
    ["Nombre:", "RAFA"],
    ["Fecha de nacimiento:", "31/7/2026"],
    ["Fin:", "16/12/2026"],
    [null, null],
    ["Fecha", "Evento", "Etiqueta", "Ofrecido", "Resto", "Cantidad", "Unidades", "Inicio", "Pausa", "Fin", "Duración", "Comentario"],
    ["16/12/2026", "LM ‒ Izquierda", "", "-", "-", "0", "ml", "09:44", "-", "09:48", "3 min 47 seg", ""],
    ["16/12/2026", "Sueño diurno", "", "-", "-", "-", "-", "08:58", "-", "09:16", "17 min 28 seg", ""],
    ["16/12/2026", "Orina", "-", "-", "-", "0", "ml", "07:00", "-", "-", "-", ""],
    ["15/12/2026", "Sueño nocturno", "", "-", "-", "-", "-", "19:42", "-", "06:56", "11 hr 13 min 15 seg", ""],
    ["15/12/2026", "Deposición", "-", "-", "-", "-", "-", "18:28", "-", "-", "-", ""],
    ["12/12/2026", "Baño", "-", "-", "-", "-", "-", "19:43", "-", "19:43", "3 seg", ""],
  ];
  const { events, skipped } = parseErby(rows);
  assert.equal(skipped, 0);
  assert.equal(events.length, 6);
  const feed = events.find((e) => e.tipo === "teta");
  assert.equal(feed.lado, "izq");
  assert.equal(feed.inicio, new Date(2026, 11, 16, 9, 44).getTime());
  assert.equal(feed.fin, new Date(2026, 11, 16, 9, 48).getTime());
  const night = events.find((e) => e.sueno === "noche");
  assert.equal(night.inicio, new Date(2026, 11, 15, 19, 42).getTime());
  assert.equal(night.fin, new Date(2026, 11, 16, 6, 56).getTime()); // pasa al día siguiente
  assert.equal(events.find((e) => e.tipo === "sueno" && e.sueno === "siesta").fin, new Date(2026, 11, 16, 9, 16).getTime());
  assert.equal(events.find((e) => e.tipo === "pis").inicio, new Date(2026, 11, 16, 7, 0).getTime());
});
