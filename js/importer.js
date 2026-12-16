// Importar el historial que exporta Erby (Excel o CSV).
// Como el formato exacto puede variar, el importador busca las columnas por su nombre
// (tipo / evento / actividad, inicio / fecha / hora, fin, duración, lado, cantidad, notas)
// y reconoce cada tipo de registro por palabras clave, en español o en inglés.

const SHEETJS = "https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs";

export const norm = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

// Lee la primera hoja con datos y devuelve una lista de filas (arreglos de celdas).
export async function readSpreadsheet(file) {
  const XLSX = await import(SHEETJS);
  const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
  const all = [];
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null });
    all.push(...rows);
  }
  return all;
}

const COLS = {
  tipo: /^(tipo|evento|actividad|categoria|accion|type|event|activity|category|registro)/,
  subtipo: /^(subtipo|detalle|subcategoria|subtype|detail)/,
  inicio: /^(inicio|comienzo|empieza|desde|hora de inicio|fecha de inicio|start|from|begin)/,
  fecha: /^(fecha|dia|date|day)$/,
  hora: /^(hora|time)$/,
  fin: /^(fin|final|termina|hasta|hora de fin|fecha de fin|end|to|finish)/,
  duracion: /^(duracion|tiempo|duration|length)/,
  lado: /^(lado|pecho|side|breast)/,
  cantidad: /^(cantidad|volumen|ml|amount|quantity|volume)/,
  nota: /^(nota|notas|comentario|comentarios|descripcion|note|notes|comment)/,
};

// Encuentra la fila de títulos (la primera con al menos dos columnas reconocidas).
function findHeader(rows) {
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const map = {};
    (rows[r] || []).forEach((cell, i) => {
      const h = norm(cell);
      if (!h) return;
      for (const [key, re] of Object.entries(COLS)) if (map[key] === undefined && re.test(h)) map[key] = i;
    });
    if (Object.keys(map).length >= 2 && (map.tipo !== undefined || map.subtipo !== undefined)) return { row: r, map };
  }
  return null;
}

// Fecha: Date, número de Excel, "16/12/2026 07:02", "2026-12-16 07:02:00", etc.
export function parseDate(v, timeV) {
  if (v == null || v === "") return null;
  let d = null;
  if (v instanceof Date) d = new Date(v.getTime());
  else if (typeof v === "number") d = new Date(Math.round((v - 25569) * 86400_000) + new Date().getTimezoneOffset() * 60_000);
  else {
    const s = String(v).trim();
    let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?:[ ,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]\.?\s?m\.?)?)?/i);
    if (m) {
      let y = Number(m[3]);
      if (y < 100) y += 2000;
      let h = Number(m[4] || 0);
      if (m[7] && /p/i.test(m[7]) && h < 12) h += 12;
      if (m[7] && /a/i.test(m[7]) && h === 12) h = 0;
      d = new Date(y, Number(m[2]) - 1, Number(m[1]), h, Number(m[5] || 0), Number(m[6] || 0));
    } else if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/))) {
      d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] || 0), Number(m[5] || 0), Number(m[6] || 0));
    }
  }
  if (!d || isNaN(d)) return null;
  if (timeV != null && timeV !== "") {
    const t = parseTime(timeV);
    if (t != null) d.setHours(0, 0, 0, 0), d.setTime(d.getTime() + t);
  }
  return d.getTime();
}

// Hora del día en ms desde medianoche: "07:02", 0.29 (fracción de Excel), Date.
function parseTime(v) {
  if (v instanceof Date) return ((v.getHours() * 60 + v.getMinutes()) * 60 + v.getSeconds()) * 1000;
  if (typeof v === "number") return Math.round((v % 1) * 86400_000);
  const m = String(v).match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]\.?\s?m\.?)?/i);
  if (!m) return null;
  let h = Number(m[1]);
  if (m[4] && /p/i.test(m[4]) && h < 12) h += 12;
  if (m[4] && /a/i.test(m[4]) && h === 12) h = 0;
  return ((h * 60 + Number(m[2])) * 60 + Number(m[3] || 0)) * 1000;
}

// Duración en ms: "4 min 33 seg", "1 hr 38 min", "00:04:33", "04:33", 12 (minutos), fracción de día.
export function parseDuration(v) {
  if (v == null || v === "") return null;
  if (v instanceof Date) return ((v.getHours() * 60 + v.getMinutes()) * 60 + v.getSeconds()) * 1000;
  if (typeof v === "number") return v < 1 ? Math.round(v * 86400_000) : Math.round(v * 60_000);
  const s = norm(v);
  let m = s.match(/^(\d+):(\d{2})(?::(\d{2}))?$/);
  if (m) return m[3] !== undefined ? ((+m[1] * 60 + +m[2]) * 60 + +m[3]) * 1000 : (+m[1] * 60 + +m[2]) * 1000;
  let ms = 0;
  let found = false;
  for (const [re, mult] of [[/(\d+(?:[.,]\d+)?)\s*(?:h|hr|hrs|hora|horas)\b/, 3600_000], [/(\d+(?:[.,]\d+)?)\s*(?:m|min|mins|minuto|minutos)\b/, 60_000], [/(\d+)\s*(?:s|seg|segs|segundo|segundos|sec)\b/, 1000]]) {
    const x = s.match(re);
    if (x) {
      ms += Number(x[1].replace(",", ".")) * mult;
      found = true;
    }
  }
  if (found) return Math.round(ms);
  const n = Number(s.replace(",", "."));
  return isNaN(n) ? null : Math.round(n * 60_000);
}

// Reconoce el tipo por palabras clave. Devuelve { tipo, lado?, sueno? } o null.
export function classify(text) {
  const t = norm(text);
  if (!t) return null;
  if (/extracc|sacaleche|pump/.test(t)) return null;
  if (/orina|pis|pipi|mojad|pee|wet|urin/.test(t)) return { tipo: "pis" };
  if (/deposic|caca|popo|heces|poo|dirty|stool/.test(t)) return { tipo: "caca" };
  if (/vomit|regurg|spit/.test(t)) return { tipo: "vomito" };
  if (/bano|bath/.test(t)) return { tipo: "bano" };
  if (/sueno|siesta|dorm|sleep|nap/.test(t)) return { tipo: "sueno", sueno: /noct|noche|night/.test(t) ? "noche" : /siesta|diurn|nap|day/.test(t) ? "siesta" : undefined };
  if (/mamadera|biberon|formula|bottle/.test(t)) return { tipo: "mamadera" };
  if (/solido|comida|papilla|pure|solid|food|meal/.test(t)) return { tipo: "solidos" };
  if (/izq|left/.test(t)) return { tipo: "teta", lado: "izq" };
  if (/der|right/.test(t)) return { tipo: "teta", lado: "der" };
  if (/teta|pecho|lactancia|amamant|\blm\b|breast|nursing|aliment/.test(t)) return { tipo: "teta" };
  return null;
}

const sideOf = (v) => {
  const t = norm(v);
  if (/izq|left|^i$|^l$/.test(t)) return "izq";
  if (/der|right|^d$|^r$/.test(t)) return "der";
  return null;
};

export function parseErby(rows) {
  const head = findHeader(rows);
  const events = [];
  const unknown = new Set();
  let skipped = 0;
  if (!head) return { events, skipped: rows.length, unknown: [] };
  const { map } = head;
  const cell = (row, key) => (map[key] === undefined ? null : row[map[key]]);
  for (const row of rows.slice(head.row + 1)) {
    if (!row || row.every((c) => c == null || c === "")) continue;
    const label = [cell(row, "tipo"), cell(row, "subtipo")].filter((x) => x != null && x !== "").join(" ");
    const kind = classify(label);
    if (!kind) {
      skipped++;
      if (label) unknown.add(String(label).slice(0, 40));
      continue;
    }
    // El inicio puede venir con fecha y hora, o solo la hora (con la fecha en otra columna, como en Erby).
    const startCell = cell(row, "inicio");
    let inicio = parseDate(startCell);
    if (!inicio && cell(row, "fecha") != null) {
      const timeCell = startCell != null && parseTime(startCell) != null ? startCell : cell(row, "hora");
      inicio = parseDate(cell(row, "fecha"), timeCell);
    }
    if (!inicio) {
      skipped++;
      continue;
    }
    const ev = { tipo: kind.tipo, inicio, importado: "erby" };
    if (kind.tipo === "teta" || kind.tipo === "sueno") {
      let fin = parseDate(cell(row, "fin"));
      // Si el fin trae solo la hora, se toma del mismo día (o del siguiente si es más temprano).
      if (!fin && cell(row, "fin") != null) {
        const t = parseTime(cell(row, "fin"));
        if (t != null) {
          const d = new Date(inicio);
          d.setHours(0, 0, 0, 0);
          fin = d.getTime() + t;
          if (fin < inicio) fin += 86400_000;
        }
      }
      if (!fin) {
        const len = parseDuration(cell(row, "duracion"));
        if (len != null) fin = inicio + len;
      }
      ev.fin = fin && fin >= inicio ? fin : inicio;
    }
    if (kind.tipo === "teta") ev.lado = kind.lado || sideOf(cell(row, "lado")) || sideOf(cell(row, "subtipo")) || "izq";
    if (kind.tipo === "sueno") {
      const h = new Date(inicio).getHours();
      ev.sueno = kind.sueno || (h >= 18 || h < 6 ? "noche" : "siesta");
    }
    if (kind.tipo === "mamadera") {
      const n = parseFloat(String(cell(row, "cantidad") ?? "").replace(",", "."));
      ev.ml = isNaN(n) ? null : n;
    }
    const nota = cell(row, "nota");
    if (nota) ev.nota = String(nota).slice(0, 200);
    ev.id = `erby-${ev.tipo}-${inicio}${ev.lado ? "-" + ev.lado : ""}`;
    events.push(ev);
  }
  // Mismo id dos veces en el archivo: queda uno.
  const unique = [...new Map(events.map((e) => [e.id, e])).values()];
  return { events: unique, skipped, unknown: [...unknown] };
}
