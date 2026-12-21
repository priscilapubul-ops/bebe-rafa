import { store, demoMode, C } from "./store.js";
import { defaults, pushConfig } from "./config.js";
import { TYPES, SIDES, hasDuration, breast, iconOf, colorOf } from "./types.js";
import { age, predict, summary, nextLabel, alertDue, defaultSleepKind, isNight } from "./predict.js";
import { SLEEP_TABLE } from "./sleep-table.js";
import { hhmm, dur, clock, ago, relative, dayKey, startOfDay, dayTitle, toLocalInput, fromLocalInput, ageText } from "./format.js";
import { esc, toast, openModal } from "./ui.js";
import { parseErby, readSpreadsheet } from "./importer.js";
import { downloadExcel } from "./exporter.js";
import { ALLERGENS, ALLERGEN_IDS, allergen, CANTIDADES, SINTOMAS, GRAVEDAD, VECES, ESTADOS, hasAllergens, statusOf, allStatus, puedeCombinar, describeReaction } from "./allergens.js";

const $view = document.getElementById("view");
const $modal = document.getElementById("modal");
const $tabbar = document.getElementById("tabbar");
const $baby = document.getElementById("baby");

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const LIVE_DAYS = 35; // días que se mantienen sincronizados en vivo

const state = {
  user: null,
  config: null,
  events: [],
  older: [], // historial viejo cargado a pedido
  olderFrom: null,
  prefs: null,
  savedPrediction: undefined,
  allergenEvents: [], // todas las veces que comió un alérgeno, desde la primera
  allergenState: null, // bebeEstado/alergenos: cuándo se sacó de pausa cada uno
  filter: "",
  unsub: [],
};

const birth = () => state.config?.nacimiento || defaults.nacimiento || new Date().toISOString().slice(0, 10);
const babyName = () => state.config?.nombre || defaults.nombre || "Bebé";

function memberName(email) {
  if (!email) return "";
  const m = (state.config?.miembros || []).find((x) => x.email === email);
  if (m?.nombre) return m.nombre;
  if (email === state.user?.email) return state.user.name;
  return email.split("@")[0];
}
const initial = (email) => (memberName(email) || "?").trim().charAt(0).toUpperCase();

// ---------- registros ----------
const lastOf = (tipo, extra = () => true) => {
  for (let i = state.events.length - 1; i >= 0; i--) {
    const e = state.events[i];
    if (e.tipo === tipo && extra(e)) return e;
  }
  return null;
};
const running = (tipo) => state.events.filter((e) => e.tipo === tipo && !e.fin && hasDuration(e.tipo)).pop() || null;

async function save(ev, msg) {
  try {
    const id = await store.saveEvent(ev);
    if (msg) toast(msg);
    return id;
  } catch (err) {
    console.error(err);
    toast("No se pudo guardar. Probá de nuevo.");
    return null;
  }
}

async function quickLog(tipo) {
  const id = await save({ tipo, inicio: Date.now() });
  if (!id) return;
  toast(`${TYPES[tipo].icon} ${TYPES[tipo].label} · ${hhmm(Date.now())}`, [
    { label: "Editar", onClick: () => editEvent({ id, tipo, inicio: Date.now() }) },
    { label: "Deshacer", onClick: () => store.deleteEvent(id) },
  ]);
}

async function startFeed(lado) {
  const now = Date.now();
  const cur = running("teta");
  if (cur) {
    if (cur.lado === lado) return;
    await save({ id: cur.id, fin: now }); // cambiar de lado: termina el anterior
  }
  await save({ tipo: "teta", lado, inicio: now, fin: null }, `Teta ${SIDES[lado].toLowerCase()} en curso`);
}

async function stopRunning(tipo) {
  const cur = running(tipo);
  if (!cur) return;
  await save({ id: cur.id, fin: Date.now() }, tipo === "sueno" ? `Se despertó · durmió ${dur(Date.now() - cur.inicio)}` : `Listo · ${dur(Date.now() - cur.inicio)}`);
}

async function startSleep() {
  const now = Date.now();
  await save({ tipo: "sueno", inicio: now, fin: null, sueno: defaultSleepKind(now) }, "A dormir 😴");
}

// ---------- formulario ----------
function editEvent(ev) {
  if (hasAllergens(ev)) return allergenForm(ev);
  const isNew = !ev.id;
  let tipo = ev.tipo || "pis";
  const body = () => {
    const e = { ...ev, tipo };
    const start = e.inicio || Date.now();
    const fields = [];
    if (tipo === "teta") {
      fields.push(`<div class="seg">${Object.entries(SIDES).map(([k, v]) => `<label><input type="radio" name="lado" value="${k}" ${(e.lado || "izq") === k ? "checked" : ""}><span>${breast(k, 22)} ${v}</span></label>`).join("")}</div>`);
    }
    if (tipo === "sueno") {
      const kind = e.sueno || defaultSleepKind(start);
      fields.push(`<div class="seg">${[["siesta", "Siesta"], ["noche", "Noche"]].map(([k, v]) => `<label><input type="radio" name="sueno" value="${k}" ${kind === k ? "checked" : ""}><span>${v}</span></label>`).join("")}</div>`);
    }
    fields.push(`<label>${hasDuration(tipo) ? "Empezó" : "Fecha y hora"}<input type="datetime-local" name="inicio" value="${toLocalInput(start)}" required></label>`);
    if (hasDuration(tipo)) {
      fields.push(`<label>Terminó <small>(vacío = en curso)</small><input type="datetime-local" name="fin" value="${e.fin ? toLocalInput(e.fin) : isNew ? toLocalInput(start) : ""}"></label>`);
    }
    if (tipo === "mamadera") fields.push(`<label>Cantidad (ml)<input type="number" name="ml" inputmode="numeric" min="0" step="5" value="${esc(e.ml ?? "")}" placeholder="120"></label>`);
    if (tipo === "solidos") fields.push(`<label>¿Qué comió? <small>(opcional)</small><input name="nota" value="${esc(e.nota || "")}" placeholder="Puré de zapallo"></label>`);
    return fields.join("");
  };
  const typeChips = Object.entries(TYPES)
    .map(([k, t]) => `<button type="button" class="chip ${k === tipo ? "on" : ""}" data-type="${k}">${t.icon} ${t.label}</button>`)
    .join("");
  openModal(
    `<form method="dialog" class="sheet" id="evForm">
      <h3>${isNew ? "Nuevo registro" : `${TYPES[tipo].icon} ${TYPES[tipo].label}`}</h3>
      ${isNew ? `<div class="chips">${typeChips}</div>` : ""}
      <div id="evFields" class="fields">${body()}</div>
      ${!isNew && ev.por ? `<p class="muted small">Cargado por ${esc(memberName(ev.por))}</p>` : ""}
      <div class="row">
        ${isNew ? "" : `<button type="button" class="btn danger" id="evDelete">Borrar</button>`}
        <span class="grow"></span>
        <button type="button" class="btn ghost" data-close>Cancelar</button>
        <button class="btn primary" value="ok">Guardar</button>
      </div>
    </form>`,
    (root) => {
      root.querySelectorAll("[data-type]").forEach((b) =>
        b.addEventListener("click", () => {
          tipo = b.dataset.type;
          root.querySelectorAll("[data-type]").forEach((x) => x.classList.toggle("on", x === b));
          root.querySelector("#evFields").innerHTML = body();
        })
      );
      root.querySelector("#evDelete")?.addEventListener("click", async () => {
        if (!confirm("¿Borrar este registro?")) return;
        $modal.close();
        await store.deleteEvent(ev.id);
        toast("Borrado");
      });
      root.querySelector("#evForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        const out = { tipo, inicio: fromLocalInput(f.get("inicio")) };
        if (!out.inicio) return toast("Falta la hora");
        if (hasDuration(tipo)) {
          out.fin = fromLocalInput(f.get("fin"));
          if (out.fin && out.fin < out.inicio) return toast("El fin es antes del inicio");
          if (out.fin === out.inicio && isNew) out.fin = tipo === "teta" ? out.inicio + 10 * MIN : out.inicio + HOUR;
        }
        if (tipo === "teta") out.lado = f.get("lado");
        if (tipo === "sueno") out.sueno = f.get("sueno");
        if (tipo === "mamadera") out.ml = f.get("ml") ? Number(f.get("ml")) : null;
        if (tipo === "solidos") out.nota = (f.get("nota") || "").trim();
        if (ev.id) out.id = ev.id;
        $modal.close();
        await save(out, "Guardado");
      });
    }
  );
}

// ---------- piezas de la pantalla ----------
function eventTitle(e) {
  const t = TYPES[e.tipo] || { label: e.tipo, icon: "•" };
  if (e.tipo === "teta") return `Teta ${SIDES[e.lado]?.toLowerCase() || ""}`.trim();
  if (e.tipo === "sueno") return isNight(e) ? "Sueño nocturno" : "Siesta";
  if (e.tipo === "mamadera") return `Mamadera${e.ml ? ` · ${e.ml} ml` : ""}`;
  if (hasAllergens(e)) return `${e.reaccion ? "⚠️ " : ""}${e.alergenos.map((id) => allergen(id).label).join(", ")}${e.cantidad ? ` · ${CANTIDADES[e.cantidad].toLowerCase()}` : ""}`;
  if (e.tipo === "solidos") return `Sólidos${e.nota ? ` · ${e.nota}` : ""}`;
  return t.label;
}

function eventRow(e) {
  const t = TYPES[e.tipo] || { icon: "•" };
  const time = hasDuration(e.tipo)
    ? e.fin
      ? `${hhmm(e.inicio)} – ${hhmm(e.fin)} · ${dur(e.fin - e.inicio, { seconds: e.tipo === "teta" })}`
      : `${hhmm(e.inicio)} – <b class="live">en curso · <span data-since="${e.inicio}">${dur(Date.now() - e.inicio)}</span></b>`
    : hhmm(e.inicio);
  return `<li class="ev" data-ev="${esc(e.id)}" style="--c:${colorOf(e)}">
    <span class="ev-ico">${iconOf(e)}</span>
    <div class="ev-main"><div class="ev-title">${esc(eventTitle(e))}</div><div class="ev-time">${time}</div></div>
    <span class="avatar sm" title="${esc(memberName(e.por))}">${esc(initial(e.por))}</span>
  </li>`;
}

function dayList(list, { newestFirst = true } = {}) {
  const groups = new Map();
  const sorted = [...list].sort((a, b) => (newestFirst ? b.inicio - a.inicio : a.inicio - b.inicio));
  for (const e of sorted) {
    const k = dayKey(e.inicio);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  if (!groups.size) return `<p class="empty">Todavía no hay registros.</p>`;
  return [...groups.values()]
    .map((g) => `<h3 class="day">${esc(dayTitle(g[0].inicio))}</h3><ul class="evs">${g.map(eventRow).join("")}</ul>`)
    .join("");
}

function bindRows(root, pool) {
  root.querySelectorAll("[data-ev]").forEach((el) =>
    el.addEventListener("click", () => {
      const e = pool.find((x) => x.id === el.dataset.ev);
      if (e) editEvent(e);
    })
  );
}

// Barra del día de 00 a 24 h: sueños reales (llenos) y previstos (punteados).
function dayBar(dayStart, events, plan = [], now = Date.now()) {
  const end = dayStart + DAY;
  const pct = (t) => (((Math.min(Math.max(t, dayStart), end) - dayStart) / DAY) * 100).toFixed(2);
  const blocks = [];
  for (const s of events.filter((e) => e.tipo === "sueno")) {
    const a = s.inicio;
    const b = s.fin || now;
    if (b <= dayStart || a >= end) continue;
    blocks.push(`<i class="blk ${isNight(s) ? "night" : ""}" style="left:${pct(a)}%;width:${(pct(b) - pct(a)).toFixed(2)}%"></i>`);
  }
  for (const p of plan) {
    const a = p.start;
    const b = p.end || Math.max(a + 45 * MIN, end);
    if (b <= dayStart || a >= end) continue;
    blocks.push(`<i class="blk plan ${p.kind === "noche" ? "night" : ""}" style="left:${pct(a)}%;width:${Math.max(0.8, pct(b) - pct(a)).toFixed(2)}%"></i>`);
  }
  const marks = [0, 3, 6, 9, 12, 15, 18, 21].map((h) => `<span style="left:${(h / 24) * 100}%">${String(h).padStart(2, "0")}</span>`).join("");
  const nowLine = now >= dayStart && now < end ? `<i class="now" style="left:${pct(now)}%"></i>` : "";
  return `<div class="daybar"><div class="hours">${marks}</div><div class="track">${blocks.join("")}${nowLine}</div></div>`;
}

function predictionCard() {
  const p = predict(birth(), state.events);
  const m = p.model;
  const basis = m.days
    ? `Tabla para ${m.months} ${m.months === 1 ? "mes" : "meses"}, ajustada con ${m.days} ${m.days === 1 ? "día" : "días"} de datos de ${esc(babyName())}`
    : `Tabla estándar para ${m.months} ${m.months === 1 ? "mes" : "meses"} (se va a ajustar con los datos que carguen)`;
  let head;
  if (p.asleep) {
    head = `<div class="pred-main">😴 ${p.kind === "noche" ? "Durmiendo (noche)" : "En siesta"} desde ${hhmm(p.since)}</div>
      <div class="pred-sub"><span data-since="${p.since}">${dur(Date.now() - p.since)}</span>${p.wakeAt ? ` · se despertaría a eso de las ${hhmm(p.wakeAt)}` : ""}</div>
      <button class="btn primary wide" data-act="wake">☀️ Se despertó</button>`;
  } else if (p.next) {
    const late = p.next.start < Date.now();
    head = `<div class="pred-main">${hhmm(p.next.start)} — ${nextLabel(p.next)}</div>
      <div class="pred-sub ${late ? "late" : ""}">${late ? `Ya le tocaría (${relative(p.next.start)})` : `Posible ${relative(p.next.start)}`} · despierto hace ${dur(Date.now() - p.lastWake)}</div>`;
  } else {
    head = `<div class="pred-main">Sin datos de sueño recientes</div>
      <div class="pred-sub">Cargá cuándo durmió o se despertó y aparece la predicción.</div>
      <button class="btn wide" data-act="add-sleep">Cargar un sueño</button>`;
  }
  const today = startOfDay(Date.now());
  // En siesta, lo que falta de la siesta actual también se dibuja como previsto.
  const barPlan = p.wakeAt ? [{ kind: "siesta", start: Date.now(), end: p.wakeAt }, ...p.plan] : p.plan;
  const showRest = p.asleep ? p.plan.length > 0 : p.plan.length > 1;
  return `<section class="card pred">
    <h2>Predicción de sueño</h2>
    ${head}
    ${dayBar(today, state.events, barPlan)}
    ${showRest ? `<p class="small muted">Resto del día: ${p.plan.map((x) => `${hhmm(x.start)} ${x.kind === "noche" ? "noche" : `siesta ${x.number}`}`).join(" · ")}</p>` : ""}
    <p class="tiny muted">${basis}</p>
  </section>`;
}

function runningCards() {
  const cards = [];
  const feed = running("teta");
  if (feed) {
    const other = feed.lado === "izq" ? "der" : "izq";
    cards.push(`<section class="card timer" style="--c:${colorOf(feed)}">
      <span class="ev-ico">${breast(feed.lado, 36)}</span>
      <div class="grow"><div class="ev-title">Teta ${SIDES[feed.lado]?.toLowerCase()}</div><div class="clock" data-clock="${feed.inicio}">${clock(Date.now() - feed.inicio)}</div></div>
      <button class="btn" data-side="${other}">⇄ ${breast(other, 20)} ${SIDES[other]}</button>
      <button class="btn primary" data-act="stop-teta">■ Terminar</button>
    </section>`);
  }
  return cards.join("");
}

function tile(k, sub, act, extra = "") {
  const t = TYPES[k];
  return `<button class="tile ${extra}" style="--c:${t.color}" data-act="${act}">
    <span class="tile-ico">${t.icon}</span><span class="tile-name">${t.label}</span>
    <span class="tile-sub">${sub}</span></button>`;
}

// Alimentación: teta izquierda, teta derecha y mamadera juntas. Lo importante es cuánto pasó
// desde que terminó la última toma (de cualquiera de las tres; la mamadera cuenta desde su hora).
const feedEnd = (e) => e.fin || e.inicio;
function feedingCard() {
  const isFeed = (e) => (e.tipo === "teta" && e.fin) || e.tipo === "mamadera";
  const last = state.events.filter(isFeed).reduce((best, e) => (!best || feedEnd(e) > feedEnd(best) ? e : best), null);
  const feed = running("teta");
  const lastBreast = lastOf("teta");
  const what = last ? (last.tipo === "mamadera" ? `mamadera${last.ml ? ` ${last.ml} ml` : ""}` : `teta ${SIDES[last.lado]?.toLowerCase() || ""}`) : "";
  const status = feed
    ? `<b class="live">En curso · teta ${SIDES[feed.lado].toLowerCase()}</b>`
    : last
      ? `Terminó de tomar <b><span data-ago="${feedEnd(last)}">${ago(feedEnd(last))}</span></b> · ${esc(what)}, a las ${hhmm(feedEnd(last))}`
      : "Todavía no hay tomas";
  const side = (k) => {
    const on = feed?.lado === k;
    const dot = !feed && lastBreast?.lado === k;
    return `<button class="feed-btn ${on ? "active" : ""}" style="--c:${colorOf({ tipo: "teta", lado: k })}" data-act="side:${k}" aria-label="Teta ${SIDES[k].toLowerCase()}">
      ${dot ? `<i class="dot" title="Última teta"></i>` : ""}
      <span class="feed-ico">${breast(k, 44)}</span><span>${SIDES[k]}</span></button>`;
  };
  return `<section class="card feeding">
    <div class="row"><h2 class="grow">Alimentación</h2></div>
    <p class="small feed-status">${status}</p>
    <div class="feed-row">
      ${side("izq")}
      ${side("der")}
      <button class="feed-btn" style="--c:${TYPES.mamadera.color}" data-act="form:mamadera"><span class="feed-ico emoji">🍼</span><span>Mamadera</span></button>
    </div>
    ${lastBreast && !feed ? `<p class="tiny muted">El punto marca la última teta: ${SIDES[lastBreast.lado].toLowerCase()}.</p>` : ""}
  </section>`;
}

function quickGrid() {
  const sleep = running("sueno");
  const lastSleep = lastOf("sueno", (e) => e.fin);
  const sub = (k) => {
    const e = lastOf(k);
    return e ? ago(e.inicio) : "aún no";
  };
  return `${feedingCard()}
  <section class="grid">
    ${tile("sueno", sleep ? "durmiendo" : lastSleep ? `despierto ${ago(lastSleep.fin)}` : "aún no", sleep ? "wake" : "sleep", sleep ? "active" : "")}
    ${tile("pis", sub("pis"), "log:pis")}
    ${tile("caca", sub("caca"), "log:caca")}
    ${tile("vomito", sub("vomito"), "log:vomito")}
    ${tile("bano", sub("bano"), "log:bano")}
    ${tile("solidos", sub("solidos"), "form:solidos")}
  </section>`;
}

// Totales de un día (los sueños y tomas que cruzan la medianoche cuentan solo la parte del día).
function totals(list, dayStart, now = Date.now()) {
  const end = dayStart + DAY;
  const overlap = (e) => Math.max(0, Math.min(e.fin || now, end) - Math.max(e.inicio, dayStart));
  const inDay = list.filter((e) => e.inicio >= dayStart && e.inicio < end);
  const count = (k) => inDay.filter((e) => e.tipo === k).length;
  const sleeps = list.filter((e) => e.tipo === "sueno");
  return {
    teta: count("teta"),
    tetaMin: inDay.filter((e) => e.tipo === "teta").reduce((s, e) => s + overlap(e), 0),
    mamadera: count("mamadera"),
    ml: inDay.filter((e) => e.tipo === "mamadera").reduce((s, e) => s + (Number(e.ml) || 0), 0),
    solidos: count("solidos"),
    sueno: sleeps.reduce((s, e) => s + overlap(e), 0),
    suenoDia: sleeps.filter((e) => !isNight(e)).reduce((s, e) => s + overlap(e), 0),
    siestas: inDay.filter((e) => e.tipo === "sueno" && !isNight(e)).length,
    pis: count("pis"),
    caca: count("caca"),
    vomito: count("vomito"),
    bano: count("bano"),
  };
}

function todayCard() {
  const t = totals(state.events, startOfDay(Date.now()));
  const item = (k, value, extra = "") => `<div class="stat"><span>${TYPES[k].icon}</span><b>${value}</b><small>${extra}</small></div>`;
  return `<section class="card">
    <h2>Hoy</h2>
    <div class="stats">
      <div class="stat"><span>${breast("izq", 22)}${breast("der", 22)}</span><b>${t.teta + t.mamadera}</b><small>tomas${t.tetaMin ? ` · ${dur(t.tetaMin)} teta` : ""}${t.ml ? ` · ${t.ml} ml` : ""}</small></div>
      ${t.solidos ? item("solidos", t.solidos, "comidas") : ""}
      ${item("sueno", dur(t.sueno) || "0 min", `${t.siestas} siesta${t.siestas === 1 ? "" : "s"}`)}
      ${item("pis", t.pis, "pis")}
      ${item("caca", t.caca, "cacas")}
      ${t.vomito ? item("vomito", t.vomito, "vómitos") : ""}
      ${t.bano ? item("bano", t.bano, "baño") : ""}
    </div>
  </section>`;
}

// ---------- pantallas ----------
function viewInicio() {
  const since = startOfDay(Date.now()) - DAY;
  const recent = state.events.filter((e) => e.inicio >= since || (hasDuration(e.tipo) && !e.fin));
  $view.innerHTML = `
    ${predictionCard()}
    ${runningCards()}
    ${quickGrid()}
    ${todayCard()}
    <section class="card flat">
      <h2>Últimos registros</h2>
      ${dayList(recent)}
      <a class="btn ghost wide" href="#/historial">Ver todo el historial</a>
    </section>`;
  bindRows($view, state.events);
  $view.querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", () => act(b.dataset.act)));
  $view.querySelectorAll("[data-side]").forEach((b) => b.addEventListener("click", () => startFeed(b.dataset.side)));
}

function act(a) {
  if (a.startsWith("side:")) return startFeed(a.slice(5));
  if (a.startsWith("log:")) return quickLog(a.slice(4));
  if (a.startsWith("form:")) return editEvent({ tipo: a.slice(5), inicio: Date.now() });
  if (a === "stop-teta") return stopRunning("teta");
  if (a === "sleep") return startSleep();
  if (a === "wake") return stopRunning("sueno");
  if (a === "add-sleep") return editEvent({ tipo: "sueno", inicio: Date.now() - HOUR, fin: Date.now() });
}

function viewHistorial() {
  const pool = [...state.older, ...state.events];
  const list = state.filter ? pool.filter((e) => e.tipo === state.filter) : pool;
  const from = state.olderFrom || Date.now() - LIVE_DAYS * DAY;
  $view.innerHTML = `
    <section class="card flat">
      <div class="row"><h2 class="grow">Historial</h2><button class="btn primary" id="add">+ Registro</button></div>
      <div class="chips scroll">
        <button class="chip ${state.filter ? "" : "on"}" data-f="">Todo</button>
        ${Object.entries(TYPES).map(([k, t]) => `<button class="chip ${state.filter === k ? "on" : ""}" data-f="${k}">${t.icon} ${t.label}</button>`).join("")}
      </div>
      ${dayList(list)}
      <button class="btn ghost wide" id="more">Cargar desde antes del ${esc(dayTitle(from).replace(/^(Hoy|Ayer), /, ""))}</button>
    </section>`;
  bindRows($view, pool);
  $view.querySelector("#add").addEventListener("click", () => editEvent({}));
  $view.querySelectorAll("[data-f]").forEach((b) => b.addEventListener("click", () => { state.filter = b.dataset.f; render(); }));
  $view.querySelector("#more").addEventListener("click", async (e) => {
    e.target.disabled = true;
    e.target.textContent = "Cargando…";
    const to = from;
    const start = to - 30 * DAY;
    const more = await store.eventsBetween(start, to);
    state.older = [...more, ...state.older];
    state.olderFrom = start;
    if (!more.length) toast("No hay registros en esos 30 días");
    render();
  });
}

function viewSueno() {
  const p = predict(birth(), state.events);
  const m = p.model;
  const t = m.table;
  const range = (a, unit = "") => (a[0] === a[1] ? `${a[0]}${unit}` : `${a[0]}–${a[1]}${unit}`);
  const ww = (mins) => dur(Math.round(mins) * MIN);
  const rows = m.windows
    .map((w, i) => `<tr><td>Antes de la siesta ${i + 1}</td><td>${ww(w.value)}</td><td class="muted">${w.n ? `${w.n} días` : "tabla"}</td></tr>`)
    .join("");
  // Últimos 7 días
  const days = [];
  for (let i = 6; i >= 0; i--) days.push(startOfDay(Date.now()) - i * DAY);
  const maxH = 18;
  const bars = days
    .map((d) => {
      const x = totals(state.events, d);
      const night = (x.sueno - x.suenoDia) / HOUR;
      const day = x.suenoDia / HOUR;
      return `<div class="bar-col" title="${dur(x.sueno)}">
        <div class="bar"><i class="night" style="height:${(night / maxH) * 100}%"></i><i class="day" style="height:${(day / maxH) * 100}%"></i></div>
        <b>${x.sueno ? (x.sueno / HOUR).toFixed(1) : "–"}</b><small>${dayTitle(d).split(/[ ,]/)[0]}</small><small>${x.siestas} 💤</small>
      </div>`;
    })
    .join("");
  const PLOT = 140; // alto de las barras en px (ver .bar en app.css)
  const totalBand = `<i class="band" style="bottom:${54 + (t.total[0] / maxH) * PLOT}px;height:${((t.total[1] - t.total[0]) / maxH) * PLOT}px"></i>`;
  $view.innerHTML = `
    <section class="card">
      <h2>Referencia para ${m.months} ${m.months === 1 ? "mes" : "meses"}</h2>
      <div class="stats">
        <div class="stat"><span>💤</span><b>${range(t.siestas)}</b><small>siestas</small></div>
        <div class="stat"><span>⏱️</span><b>${ww(t.ventana[0])}–${ww(t.ventana[1])}</b><small>despierto entre sueños</small></div>
        <div class="stat"><span>🌙</span><b>${range(t.nocturno, " h")}</b><small>de noche</small></div>
        <div class="stat"><span>☀️</span><b>${range(t.diurno, " h")}</b><small>de día</small></div>
        <div class="stat"><span>📊</span><b>${range(t.total, " h")}</b><small>en total</small></div>
      </div>
    </section>
    <section class="card">
      <h2>Lo que usa para predecir</h2>
      <p class="small muted">Empieza por la tabla y se va acercando a lo que hace ${esc(babyName())} en los últimos 14 días (mediana). Sin IA: son cuentas fijas.</p>
      <table class="tbl"><tbody>
        <tr><td>Siestas por día</td><td>${m.naps}</td><td class="muted">${m.days ? `${m.days} días` : "tabla"}</td></tr>
        ${rows}
        <tr><td>Antes de dormir de noche</td><td>${ww(m.bedWindow.value)}</td><td class="muted">${m.bedWindow.n ? `${m.bedWindow.n} días` : "tabla"}</td></tr>
        <tr><td>Hora habitual de dormir</td><td>${String(Math.floor(m.bedtime / 60) % 24).padStart(2, "0")}:${String(Math.round(m.bedtime % 60)).padStart(2, "0")}</td><td class="muted">${m.days ? "real" : "tabla"}</td></tr>
      </tbody></table>
    </section>
    <section class="card">
      <h2>Últimos 7 días</h2>
      <div class="bars">${totalBand}${bars}</div>
      <p class="tiny muted"><i class="key night"></i> noche · <i class="key day"></i> siestas · franja: total recomendado (${range(t.total, " h")})</p>
    </section>
    <section class="card">
      <details><summary><h2>Tabla completa por edad</h2></summary>
      <table class="tbl small"><thead><tr><th>Meses</th><th>Siestas</th><th>Despierto</th><th>Total</th></tr></thead><tbody>
        ${SLEEP_TABLE.map((r, i) => {
          const next = SLEEP_TABLE[i + 1];
          const label = next && next.meses - r.meses > 1 ? `${r.meses}–${next.meses - 1}` : next ? r.meses : `${r.meses}+`;
          return `<tr class="${r === t ? "hl" : ""}"><td>${label}</td><td>${range(r.siestas)}</td><td>${ww(r.ventana[0])}–${ww(r.ventana[1])}</td><td>${range(r.total, " h")}</td></tr>`;
        }).join("")}
      </tbody></table></details>
    </section>`;
}

function viewAjustes() {
  const c = state.config || {};
  const miembros = c.miembros || [];
  const prefs = state.prefs || {};
  const pushOn = localStorage.getItem("bebe-push") === "1" && typeof Notification !== "undefined" && Notification.permission === "granted";
  $view.innerHTML = `
    <section class="card">
      <h2>${esc(babyName())}</h2>
      <form id="babyForm" class="fields">
        <label>Nombre<input name="nombre" value="${esc(babyName())}" required></label>
        <label>Fecha de nacimiento<input type="date" name="nacimiento" value="${esc(birth())}" required></label>
        <button class="btn">Guardar</button>
      </form>
    </section>
    <section class="card">
      <h2>Mis avisos</h2>
      <p class="small muted">Cada persona elige los suyos. Llegan aunque la app esté cerrada.</p>
      <label class="switch"><input type="checkbox" id="napAlert" ${prefs.siesta ? "checked" : ""}><span>Avisarme antes de la posible próxima siesta</span></label>
      <label>Cuánto antes
        <select id="napMin">${[5, 10, 15, 20, 30].map((n) => `<option value="${n}" ${(prefs.minutos ?? 15) === n ? "selected" : ""}>${n} min</option>`).join("")}</select>
      </label>
      <label class="switch"><input type="checkbox" id="ongoing" ${prefs.enCurso !== false ? "checked" : ""}><span>Mostrar en la barra de notificaciones lo que está en curso (teta, sueño)</span></label>
      <button class="btn ${pushOn ? "" : "primary"} wide" id="pushBtn">${pushOn ? "✓ Avisos activados en este dispositivo" : "Activar avisos en este dispositivo"}</button>
    </section>
    <section class="card">
      <h2>Quiénes cargan datos</h2>
      <p class="small muted">Entran con su cuenta de Google. Todos ven y cargan lo mismo.</p>
      <ul class="members">
        ${miembros.map((m, i) => `<li><span class="avatar sm">${esc((m.nombre || m.email).charAt(0).toUpperCase())}</span><div class="grow"><b>${esc(m.nombre || "")}</b><div class="small muted">${esc(m.email)}</div></div><button class="btn ghost" data-rm="${i}" aria-label="Quitar">✕</button></li>`).join("")}
      </ul>
      <form id="memberForm" class="row wrap">
        <input name="nombre" placeholder="Nombre (ej. Niñera)" required>
        <input name="email" type="email" placeholder="cuenta@gmail.com" required>
        <button class="btn">Agregar</button>
      </form>
    </section>
    <section class="card">
      <h2>Importar desde Erby</h2>
      <p class="small muted">Elegí el Excel que exporta Erby. Antes de guardar te muestra un resumen. Importar dos veces el mismo archivo no duplica registros.</p>
      <input type="file" id="importFile" accept=".xlsx,.xls,.csv">
      <div id="importResult"></div>
    </section>
    <section class="card">
      <h2>Exportar a Excel</h2>
      <p class="small muted">Baja todos los registros, desde el primero, en una planilla.</p>
      <button class="btn wide" id="exportBtn">⬇️ Descargar Excel</button>
    </section>
    <section class="card">
      <h2>Cuenta</h2>
      <p class="small">Entraste como <b>${esc(state.user.email)}</b>${demoMode ? " (modo demo)" : ""}.</p>
      <p class="small muted">Para instalarla: en Chrome (Android o PC) abrí el menú ⋮ y tocá <b>Instalar app</b> o <b>Agregar a la pantalla principal</b>.</p>
      <button class="btn wide" id="logout">Cerrar sesión</button>
    </section>`;

  $view.querySelector("#babyForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await store.saveDoc(C.config, { nombre: f.get("nombre").trim(), nacimiento: f.get("nacimiento") });
      toast("Guardado");
    } catch {
      toast("No tenés permiso para cambiar esto");
    }
  });

  const savePrefs = async () => {
    const value = { siesta: $view.querySelector("#napAlert").checked, minutos: Number($view.querySelector("#napMin").value), enCurso: $view.querySelector("#ongoing").checked };
    await store.saveDoc(`${C.prefs}/${state.user.email}`, value);
    state.prefs = { ...state.prefs, ...value };
    ongoingNotice();
    toast(value.siesta ? `Te aviso ${value.minutos} min antes` : "Aviso de siesta desactivado");
    if (value.siesta && !pushOn) toast("Tocá “Activar avisos en este dispositivo”");
  };
  $view.querySelector("#napAlert").addEventListener("change", savePrefs);
  $view.querySelector("#napMin").addEventListener("change", savePrefs);
  $view.querySelector("#ongoing").addEventListener("change", savePrefs);
  $view.querySelector("#pushBtn").addEventListener("click", async (e) => {
    e.target.disabled = true;
    try {
      await store.enablePush(pushConfig.vapidKey);
      localStorage.setItem("bebe-push", "1");
      toast("Listo, este dispositivo va a recibir avisos");
    } catch (err) {
      console.error(err);
      toast(err.message === "denied" ? "Hay que permitir las notificaciones en el navegador" : err.message === "unsupported" ? "Este navegador no admite avisos. Probá con Chrome." : "No se pudieron activar los avisos");
    }
    render();
  });

  const saveMembers = async (list) => {
    try {
      await store.saveDoc(C.config, { miembros: list, emails: list.map((m) => m.email) });
      toast("Guardado");
    } catch {
      toast("No tenés permiso para cambiar esto");
    }
  };
  $view.querySelector("#memberForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const email = f.get("email").trim().toLowerCase();
    if (miembros.some((m) => m.email === email)) return toast("Ya está en la lista");
    saveMembers([...miembros, { nombre: f.get("nombre").trim(), email }]);
  });
  $view.querySelectorAll("[data-rm]").forEach((b) =>
    b.addEventListener("click", () => {
      const m = miembros[b.dataset.rm];
      if (m.email === state.user.email) return toast("No podés quitarte a vos");
      if (confirm(`¿Quitar a ${m.nombre || m.email}?`)) saveMembers(miembros.filter((_, i) => i !== Number(b.dataset.rm)));
    })
  );

  $view.querySelector("#importFile").addEventListener("change", (e) => importFile(e.target.files[0]));
  $view.querySelector("#exportBtn").addEventListener("click", async (e) => {
    e.target.disabled = true;
    e.target.textContent = "Preparando…";
    try {
      const all = await store.eventsBetween(0, Date.now() + DAY);
      await downloadExcel(all, babyName(), memberName);
      toast(`Listo: ${all.length} registros`);
    } catch (err) {
      console.error(err);
      toast("No se pudo exportar");
    }
    e.target.disabled = false;
    e.target.textContent = "⬇️ Descargar Excel";
  });
  $view.querySelector("#logout").addEventListener("click", () => store.signOut());
}

async function importFile(file) {
  const out = $view.querySelector("#importResult");
  if (!file) return;
  out.innerHTML = `<p class="small">Leyendo…</p>`;
  try {
    const rows = await readSpreadsheet(file);
    const { events, skipped, unknown } = parseErby(rows);
    if (!events.length) {
      out.innerHTML = `<p class="small late">No encontré registros que pueda entender en este archivo. Mandame el Excel y adapto el importador.</p>`;
      return;
    }
    const by = {};
    events.forEach((e) => (by[e.tipo] = (by[e.tipo] || 0) + 1));
    const first = Math.min(...events.map((e) => e.inicio));
    const last = Math.max(...events.map((e) => e.inicio));
    out.innerHTML = `<div class="import-sum">
      <p><b>${events.length}</b> registros del ${dayTitle(first)} al ${dayTitle(last)}:</p>
      <p class="small">${Object.entries(by).map(([k, n]) => `${TYPES[k].icon} ${TYPES[k].label}: ${n}`).join(" · ")}</p>
      ${skipped ? `<p class="small muted">${skipped} filas sin datos útiles se saltean${unknown.length ? ` (tipos no reconocidos: ${esc(unknown.slice(0, 6).join(", "))})` : ""}.</p>` : ""}
      <button class="btn primary wide" id="doImport">Importar ${events.length} registros</button></div>`;
    out.querySelector("#doImport").addEventListener("click", async (e) => {
      e.target.disabled = true;
      state.importing = true;
      try {
        await store.importEvents(events, (n) => (e.target.textContent = `Guardando… ${n}/${events.length}`));
        toast("¡Historial importado!");
        out.innerHTML = `<p class="small">✓ Importados ${events.length} registros.</p>`;
      } catch (err) {
        console.error(err);
        toast("Falló la importación");
        e.target.disabled = false;
      }
      state.importing = false;
    });
  } catch (err) {
    console.error(err);
    out.innerHTML = `<p class="small late">No pude leer el archivo (${esc(err.message)}).</p>`;
  }
}

function viewSetup() {
  $view.innerHTML = `<section class="card">
    <h2>¡Bienvenida!</h2>
    <p>Primero, los datos del bebé y quiénes van a cargar datos.</p>
    <form id="setup" class="fields">
      <label>Nombre del bebé<input name="nombre" value="${esc(defaults.nombre)}" required></label>
      <label>Fecha de nacimiento<input type="date" name="nacimiento" value="${esc(defaults.nacimiento)}" required></label>
      <label>Tu nombre<input name="yo" value="${esc(state.user.name)}" required></label>
      <button class="btn primary">Empezar</button>
    </form>
    <p class="small muted">Después, en Ajustes, agregás a tu pareja y a la niñera.</p>
  </section>`;
  $view.querySelector("#setup").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const miembros = [{ nombre: f.get("yo").trim(), email: state.user.email }];
    const cfg = { nombre: f.get("nombre").trim(), nacimiento: f.get("nacimiento"), miembros, emails: miembros.map((m) => m.email) };
    try {
      await store.saveDoc(C.config, cfg);
      state.config = cfg;
      location.hash = "#/inicio";
      render();
    } catch (err) {
      console.error(err);
      toast("No tenés permiso para configurar la app. Pedile a Priscila que te agregue.");
    }
  });
}

function viewLogin(error) {
  $tabbar.hidden = true;
  $baby.innerHTML = "";
  $view.innerHTML = `<section class="login">
    <img src="icons/icon-192.png" alt="" width="96" height="96">
    <h2>Diario del bebé</h2>
    <p class="muted">Sueño, tomas, pañales y más, compartido entre quienes lo cuidan.</p>
    ${error ? `<p class="late small">${esc(error)}</p>` : ""}
    <button class="btn primary wide" id="login">Entrar con Google</button>
    ${demoMode ? `<p class="small muted">Modo demo: los datos quedan solo en este navegador.</p>` : ""}
  </section>`;
  $view.querySelector("#login").addEventListener("click", () =>
    store.signIn().catch((err) => {
      console.error(err);
      toast("No se pudo entrar");
    })
  );
}

// ---------- alérgenos ----------
const liberado = () => state.allergenState?.liberado || {};
const fechaHora = (ms) => `${dayTitle(ms)} · ${hhmm(ms)}`;

function progressDots(veces) {
  return `<span class="dots" aria-label="${Math.min(veces, VECES)} de ${VECES}">${Array.from({ length: VECES }, (_, i) => `<i class="${i < veces ? "on" : ""}"></i>`).join("")}</span>`;
}

function viewAlergenos() {
  const st = allStatus(state.allergenEvents, liberado());
  const count = (k) => ALLERGENS.filter((a) => st[a.id].estado === k).length;
  const card = (a) => {
    const s = st[a.id];
    const e = ESTADOS[s.estado];
    const sub = s.estado === "reaccion" ? "en pausa" : s.ultima ? `última: ${ago(s.ultima)}` : "aún no";
    return `<button class="tile al-tile ${s.estado}" style="--c:${e.color}" data-al="${a.id}">
      <span class="tile-ico">${a.icon}</span><span class="tile-name">${esc(a.label)}</span>
      <span class="al-state">${e.label}</span>
      ${s.estado === "reaccion" ? `<span class="al-count">⚠️ ${Math.min(s.veces, VECES)} de ${VECES}</span>` : `${progressDots(s.veces)}<span class="al-count">${Math.min(s.veces, VECES)} de ${VECES}</span>`}
      <span class="tile-sub">${sub}</span></button>`;
  };
  $view.innerHTML = `
    <section class="card">
      <div class="row"><h2 class="grow">Alérgenos</h2><button class="btn primary" id="alAdd">+ Lo comió</button></div>
      <p class="small muted">Cada alérgeno se ofrece solo hasta que lo comió ${VECES} veces sin reacción. Tocá uno para cargarlo o ver su historial.</p>
      <div class="stats al-stats">
        ${Object.entries(ESTADOS).map(([k, e]) => `<div class="stat" style="--c:${e.color}"><span class="al-key"></span><b>${count(k)}</b><small>${e.label.toLowerCase()}</small></div>`).join("")}
      </div>
    </section>
    <section class="grid al-grid">${ALLERGENS.map(card).join("")}</section>`;
  $view.querySelector("#alAdd").addEventListener("click", () => allergenForm({ inicio: Date.now() }));
  $view.querySelectorAll("[data-al]").forEach((b) => b.addEventListener("click", () => allergenDetail(b.dataset.al)));
}

function allergenDetail(id) {
  const a = allergen(id);
  const s = statusOf(id, state.allergenEvents, liberado());
  const e = ESTADOS[s.estado];
  const row = (x) => {
    const others = x.alergenos.filter((o) => o !== id).map((o) => allergen(o).label);
    const what = [CANTIDADES[x.cantidad], x.forma, others.length ? `con ${others.join(", ")}` : ""].filter(Boolean).join(" · ");
    return `<li class="ev" data-alev="${esc(x.id)}" style="--c:${x.reaccion ? ESTADOS.reaccion.color : ESTADOS.incorporado.color}">
      <span class="ev-ico">${x.reaccion ? "⚠️" : "✓"}</span>
      <div class="ev-main"><div class="ev-title">${esc(fechaHora(x.inicio))}</div>
        <div class="ev-time">${esc(what || "Sin detalle")}</div>
        ${x.reaccion ? `<div class="ev-time late">Reacción${x.reaccion.inicio ? ` a las ${hhmm(x.reaccion.inicio)}` : ""}: ${esc(describeReaction(x.reaccion))}</div>` : ""}
      </div>
      <span class="avatar sm" title="${esc(memberName(x.por))}">${esc(initial(x.por))}</span>
    </li>`;
  };
  const pausa = s.enPausa
    ? `<div class="al-alert">
        <p><b>En pausa.</b> Tuvo una reacción ${esc(dayTitle(s.ultimaReaccion.inicio).toLowerCase())}${s.ultimaReaccion.reaccion?.gravedad ? ` (${esc(GRAVEDAD[s.ultimaReaccion.reaccion.gravedad].toLowerCase())})` : ""}. Queda así hasta que alguien lo saque de pausa, por ejemplo después de hablar con la pediatra.</p>
        <button type="button" class="btn wide" id="alFree">Sacar de pausa</button>
      </div>`
    : "";
  openModal(
    `<div class="sheet">
      <div class="row"><span class="al-big">${a.icon}</span><div class="grow"><h3 class="al-title">${esc(a.label)}</h3>
        <span class="pill" style="--c:${e.color}">${e.label}</span> <span class="small muted">${Math.min(s.veces, VECES)} de ${VECES} veces sin reacción${s.veces > VECES ? ` (lleva ${s.veces})` : ""}</span></div></div>
      ${pausa}
      <button type="button" class="btn primary wide" id="alEat">+ Lo comió</button>
      <h3 class="day">Historial</h3>
      ${s.registros.length ? `<ul class="evs">${[...s.registros].reverse().map(row).join("")}</ul>` : `<p class="empty">Todavía no lo probó.</p>`}
      <div class="row"><span class="grow"></span><button type="button" class="btn ghost" data-close>Cerrar</button></div>
    </div>`,
    (root) => {
      root.querySelector("#alEat").addEventListener("click", () => allergenForm({ inicio: Date.now(), alergenos: [id] }, id));
      root.querySelectorAll("[data-alev]").forEach((el) =>
        el.addEventListener("click", () => {
          const x = s.registros.find((r) => r.id === el.dataset.alev);
          if (x) allergenForm(x, id);
        })
      );
      root.querySelector("#alFree")?.addEventListener("click", async () => {
        if (!confirm(`¿Sacar ${a.label.toLowerCase()} de pausa? Sigue contando desde ${Math.min(s.veces, VECES)} de ${VECES}.`)) return;
        try {
          await store.saveDoc(`${C.state}/alergenos`, { liberado: { ...liberado(), [id]: { at: Date.now(), por: state.user.email } } });
          toast(`${a.label}: fuera de pausa`);
          allergenDetail(id);
        } catch (err) {
          console.error(err);
          toast("No se pudo guardar. Probá de nuevo.");
        }
      });
    }
  );
}

// Cargar o corregir una vez que comió un alérgeno (se guarda como registro de Sólidos).
// `back`: alérgeno cuyo detalle se vuelve a mostrar al terminar.
function allergenForm(ev, back = null) {
  const isNew = !ev.id;
  let selected = [...(ev.alergenos || [])];
  const others = state.allergenEvents.filter((x) => x.id !== ev.id);
  const st = allStatus(others, liberado());
  const r = ev.reaccion || null;
  const start = ev.inicio || Date.now();
  const chips = () =>
    ALLERGENS.map((a) => {
      const s = st[a.id];
      return `<button type="button" class="chip ${selected.includes(a.id) ? "on" : ""}" data-pick="${a.id}">${a.icon} ${esc(a.label)}${s.estado === "incorporado" ? " ✓" : s.estado === "reaccion" ? " ⚠️" : ""}</button>`;
    }).join("");
  const check = () => (selected.length ? puedeCombinar(selected, others, liberado()) : null);
  const warnPaused = () => selected.filter((id) => st[id].estado === "reaccion").map((id) => allergen(id).label);
  const radios = (name, opts, value) => `<div class="seg">${Object.entries(opts).map(([k, v]) => `<label><input type="radio" name="${name}" value="${k}" ${value === k ? "checked" : ""}><span>${v}</span></label>`).join("")}</div>`;
  openModal(
    `<form method="dialog" class="sheet" id="alForm">
      <h3>${isNew ? "🥣 Comió un alérgeno" : "🥣 Alérgeno"}</h3>
      <div class="fields">
        <div><div class="lbl">¿Cuál?</div><div class="chips" id="alPick">${chips()}</div>
          <p class="small late" id="alErr" hidden></p><p class="small muted" id="alPaused" hidden></p></div>
        <label>Fecha y hora<input type="datetime-local" name="inicio" value="${toLocalInput(start)}" required></label>
        <div><div class="lbl">Cantidad</div>${radios("cantidad", CANTIDADES, ev.cantidad || "probadita")}</div>
        <label>Forma <small>(opcional)</small><input name="forma" value="${esc(ev.forma || "")}" placeholder="Huevo duro, en torta…"></label>
        <label class="switch"><input type="checkbox" name="hubo" id="alHubo" ${r ? "checked" : ""}><span>Tuvo una reacción</span></label>
        <div class="fields al-reaction" id="alReaction" ${r ? "" : "hidden"}>
          <div><div class="lbl">Síntomas</div><div class="checks">${Object.entries(SINTOMAS).map(([k, v]) => `<label><input type="checkbox" name="sintomas" value="${k}" ${r?.sintomas?.includes(k) ? "checked" : ""}><span>${v}</span></label>`).join("")}</div></div>
          <div><div class="lbl">Gravedad</div>${radios("gravedad", GRAVEDAD, r?.gravedad || "leve")}</div>
          <label>¿A qué hora empezó?<input type="datetime-local" name="rinicio" value="${toLocalInput(r?.inicio || start)}"></label>
          <label>Nota <small>(opcional)</small><input name="rnota" value="${esc(r?.nota || "")}" placeholder="Qué pasó, qué hicieron…"></label>
        </div>
      </div>
      ${!isNew && ev.por ? `<p class="muted small">Cargado por ${esc(memberName(ev.por))}</p>` : ""}
      <div class="row">
        ${isNew ? "" : `<button type="button" class="btn danger" id="alDelete">Borrar</button>`}
        <span class="grow"></span>
        <button type="button" class="btn ghost" id="alCancel">Cancelar</button>
        <button class="btn primary" value="ok" id="alSave">Guardar</button>
      </div>
    </form>`,
    (root) => {
      const done = () => (back ? allergenDetail(back) : $modal.close());
      const refresh = () => {
        root.querySelector("#alPick").innerHTML = chips();
        bindChips();
        const err = check();
        const $err = root.querySelector("#alErr");
        $err.hidden = !err;
        $err.textContent = err || "";
        const paused = warnPaused();
        const $p = root.querySelector("#alPaused");
        $p.hidden = !paused.length;
        $p.textContent = paused.length ? `${paused.join(", ")} está en pausa por una reacción. Se guarda igual, pero no suma hasta que lo saquen de pausa.` : "";
      };
      const bindChips = () =>
        root.querySelectorAll("[data-pick]").forEach((b) =>
          b.addEventListener("click", () => {
            const id = b.dataset.pick;
            selected = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
            refresh();
          })
        );
      refresh();
      root.querySelector("#alHubo").addEventListener("change", (e) => (root.querySelector("#alReaction").hidden = !e.target.checked));
      root.querySelector("#alCancel").addEventListener("click", done);
      root.querySelector("#alDelete")?.addEventListener("click", async () => {
        if (!confirm("¿Borrar este registro?")) return;
        await store.deleteEvent(ev.id);
        state.allergenEvents = state.allergenEvents.filter((x) => x.id !== ev.id);
        toast("Borrado");
        done();
      });
      root.querySelector("#alForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!selected.length) return toast("Elegí un alérgeno");
        const err = check();
        if (err) return toast(err);
        const f = new FormData(e.target);
        const out = {
          tipo: "solidos",
          inicio: fromLocalInput(f.get("inicio")),
          alergenos: ALLERGEN_IDS.filter((id) => selected.includes(id)),
          cantidad: f.get("cantidad"),
          forma: (f.get("forma") || "").trim(),
          reaccion: null,
        };
        if (!out.inicio) return toast("Falta la hora");
        if (f.get("hubo")) {
          const rinicio = fromLocalInput(f.get("rinicio")) || out.inicio;
          if (rinicio < out.inicio) return toast("La reacción empieza antes de que lo comiera");
          out.reaccion = { sintomas: f.getAll("sintomas"), gravedad: f.get("gravedad"), inicio: rinicio, nota: (f.get("rnota") || "").trim() };
        }
        if (ev.id) out.id = ev.id;
        const id = await save(out, out.reaccion ? "Guardado · queda en pausa" : "Guardado");
        if (!id) return;
        // Que se vea ya en el detalle, sin esperar a que llegue la actualización.
        const saved = { ...ev, ...out, id, por: ev.por || state.user.email };
        state.allergenEvents = [...state.allergenEvents.filter((x) => x.id !== id), saved].sort((a, b) => a.inicio - b.inicio);
        done();
      });
    }
  );
}

// ---------- encabezado, navegación y avisos ----------
function renderHeader() {
  const a = age(birth());
  $baby.innerHTML = `<span class="avatar">${esc(babyName().charAt(0).toUpperCase())}</span>
    <div><div class="baby-name">${esc(babyName())}</div><div class="baby-age">${ageText(a)}</div></div>`;
}

const routes = { inicio: viewInicio, historial: viewHistorial, alergenos: viewAlergenos, sueno: viewSueno, ajustes: viewAjustes };

function render() {
  if (!state.user) return;
  if (state.config === null) return viewSetup();
  $tabbar.hidden = false;
  renderHeader();
  const tab = (location.hash.match(/^#\/(\w+)/) || [])[1] || "inicio";
  $tabbar.querySelectorAll("a").forEach((a) => a.classList.toggle("on", a.dataset.tab === tab));
  // No redibujar Ajustes mientras se escribe en un campo.
  if (tab === "ajustes" && (state.importing || ($view.contains(document.activeElement) && document.activeElement.matches("input,select")))) return;
  (routes[tab] || viewInicio)();
}

// Guarda la próxima siesta prevista para que el aviso automático la encuentre sin leer todo.
async function syncPrediction() {
  if (state.savedPrediction === undefined) return; // todavía no se leyó
  const sum = summary(predict(birth(), state.events));
  const prev = state.savedPrediction || {};
  if (prev.start === sum.start && prev.asleep === sum.asleep && prev.kind === sum.kind) return;
  state.savedPrediction = sum;
  await store.saveDoc(`${C.state}/prediccion`, { ...sum, nombre: babyName() }).catch((err) => console.warn("predicción", err));
}

// Con la app abierta, el aviso sale desde acá (el automático lo reemplaza si llega también).
async function localAlert() {
  const prefs = state.prefs;
  if (!prefs?.siesta || typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const sum = summary(predict(birth(), state.events));
  const sent = Number(localStorage.getItem("bebe-alert-sent")) || null;
  if (!alertDue(sum, prefs.minutos ?? 15, Date.now(), sent)) return;
  localStorage.setItem("bebe-alert-sent", String(sum.start));
  const mins = Math.max(0, Math.round((sum.start - Date.now()) / MIN));
  const reg = await navigator.serviceWorker?.ready;
  const text = mins > 0 ? `Faltan ${mins} min para la posible ${sum.kind === "noche" ? "hora de dormir" : `${sum.number}.ª siesta`} (${hhmm(sum.start)})` : `Ya sería hora de la ${sum.kind === "noche" ? "noche" : `${sum.number}.ª siesta`} (${hhmm(sum.start)})`;
  reg?.showNotification(`${babyName()} 😴`, { body: text, icon: "icons/icon-192.png", badge: "icons/icon-192.png", tag: `siesta-${sum.start}` });
}

// Lo que está en curso (teta, sueño) queda fijo en la barra de notificaciones de este dispositivo.
// Se actualiza cada minuto mientras la app está abierta o recién minimizada; dice desde qué hora,
// así sigue siendo útil aunque el teléfono pause la app.
const ONGOING_TAG = "en-curso";
let ongoingKey = null;
async function ongoingNotice() {
  if (typeof Notification === "undefined" || Notification.permission !== "granted" || !navigator.serviceWorker) return;
  const reg = await navigator.serviceWorker.ready;
  const items = state.prefs?.enCurso === false ? [] : [running("teta"), running("sueno")].filter(Boolean);
  if (!items.length) {
    if (ongoingKey !== "") (await reg.getNotifications({ tag: ONGOING_TAG })).forEach((n) => n.close());
    ongoingKey = "";
    return;
  }
  const now = Date.now();
  const line = (e) => {
    const what = e.tipo === "teta" ? `🤱 Teta ${SIDES[e.lado]?.toLowerCase() || ""}` : `😴 ${isNight(e) ? "Durmiendo (noche)" : "En siesta"}`;
    return `${what}, ${dur(Math.max(now - e.inicio, MIN))} (desde las ${hhmm(e.inicio)})`;
  };
  const body = items.map(line).join("\n");
  if (body === ongoingKey) return;
  ongoingKey = body;
  reg.showNotification(`${babyName()} · en curso`, {
    body,
    tag: ONGOING_TAG,
    icon: "icons/icon-192.png",
    badge: "icons/icon-192.png",
    silent: true,
    renotify: false,
    requireInteraction: true,
    timestamp: items[0].inicio,
    data: { url: "./#/inicio" },
  });
}

function tick() {
  const now = Date.now();
  document.querySelectorAll("[data-clock]").forEach((el) => (el.textContent = clock(now - Number(el.dataset.clock))));
  document.querySelectorAll("[data-since]").forEach((el) => (el.textContent = dur(now - Number(el.dataset.since))));
  document.querySelectorAll("[data-ago]").forEach((el) => (el.textContent = ago(Number(el.dataset.ago), now)));
}
setInterval(tick, 1000);
setInterval(() => {
  if (!$modal.open && state.user && (location.hash || "#/inicio").startsWith("#/inicio")) render();
  localAlert();
  ongoingNotice();
}, 60_000);

window.addEventListener("hashchange", render);
$modal.addEventListener("close", render); // lo que cambió con el diálogo abierto se ve al cerrarlo
document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && render());

function startSession() {
  state.unsub.forEach((u) => u());
  state.unsub = [
    store.subscribeEvents(LIVE_DAYS, (list) => {
      state.events = list.sort((a, b) => a.inicio - b.inicio);
      if (!$modal.open) render();
      syncPrediction();
      localAlert();
      ongoingNotice();
    }),
    store.subscribeDoc(C.config, (cfg) => {
      if (cfg) state.config = cfg;
      render();
    }),
    store.subscribeDoc(`${C.prefs}/${state.user.email}`, (p) => {
      state.prefs = p;
      ongoingNotice();
    }),
    store.subscribeAllergenEvents(ALLERGEN_IDS, (list) => {
      state.allergenEvents = list.sort((a, b) => a.inicio - b.inicio);
      if (!$modal.open) render();
    }),
    store.subscribeDoc(`${C.state}/alergenos`, (d) => {
      state.allergenState = d;
      if (!$modal.open) render();
    }),
    store.subscribeDoc(`${C.state}/prediccion`, (p) => {
      state.savedPrediction = p || null;
      syncPrediction();
    }),
  ];
}

store.onUser((user, config, error) => {
  state.user = user;
  if (!user) {
    state.unsub.forEach((u) => u());
    state.unsub = [];
    return viewLogin(error);
  }
  state.config = config;
  startSession();
  render();
});

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
