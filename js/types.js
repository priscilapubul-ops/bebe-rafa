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
