// Formatos de horas, duraciones y fechas en español.
const MIN = 60_000;

export const pad = (n) => String(n).padStart(2, "0");
export const hhmm = (ms) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

// 95 min → "1 h 35 min" · 28 h → "1 día y 4 horas"
export function dur(ms, { seconds = false } = {}) {
  if (ms == null || ms < 0) return "";
  const totalSec = Math.round(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  if (h >= 24) {
    const d = Math.floor(h / 24);
    const rh = h % 24;
    return `${d} ${d === 1 ? "día" : "días"}${rh ? ` y ${rh} ${rh === 1 ? "hora" : "horas"}` : ""}`;
  }
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (seconds && h === 0 && m < 10) return m ? `${m} min ${s} s` : `${s} s`;
  if (h && m) return `${h} h ${m} min`;
  if (h) return `${h} h`;
  return `${m} min`;
}

// Cronómetro: 00:12:05
export function clock(ms) {
  const t = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(t / 3600))}:${pad(Math.floor((t % 3600) / 60))}:${pad(t % 60)}`;
}

// "hace 1 h 20 min" / "recién"
export function ago(ms, now = Date.now()) {
  const diff = now - ms;
  if (diff < MIN) return "recién";
  return `hace ${dur(diff)}`;
}

// "en 25 min" / "hace 5 min"
export function relative(ms, now = Date.now()) {
  return ms >= now ? `en ${dur(Math.max(ms - now, MIN))}` : `hace ${dur(Math.max(now - ms, MIN))}`;
}

export const dayKey = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const startOfDay = (ms) => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

const DAYS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

// "Hoy, 16 dic" / "Ayer, 15 dic" / "lun 14 dic"
export function dayTitle(ms, now = Date.now()) {
  const d = new Date(ms);
  const label = `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== new Date(now).getFullYear() ? " " + d.getFullYear() : ""}`;
  const diff = Math.round((startOfDay(now) - startOfDay(ms)) / 86400_000);
  if (diff === 0) return `Hoy, ${label}`;
  if (diff === 1) return `Ayer, ${label}`;
  return `${DAYS[d.getDay()]} ${label}`;
}

// Para <input type="datetime-local">
export const toLocalInput = (ms) => {
  const d = new Date(ms);
  return `${dayKey(ms)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const fromLocalInput = (s) => (s ? new Date(s).getTime() : null);

export const ageText = ({ months, days }) => `${months} m ${days} d`;
