// Predicción de sueño, sin IA: reglas fijas y cuentas simples.
//  1. Parte de la tabla estándar para la edad (sleep-table.js).
//  2. Mira los últimos 14 días cargados y calcula la mediana real de cada ventana de vigilia
//     (1.ª del día, 2.ª, …, la anterior a la noche), de la cantidad de siestas y de lo que duran.
//  3. Mezcla las dos: con pocos datos pesa la tabla; con más días, pesa lo que hace el bebé.
//     El resultado nunca se aleja demasiado del rango de la tabla.
// Este archivo no depende del navegador: lo usan la app y las pruebas.
import { tableFor } from "./sleep-table.js";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
export const HISTORY_DAYS = 14;

// Meses y días cumplidos desde el nacimiento (formato "AAAA-MM-DD").
export function age(birth, at = Date.now()) {
  const [y, m, d] = birth.split("-").map(Number);
  const now = new Date(at);
  let months = (now.getFullYear() - y) * 12 + (now.getMonth() + 1 - m);
  let anchor = new Date(y, m - 1 + months, d);
  if (anchor.getDate() !== d) anchor = new Date(y, m - 1 + months + 1, 0); // mes sin ese día (31 → 30)
  if (anchor > now) {
    months--;
    anchor = new Date(y, m - 1 + months, d);
    if (anchor.getDate() !== d) anchor = new Date(y, m - 1 + months + 1, 0);
  }
  const days = Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate())) / DAY);
  return { months: Math.max(0, months), days: Math.max(0, days) };
}

export function median(list) {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Un sueño es "de noche" si empieza entre las 18:00 y las 5:59 (se puede cambiar al cargarlo).
export function defaultSleepKind(start) {
  const h = new Date(start).getHours();
  return h >= 18 || h < 6 ? "noche" : "siesta";
}

export const isNight = (s) => (s.sueno || defaultSleepKind(s.inicio)) === "noche";

// Recorre los sueños terminados y junta las muestras reales de cada día.
export function learn(events, now = Date.now(), days = HISTORY_DAYS) {
  const from = now - days * DAY;
  const sleeps = events
    .filter((e) => e.tipo === "sueno" && e.fin && e.inicio >= from - DAY)
    .sort((a, b) => a.inicio - b.inicio);
  const ww = []; // ww[i] = minutos despierto antes de la siesta i+1
  const bed = []; // minutos despierto antes de dormir de noche
  const napLen = []; // napLen[i] = minutos de la siesta i+1
  const napCounts = []; // siestas de cada día completo
  const bedtimes = []; // minutos desde medianoche a la hora de dormir
  let idx = null; // siestas hechas desde que se despertó a la mañana; null = aún no empezó el día
  for (let k = 1; k < sleeps.length; k++) {
    const p = sleeps[k - 1];
    const s = sleeps[k];
    const gap = (s.inicio - p.fin) / MIN;
    if (s.inicio < from) {
      idx = isNight(s) ? null : isNight(p) ? 1 : idx === null ? null : idx + 1;
      continue;
    }
    const valid = gap >= 10 && gap <= 8 * 60;
    if (!isNight(s)) {
      if (isNight(p)) idx = 0;
      if (idx !== null) {
        if (valid) (ww[idx] ||= []).push(gap);
        (napLen[idx] ||= []).push((s.fin - s.inicio) / MIN);
        idx++;
      }
    } else if (!isNight(p)) {
      if (idx !== null) {
        if (valid) bed.push(gap);
        napCounts.push(idx);
        const d = new Date(s.inicio);
        bedtimes.push(((d.getHours() + 24 - 12) % 24) * 60 + d.getMinutes()); // desde el mediodía, para que 00:30 quede después de 23:00
      }
      idx = null;
    }
  }
  return { ww, bed, napLen, napCounts, bedtimes };
}

// Combina la tabla con lo aprendido. weight: cuánto pesan los datos reales (0 a 1).
const blend = (tableValue, samples, lo, hi) => {
  const m = median(samples || []);
  if (m === null) return { value: tableValue, n: 0 };
  const n = samples.length;
  const w = n / (n + 3);
  return { value: clamp(tableValue + (m - tableValue) * w, lo, hi), n };
};

// Plan del día: cuántas siestas, cada ventana de vigilia y cuánto dura cada siesta.
export function model(birth, events, now = Date.now()) {
  const { months } = age(birth, now);
  const t = tableFor(months);
  const data = learn(events, now);
  const realNaps = median(data.napCounts.slice(-7));
  const naps = realNaps === null ? t.siestasTipicas : clamp(Math.round(realNaps), t.siestas[0], t.siestas[1]);
  const [lo, hi] = t.ventana;
  const tableWW = (i) => lo + ((hi - lo) * i) / Math.max(1, naps); // de la más corta a la más larga
  const windows = [];
  for (let i = 0; i < naps; i++) windows.push(blend(tableWW(i), data.ww[i], lo * 0.75, hi * 1.25));
  const bedWindow = blend(hi, data.bed, lo * 0.75, hi * 1.3);
  const napLengths = [];
  for (let i = 0; i < naps; i++) napLengths.push(blend(t.duracionSiesta, data.napLen[i], 20, 180).value);
  const bt = median(data.bedtimes.slice(-7));
  const bedtime = bt === null ? 20 * 60 : ((bt / 60 + 12) % 24) * 60; // minutos desde medianoche
  const days = data.napCounts.length;
  return { months, table: t, naps, windows, bedWindow, napLengths, bedtime, days };
}

// Arma el resto del día a partir de un despertar (real o previsto) y de las siestas ya hechas.
function planFrom(m, wake, napsDone) {
  const plan = [];
  let i = napsDone;
  for (let guard = 0; guard < 10; guard++) {
    const napStart = i < m.naps ? wake + m.windows[i].value * MIN : null;
    const minutesOfDay = napStart && new Date(napStart).getHours() * 60 + new Date(napStart).getMinutes();
    // Si ya hizo todas las siestas, o la siesta caería muy cerca de la hora de dormir, toca la noche.
    if (!napStart || minutesOfDay > m.bedtime - 60) {
      plan.push({ kind: "noche", start: wake + m.bedWindow.value * MIN, end: null, number: null });
      break;
    }
    const len = m.napLengths[i] * MIN;
    plan.push({ kind: "siesta", start: napStart, end: napStart + len, number: i + 1 });
    wake = napStart + len;
    i++;
  }
  return plan;
}

// Siestas hechas desde que se despertó a la mañana (contando hacia atrás hasta el último sueño de noche).
function napsSinceMorning(done) {
  let n = 0;
  for (let k = done.length - 1; k >= 0 && !isNight(done[k]); k--) n++;
  return n;
}

// Qué viene ahora: si está dormido, o cuándo sería el próximo sueño (y el resto del día).
export function predict(birth, events, now = Date.now()) {
  const m = model(birth, events, now);
  const sleeps = events.filter((e) => e.tipo === "sueno").sort((a, b) => a.inicio - b.inicio);
  const open = sleeps.filter((s) => !s.fin && s.inicio <= now).pop();
  const done = sleeps.filter((s) => s.fin && s.fin <= now);
  if (open) {
    const kind = isNight(open) ? "noche" : "siesta";
    if (kind === "noche") return { asleep: true, since: open.inicio, kind, model: m, plan: [] };
    // En siesta: se estima cuándo se despierta y desde ahí sigue el resto del día.
    const number = napsSinceMorning(done.filter((s) => s.inicio < open.inicio)) + 1;
    const len = m.napLengths[Math.min(number, m.naps) - 1] * MIN;
    const wakeAt = Math.max(open.inicio + len, now + MIN);
    const plan = planFrom(m, wakeAt, number);
    return { asleep: true, since: open.inicio, kind, number, wakeAt, model: m, plan };
  }
  const last = done[done.length - 1];
  if (!last || now - last.fin > 16 * HOUR) return { asleep: false, next: null, model: m, plan: [] };
  const napsDone = napsSinceMorning(done);
  const plan = planFrom(m, last.fin, napsDone);
  return { asleep: false, next: plan[0] || null, lastWake: last.fin, napsDone, model: m, plan };
}

// Resumen mínimo para guardar en Firestore (lo usa el aviso automático).
export function summary(p) {
  if (!p || p.asleep || !p.next) return { asleep: !!p?.asleep, start: null, kind: null, number: null };
  return { asleep: false, start: Math.round(p.next.start / MIN) * MIN, kind: p.next.kind, number: p.next.number };
}

// Texto de la próxima siesta o noche: "2.ª siesta" / "dormir de noche".
export const nextLabel = (n) => (n.kind === "noche" ? "dormir de noche" : `${n.number}.ª siesta`);

// ¿Corresponde mandar el aviso "faltan X min"? (lo usan la app abierta y el aviso automático)
export function alertDue(sum, minutesBefore, now = Date.now(), alreadySentFor = null) {
  if (!sum || sum.asleep || !sum.start) return false;
  if (alreadySentFor === sum.start) return false;
  const at = sum.start - minutesBefore * MIN;
  return now >= at && now < sum.start + 10 * MIN;
}
