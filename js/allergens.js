// Alérgenos de la alimentación complementaria: cuáles se siguen, en qué estado está cada uno
// y la regla de presentarlos solos. Sin pantalla: todo esto tiene pruebas en tests/.
//
// Cada vez que come un alérgeno se guarda como un registro de Sólidos con estos campos:
//   alergenos: ["huevo"]                      uno o más (ver puedeCombinar)
//   cantidad: "probadita" | "cucharadita" | "porcion"
//   forma: "huevo duro"                       opcional
//   reaccion: null | { sintomas: [...], gravedad, inicio, nota }
// Lo único que no está en los registros es cuándo se sacó de pausa cada alérgeno
// (documento bebeEstado/alergenos: { liberado: { huevo: { at, por } } }).

export const ALLERGENS = [
  { id: "leche", label: "Leche de vaca", icon: "🥛" },
  { id: "huevo", label: "Huevo", icon: "🥚" },
  { id: "mani", label: "Maní", icon: "🥜" },
  { id: "frutos_secos", label: "Frutos secos", icon: "🌰" },
  { id: "trigo", label: "Trigo / gluten", icon: "🌾" },
  { id: "soja", label: "Soja", icon: "🫘" },
  { id: "pescado", label: "Pescado", icon: "🐟" },
  { id: "mariscos", label: "Mariscos", icon: "🦐" },
  { id: "sesamo", label: "Sésamo", icon: "🌱" },
];
export const ALLERGEN_IDS = ALLERGENS.map((a) => a.id);
export const allergen = (id) => ALLERGENS.find((a) => a.id === id) || { id, label: id, icon: "•" };

export const CANTIDADES = { probadita: "Probadita", cucharadita: "Cucharadita", porcion: "Porción" };
export const SINTOMAS = {
  ronchas: "Ronchas",
  enrojecimiento: "Enrojecimiento",
  hinchazon: "Hinchazón",
  vomito: "Vómito",
  diarrea: "Diarrea",
  otro: "Otro",
};
export const GRAVEDAD = { leve: "Leve", moderada: "Moderada", fuerte: "Fuerte" };

// Veces sin reacción que hacen falta para darlo por incorporado.
export const VECES = 3;

export const ESTADOS = {
  no_probado: { label: "No probado", color: "var(--a-no)" },
  probando: { label: "Probando", color: "var(--a-probando)" },
  incorporado: { label: "Incorporado", color: "var(--a-ok)" },
  reaccion: { label: "Con reacción", color: "var(--a-reaccion)" },
};

export const hasAllergens = (e) => e?.tipo === "solidos" && Array.isArray(e.alergenos) && e.alergenos.length > 0;

// Estado de un alérgeno.
//  - veces: las veces que lo comió sin reacción (cada vez cuenta, sean o no días seguidos).
//  - Si tuvo una reacción después de la última vez que lo sacaron de pausa, queda "con reacción"
//    hasta que alguien lo saque a mano; después sigue contando desde donde estaba.
export function statusOf(id, events, liberado = {}) {
  const mine = events.filter((e) => hasAllergens(e) && e.alergenos.includes(id)).sort((a, b) => a.inicio - b.inicio);
  const veces = mine.filter((e) => !e.reaccion).length;
  const reacciones = mine.filter((e) => e.reaccion);
  const ultimaReaccion = reacciones.at(-1) || null;
  const libre = liberado?.[id]?.at || 0;
  const enPausa = !!ultimaReaccion && ultimaReaccion.inicio > libre;
  const estado = enPausa ? "reaccion" : veces >= VECES ? "incorporado" : veces > 0 ? "probando" : "no_probado";
  return { id, estado, veces, total: mine.length, ultima: mine.at(-1)?.inicio || null, ultimaReaccion, enPausa, registros: mine };
}

export function allStatus(events, liberado = {}) {
  return Object.fromEntries(ALLERGEN_IDS.map((id) => [id, statusOf(id, events, liberado)]));
}

// Se presentan solos hasta que se demuestra que no dan reacción: en un mismo registro puede haber
// a lo sumo un alérgeno que todavía no esté incorporado. Los incorporados se combinan libremente.
// `events` son los demás registros (al editar, sin el que se está editando).
// Devuelve null si se puede, o el texto que explica por qué no.
export function puedeCombinar(ids, events, liberado = {}) {
  if (!ids.length) return "Elegí un alérgeno";
  const nuevos = ids.filter((id) => statusOf(id, events, liberado).estado !== "incorporado");
  if (nuevos.length <= 1) return null;
  return `${nuevos.map((id) => allergen(id).label).join(", ")} todavía no están incorporados: se ofrecen de a uno.`;
}

// Texto corto de un registro con alérgenos (Historial, Excel).
export function describe(e) {
  const names = (e.alergenos || []).map((id) => allergen(id).label).join(", ");
  const extra = [CANTIDADES[e.cantidad], e.forma].filter(Boolean).join(", ");
  return `${names}${extra ? ` (${extra})` : ""}`;
}

export function describeReaction(r) {
  if (!r) return "";
  const s = (r.sintomas || []).map((k) => SINTOMAS[k] || k).join(", ");
  return [GRAVEDAD[r.gravedad], s, r.nota].filter(Boolean).join(" · ");
}
