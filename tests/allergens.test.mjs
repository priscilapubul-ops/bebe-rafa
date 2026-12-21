import { test } from "node:test";
import assert from "node:assert/strict";
import { statusOf, allStatus, puedeCombinar, describe, hasAllergens } from "../js/allergens.js";

const D = 86400_000;
const t0 = new Date(2027, 0, 10, 12).getTime();
let n = 0;
const ate = (ids, day, extra = {}) => ({ id: `e${n++}`, tipo: "solidos", alergenos: ids, cantidad: "probadita", inicio: t0 + day * D, ...extra });
const reaccion = (day) => ({ reaccion: { sintomas: ["ronchas"], gravedad: "leve", inicio: t0 + day * D + 3600_000 } });

test("estados: no probado, probando, incorporado", () => {
  assert.equal(statusOf("huevo", []).estado, "no_probado");
  const ev = [ate(["huevo"], 0)];
  assert.deepEqual([statusOf("huevo", ev).estado, statusOf("huevo", ev).veces], ["probando", 1]);
  ev.push(ate(["huevo"], 1)); // días seguidos también cuentan
  assert.equal(statusOf("huevo", ev).estado, "probando");
  ev.push(ate(["huevo"], 5));
  const s = statusOf("huevo", ev);
  assert.equal(s.estado, "incorporado");
  assert.equal(s.veces, 3);
  assert.equal(s.ultima, t0 + 5 * D);
  assert.equal(statusOf("mani", ev).estado, "no_probado");
});

test("una reacción lo pone en pausa hasta sacarlo a mano, y sigue contando", () => {
  const ev = [ate(["mani"], 0), ate(["mani"], 2, reaccion(2))];
  let s = statusOf("mani", ev);
  assert.equal(s.estado, "reaccion");
  assert.equal(s.veces, 1); // la vez con reacción no suma
  // Lo vuelven a ofrecer estando en pausa: se guarda, pero sigue en pausa.
  ev.push(ate(["mani"], 3));
  assert.equal(statusOf("mani", ev).estado, "reaccion");
  // Lo sacan de pausa: sigue desde donde estaba (2 veces sin reacción).
  const liberado = { mani: { at: t0 + 4 * D } };
  s = statusOf("mani", ev, liberado);
  assert.deepEqual([s.estado, s.veces], ["probando", 2]);
  ev.push(ate(["mani"], 6));
  assert.equal(statusOf("mani", ev, liberado).estado, "incorporado");
  // Una reacción nueva, después de sacarlo de pausa, lo vuelve a pausar.
  ev.push(ate(["mani"], 8, reaccion(8)));
  assert.equal(statusOf("mani", ev, liberado).estado, "reaccion");
});

test("se presentan solos hasta estar incorporados", () => {
  const ev = [ate(["huevo"], 0), ate(["huevo"], 2), ate(["huevo"], 4), ate(["leche"], 6), ate(["leche"], 8), ate(["leche"], 10), ate(["trigo"], 12)];
  assert.equal(puedeCombinar(["mani"], ev), null); // uno nuevo solo
  assert.equal(puedeCombinar(["huevo", "leche"], ev), null); // dos incorporados
  assert.equal(puedeCombinar(["huevo", "leche", "trigo"], ev), null); // incorporados + uno nuevo
  assert.match(puedeCombinar(["trigo", "mani"], ev), /Trigo \/ gluten, Maní todavía no están incorporados/);
  assert.ok(puedeCombinar(["huevo", "trigo", "soja"], ev));
  assert.ok(puedeCombinar([], ev));
  // Uno en pausa por reacción tampoco cuenta como incorporado.
  ev.push(ate(["leche"], 14, reaccion(14)));
  assert.ok(puedeCombinar(["leche", "trigo"], ev));
});

test("registros combinados suman a cada alérgeno", () => {
  const ev = [ate(["huevo", "leche"], 0)];
  const st = allStatus(ev);
  assert.equal(st.huevo.veces, 1);
  assert.equal(st.leche.veces, 1);
  assert.equal(st.soja.veces, 0);
  assert.equal(Object.keys(st).length, 9);
});

test("texto y detección", () => {
  assert.equal(describe({ alergenos: ["huevo", "leche"], cantidad: "porcion", forma: "en torta" }), "Huevo, Leche de vaca (Porción, en torta)");
  assert.equal(hasAllergens({ tipo: "solidos", nota: "zapallo" }), false);
  assert.equal(hasAllergens({ tipo: "solidos", alergenos: ["huevo"] }), true);
});
