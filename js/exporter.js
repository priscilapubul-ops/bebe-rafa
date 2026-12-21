// Exportar todos los registros a un Excel (.xlsx), una fila por registro.
import { TYPES, SIDES } from "./types.js";
import { isNight } from "./predict.js";
import { dayKey, hhmm, dur } from "./format.js";
import { allergen, CANTIDADES, describeReaction } from "./allergens.js";

const SHEETJS = "https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs";

function eventName(e) {
  if (e.tipo === "teta") return `Teta ${SIDES[e.lado]?.toLowerCase() || ""}`.trim();
  if (e.tipo === "sueno") return isNight(e) ? "Sueño nocturno" : "Siesta";
  return TYPES[e.tipo]?.label || e.tipo;
}

const fecha = (ms) => dayKey(ms).split("-").reverse().join("/");

// Filas de la planilla (también las usan las pruebas).
export function exportRows(events, nameOf = (x) => x || "") {
  const header = ["Fecha", "Evento", "Inicio", "Fecha fin", "Fin", "Duración", "Minutos", "Cantidad (ml)", "Nota", "Alérgenos", "Porción", "Forma", "Reacción", "Cargado por"];
  const rows = [...events]
    .sort((a, b) => a.inicio - b.inicio)
    .map((e) => {
      const len = e.fin ? e.fin - e.inicio : null;
      return [
        fecha(e.inicio),
        eventName(e),
        hhmm(e.inicio),
        e.fin ? fecha(e.fin) : "",
        e.fin ? hhmm(e.fin) : "",
        len != null && len > 0 ? dur(len) : "",
        len != null && len > 0 ? Math.round(len / 60_000) : "",
        e.ml ?? "",
        e.nota || "",
        (e.alergenos || []).map((id) => allergen(id).label).join(", "),
        CANTIDADES[e.cantidad] || "",
        e.forma || "",
        e.reaccion ? `${e.reaccion.inicio ? `${hhmm(e.reaccion.inicio)} · ` : ""}${describeReaction(e.reaccion)}` || "Sí" : "",
        nameOf(e.por),
      ];
    });
  return [header, ...rows];
}

export async function downloadExcel(events, babyName, nameOf) {
  const XLSX = await import(SHEETJS);
  const ws = XLSX.utils.aoa_to_sheet(exportRows(events, nameOf));
  ws["!cols"] = [12, 16, 8, 12, 8, 14, 9, 13, 24, 18, 12, 18, 30, 14].map((wch) => ({ wch }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Registros");
  XLSX.writeFile(wb, `${babyName}-${dayKey(Date.now())}.xlsx`);
}
