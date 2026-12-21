import { test } from "node:test";
import assert from "node:assert/strict";
import { age, predict, learn, model, summary, alertDue, defaultSleepKind } from "../js/predict.js";
import { tableFor } from "../js/sleep-table.js";

const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime();
const sleep = (a, b, sueno) => ({ tipo: "sueno", inicio: a, fin: b, sueno });

test("edad en meses y días", () => {
  assert.deepEqual(age("2026-07-31", at(16, 8)), { months: 4, days: 16 });
  assert.deepEqual(age("2026-07-31", new Date(2026, 7, 31).getTime()), { months: 1, days: 0 });
  assert.deepEqual(age("2026-07-31", new Date(2026, 8, 29).getTime()), { months: 1, days: 29 });
  assert.deepEqual(age("2026-07-31", new Date(2026, 8, 30).getTime()), { months: 2, days: 0 }); // septiembre no tiene 31
  assert.deepEqual(age("2026-07-31", new Date(2026, 6, 31).getTime()), { months: 0, days: 0 });
});

test("tabla por edad", () => {
  assert.equal(tableFor(4).siestasTipicas, 3);
  assert.equal(tableFor(17).meses, 16);
  assert.equal(tableFor(30).meses, 18);
});

test("noche o siesta según la hora", () => {
  assert.equal(defaultSleepKind(at(16, 19, 42)), "noche");
  assert.equal(defaultSleepKind(at(16, 10)), "siesta");
  assert.equal(defaultSleepKind(at(16, 3)), "noche");
});

test("sin datos usa la tabla: 4 meses, despierto 6:56 → 1.ª siesta a los 90 min", () => {
  const events = [sleep(at(15, 19, 42), at(16, 6, 56), "noche")];
  const p = predict("2026-07-31", events, at(16, 7, 30));
  assert.equal(p.asleep, false);
  assert.equal(p.next.kind, "siesta");
  assert.equal(p.next.number, 1);
  assert.equal(p.next.start, at(16, 8, 26));
  assert.equal(p.plan.at(-1).kind, "noche");
  assert.ok(p.plan.filter((x) => x.kind === "siesta").length <= 3);
});

test("en siesta: estima cuándo se despierta y sigue mostrando el resto del día", () => {
  const events = [sleep(at(15, 19, 42), at(16, 6, 56), "noche"), sleep(at(16, 8, 30), at(16, 9, 30), "siesta"), sleep(at(16, 13, 31), null, "siesta")];
  const p = predict("2026-07-31", events, at(16, 13, 49));
  assert.equal(p.asleep, true);
  assert.equal(p.number, 2);
  assert.ok(p.wakeAt > at(16, 13, 49));
  assert.ok(p.plan.length >= 1);
  assert.ok(p.plan[0].start > p.wakeAt);
  assert.equal(p.plan.at(-1).kind, "noche");
  assert.deepEqual(summary(p), { asleep: true, start: null, kind: null, number: null });
});

test("de noche: no predice siestas", () => {
  const p = predict("2026-07-31", [sleep(at(16, 20), null, "noche")], at(16, 22));
  assert.equal(p.asleep, true);
  assert.deepEqual(p.plan, []);
});

test("siesta pasada de largo: el despertar estimado no queda en el pasado", () => {
  const p = predict("2026-07-31", [sleep(at(15, 19), at(16, 7), "noche"), sleep(at(16, 9), null, "siesta")], at(16, 12));
  assert.ok(p.wakeAt > at(16, 12));
});

test("aprende de los datos reales y se acerca a ellos", () => {
  // 10 días: se despierta 7:00, siestas 8:30-9:30, 11:30-12:30, 15:00-15:45, noche 19:00.
  const events = [];
  for (let d = 5; d <= 14; d++) {
    events.push(sleep(at(d - 1, 19), at(d, 7), "noche"));
    events.push(sleep(at(d, 8, 30), at(d, 9, 30), "siesta"));
    events.push(sleep(at(d, 11, 30), at(d, 12, 30), "siesta"));
    events.push(sleep(at(d, 15), at(d, 15, 45), "siesta"));
  }
  events.push(sleep(at(14, 19), at(15, 7), "noche"));
  const l = learn(events, at(15, 8));
  assert.equal(l.ww[0].length, 10);
  assert.equal(l.ww[0][0], 90);
  assert.equal(l.ww[1][0], 120);
  assert.equal(l.bed[0], 195);
  const m = model("2026-07-31", events, at(15, 8));
  assert.equal(m.naps, 3);
  assert.ok(Math.abs(m.windows[0].value - 90) < 1);
  assert.ok(Math.abs(m.windows[1].value - 120) < 5, `segunda ventana ${m.windows[1].value}`);
  assert.equal(Math.round(m.bedtime), 19 * 60);
  const p = predict("2026-07-31", events, at(15, 8));
  assert.equal(p.next.start, at(15, 8, 30));
});

test("después de las siestas del día predice la noche", () => {
  const events = [
    sleep(at(15, 19), at(16, 7), "noche"),
    sleep(at(16, 8, 30), at(16, 9, 30)),
    sleep(at(16, 11, 30), at(16, 12, 30)),
    sleep(at(16, 15), at(16, 16)),
  ];
  const p = predict("2026-07-31", events, at(16, 16, 30));
  assert.equal(p.napsDone, 3);
  assert.equal(p.next.kind, "noche");
});

test("cuándo corresponde avisar", () => {
  const s = { asleep: false, start: at(16, 10), kind: "siesta", number: 1 };
  assert.equal(alertDue(s, 15, at(16, 9, 40)), false);
  assert.equal(alertDue(s, 15, at(16, 9, 46)), true);
  assert.equal(alertDue(s, 15, at(16, 9, 46), s.start), false); // ya avisado
  assert.equal(alertDue(s, 15, at(16, 10, 20)), false); // muy tarde
  assert.equal(alertDue({ asleep: true, start: null }, 15, at(16, 9, 50)), false);
});
