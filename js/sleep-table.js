// Tabla estándar de sueño por mes de vida (bebés nacidos a término).
// Valores de referencia habituales en guías pediátricas de sueño: horas totales según el consenso
// de la Academia Americana de Medicina del Sueño (AASM) y ventanas de vigilia y siestas según las
// guías de uso común. Son rangos orientativos: cada bebé es distinto, y la app los ajusta con los
// datos reales que se van cargando (ver predict.js).
//
// meses: meses cumplidos
// siestas: [mín, máx] siestas por día · siestasTipicas: las que se usan para predecir si aún no hay datos
// ventana: [mín, máx] minutos despierto entre sueños (la primera del día suele ser la más corta
//          y la anterior a dormir de noche, la más larga)
// diurno / nocturno / total: [mín, máx] horas de sueño
// duracionSiesta: minutos típicos de cada siesta

export const SLEEP_TABLE = [
  { meses: 0, siestas: [4, 8], siestasTipicas: 5, ventana: [35, 60], diurno: [6, 9], nocturno: [8, 9], total: [14, 17], duracionSiesta: 60 },
  { meses: 1, siestas: [4, 6], siestasTipicas: 5, ventana: [50, 90], diurno: [5, 8], nocturno: [8, 10], total: [14, 17], duracionSiesta: 60 },
  { meses: 2, siestas: [4, 5], siestasTipicas: 4, ventana: [60, 105], diurno: [4, 6], nocturno: [9, 11], total: [14, 17], duracionSiesta: 60 },
  { meses: 3, siestas: [4, 5], siestasTipicas: 4, ventana: [75, 120], diurno: [4, 5], nocturno: [10, 11], total: [14, 16], duracionSiesta: 60 },
  { meses: 4, siestas: [3, 4], siestasTipicas: 3, ventana: [90, 150], diurno: [3, 4.5], nocturno: [10, 12], total: [12, 16], duracionSiesta: 70 },
  { meses: 5, siestas: [3, 3], siestasTipicas: 3, ventana: [120, 165], diurno: [3, 4], nocturno: [10, 12], total: [12, 15], duracionSiesta: 75 },
  { meses: 6, siestas: [2, 3], siestasTipicas: 3, ventana: [120, 180], diurno: [2.5, 3.5], nocturno: [11, 12], total: [12, 15], duracionSiesta: 80 },
  { meses: 7, siestas: [2, 3], siestasTipicas: 3, ventana: [150, 210], diurno: [2.5, 3.5], nocturno: [11, 12], total: [12, 15], duracionSiesta: 75 },
  { meses: 8, siestas: [2, 3], siestasTipicas: 2, ventana: [150, 210], diurno: [2, 3.5], nocturno: [11, 12], total: [12, 15], duracionSiesta: 90 },
  { meses: 9, siestas: [2, 2], siestasTipicas: 2, ventana: [180, 240], diurno: [2, 3], nocturno: [11, 12], total: [12, 15], duracionSiesta: 90 },
  { meses: 10, siestas: [2, 2], siestasTipicas: 2, ventana: [180, 240], diurno: [2, 3], nocturno: [11, 12], total: [12, 15], duracionSiesta: 90 },
  { meses: 11, siestas: [2, 2], siestasTipicas: 2, ventana: [180, 240], diurno: [2, 3], nocturno: [11, 12], total: [12, 14], duracionSiesta: 90 },
  { meses: 12, siestas: [1, 2], siestasTipicas: 2, ventana: [180, 270], diurno: [2, 3], nocturno: [11, 12], total: [11, 14], duracionSiesta: 90 },
  { meses: 13, siestas: [1, 2], siestasTipicas: 2, ventana: [195, 285], diurno: [2, 3], nocturno: [11, 12], total: [11, 14], duracionSiesta: 90 },
  { meses: 14, siestas: [1, 2], siestasTipicas: 2, ventana: [210, 300], diurno: [2, 3], nocturno: [11, 12], total: [11, 14], duracionSiesta: 90 },
  { meses: 15, siestas: [1, 2], siestasTipicas: 1, ventana: [240, 330], diurno: [1.5, 3], nocturno: [11, 12], total: [11, 14], duracionSiesta: 120 },
  { meses: 16, siestas: [1, 1], siestasTipicas: 1, ventana: [270, 360], diurno: [1.5, 3], nocturno: [11, 12], total: [11, 14], duracionSiesta: 120 },
  { meses: 18, siestas: [1, 1], siestasTipicas: 1, ventana: [300, 360], diurno: [1.5, 2.5], nocturno: [11, 12], total: [11, 14], duracionSiesta: 120 },
];

// Fila de la tabla para una edad en meses cumplidos (de 18 en adelante usa la última).
export function tableFor(months) {
  let row = SLEEP_TABLE[0];
  for (const r of SLEEP_TABLE) if (months >= r.meses) row = r;
  return row;
}
