// Tipos de registro: nombre, ícono y color de cada uno.
export const TYPES = {
  teta: { label: "Teta", icon: "🤱", color: "var(--c-teta)" },
  mamadera: { label: "Mamadera", icon: "🍼", color: "var(--c-mamadera)" },
  solidos: { label: "Sólidos", icon: "🥣", color: "var(--c-solidos)" },
  sueno: { label: "Sueño", icon: "😴", color: "var(--c-sueno)" },
  pis: { label: "Pis", icon: "💧", color: "var(--c-pis)" },
  caca: { label: "Caca", icon: "💩", color: "var(--c-caca)" },
  vomito: { label: "Vómito", icon: "🤮", color: "var(--c-vomito)" },
  bano: { label: "Baño", icon: "🛁", color: "var(--c-bano)" },
};

export const SIDES = { izq: "Izquierda", der: "Derecha" };

// Tipos que tienen duración (inicio y fin).
export const hasDuration = (tipo) => tipo === "teta" || tipo === "sueno";

// Ícono de teta: una forma de pecho, rosa la izquierda y verde la derecha (la derecha, espejada).
export const SIDE_COLORS = { izq: "var(--c-izq)", der: "var(--c-der)" };
export function breast(side = "izq", size = 28) {
  const flip = side === "der" ? ' transform="matrix(-1 0 0 1 48 0)"' : "";
  return `<svg class="breast" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true"><path${flip} fill="${SIDE_COLORS[side] || SIDE_COLORS.izq}" d="M11 5.5C11 4.1 12.1 3 13.5 3h3C17.9 3 19 4.1 19 5.5V19c11 .5 22 5.6 22 15.5C41 41.5 35 45 27 45 15.5 45 7 38.5 7 28c0-3.6 1.5-6.6 4-8.6z"/></svg>`;
}

// Ícono de un registro (HTML): el pecho para la teta, el emoji para el resto.
export const iconOf = (e, size) => (e.tipo === "teta" ? breast(e.lado, size) : TYPES[e.tipo]?.icon || "•");
export const colorOf = (e) => (e.tipo === "teta" ? SIDE_COLORS[e.lado] || TYPES.teta.color : TYPES[e.tipo]?.color);
