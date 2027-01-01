"use strict";
const API_URL = "https://script.google.com/macros/s/AKfycbzc0L_oQG9eoeaoIaTpAajyP1B7auDxwHp5qUlipwTL7HP-tvnjdZ4h_IfcD-knQK-eDQ/exec";
const CLIENT_ID = "101841005683-7kuvabg8udpdgqncqqd2chjm01tt39b6.apps.googleusercontent.com";
const SCOPES = "openid email profile https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist.readonly";

const $ = (id) => document.getElementById(id);
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem("m43-" + k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem("m43-" + k, JSON.stringify(v)),
};
const session = () => localStorage.getItem("m43-session");
const say = (t) => { $("msg").textContent = t; };

const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
const addDays = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const monday = (d) => addDays(d, -((new Date(d).getUTCDay() + 6) % 7));
const fmt = (d, o) => new Date(d).toLocaleDateString("es-ES", { timeZone: "UTC", ...o });
// Último día que ocupa el evento (en Google el fin de "todo el día" es el día siguiente).
const lastDay = (e) => e.allDay ? addDays(e.end, -1) : (e.end.slice(11, 16) === "00:00" && e.end.slice(0, 10) > e.start.slice(0, 10) ? addDays(e.end.slice(0, 10), -1) : e.end.slice(0, 10));

let data = store.get("events", null);
let compra = store.get("compra", null);
let selected = today();

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

async function api(action, body = {}) {
  const r = await fetch(API_URL, { method: "POST", body: JSON.stringify({ action, session: session(), ...body }) });
  const out = await r.json();
  if (!out.ok) {
    if (out.auth) forget();
    throw new Error(out.error);
  }
  return out.data;
}

// La cola de cambios no se borra si caduca la sesión: se envía al volver a entrar.
function forget() {
  ["session", "events", "compra"].forEach((k) => localStorage.removeItem("m43-" + k));
  data = compra = null;
}

// ---------- Cambios sin conexión ----------
const queue = () => store.get("queue", []);
const newId = () => crypto.randomUUID().replace(/-/g, "");

// El menú no tiene id: se identifica por semana y día, o por fecha.
const KEYS = { Menu: (x) => `${x.semana}|${x.dia}`, MenuCambios: (x) => x.fecha, Ajustes: (x) => x.clave };
const keyOf = (tabla, x) => (KEYS[tabla] ? KEYS[tabla](x) : x.id);

// Aplica un cambio pendiente sobre la copia del móvil.
function apply({ action, body }) {
  if (data && action === "saveEvent") {
    const cal = data.calendars.find((c) => c.familia)?.id;
    data.events = [...data.events.filter((e) => e.id !== body.event.id), { ...body.event, cal }];
  }
  if (data && action === "deleteEvent") data.events = data.events.filter((e) => e.id !== body.id);
  if (compra && action === "sync") {
    for (const { tabla, row, borrar } of body.ops) {
      const id = borrar || keyOf(tabla, row);
      const rows = compra[tabla] ?? [];
      const old = rows.find((x) => keyOf(tabla, x) === id);
      compra[tabla] = rows.filter((x) => keyOf(tabla, x) !== id);
      if (row && !row.borrado) compra[tabla].push({ ...old, ...row });
    }
  }
}

function saveCopy() {
  if (data) store.set("events", data);
  if (compra) store.set("compra", compra);
}

function enqueue(action, body) {
  const item = { key: newId(), action, body };
  store.set("queue", [...queue(), item]);
  apply(item);
  saveCopy();
  render();
  flush().then(status);
}

// Envía la cola en orden. Sin red se detiene y lo reintenta más tarde.
let sending = null;
function flush() {
  sending ??= (async () => {
    while (session() && queue().length) {
      const item = queue()[0];
      try {
        await api(item.action, item.body);
      } catch (e) {
        if (!session() || e.name === "TypeError" || e.name === "SyntaxError") break;
        item.tries = (item.tries || 0) + 1;
        item.error = e.message;
        if (item.tries < 3) { store.set("queue", [item, ...queue().slice(1)]); break; }
        // Tras 5 rechazos se aparta para no bloquear a los demás.
        store.set("errors", [...store.get("errors", []), item]);
        alert(`No se ha podido guardar un cambio: ${item.error}`);
      }
      store.set("queue", queue().filter((x) => x.key !== item.key));
    }
  })().finally(() => { sending = null; });
  return sending;
}

function status() {
  if (!session()) return;
  const n = queue().length;
  const failed = [...(data?.failed || [])];
  const pending = n ? `${n} ${n === 1 ? "cambio pendiente" : "cambios pendientes"}` : "";
  say(!navigator.onLine ? ["Sin conexión", pending].filter(Boolean).join(" · ")
    : pending || (failed.length ? "Sin leer: " + failed.join(", ") : "Al día"));
}

// Cuentas y Documentos: piden PIN, necesitan conexión y no se guardan en el móvil.
// El PIN se recuerda mientras la app siga abierta, hasta 30 minutos sin usarlo.
const PIN_MS = 30 * 60 * 1000;
let pinToken = sessionStorage.getItem("m43-pin");
function touchPin() {
  if (!pinToken) return;
  sessionStorage.setItem("m43-pin", pinToken);
  sessionStorage.setItem("m43-pin-hasta", Date.now() + PIN_MS);
}
const pinVigente = () => pinToken && Date.now() < Number(sessionStorage.getItem("m43-pin-hasta"));
async function unlock(pin, nuevo) {
  const r = await api("pin", { pin, nuevo });
  pinToken = r.token ?? null;
  touchPin();
  return r;
}
const secure = (action, body = {}) => { touchPin(); return api(action, { ...body, pinToken }); };
const lock = () => { pinToken = null; sessionStorage.removeItem("m43-pin"); };

// Funciones que usarán las pantallas. Las fechas van como en Google (el fin de "todo el día" es el día siguiente).
const saveEvent = (ev) => enqueue("saveEvent", { event: { ...ev, id: ev.id || newId() }, isNew: !ev.id });
const deleteEvent = (id) => enqueue("deleteEvent", { id });
function saveRow(tabla, row) {
  const now = new Date().toISOString();
  const full = { ...row };
  if (!KEYS[tabla]) full.id ||= newId();
  if (tabla === "Notas") { full.actualizada_en = now; if (!row.id) full.creada_en = now; }
  else full.actualizado_en = now;
  enqueue("sync", { ops: [{ tabla, row: full }] });
}
// En Articulos se borra con saveRow("Articulos", { id, borrado: true }).
const deleteRow = (tabla, id) => enqueue("sync", { ops: [{ tabla, borrar: id }] });

const visible = () => {
  const hidden = store.get("hidden", []);
  return (data?.events || []).filter((e) => !hidden.includes(e.cal)).sort((a, b) => a.start.localeCompare(b.start));
};

function row(e, day) {
  const cal = data.calendars.find((c) => c.id === e.cal);
  const dot = el("i");
  dot.style.background = COLORES_EVENTO.find((c) => c[0] && c[0] === e.colorId)?.[2] || cal?.color || "#1f6f5c";
  const time = e.allDay ? "" : e.start.slice(0, 10) === day ? e.start.slice(11, 16) : "sigue";
  const text = el("div", {}, e.title);
  if (e.location) text.append(el("small", {}, e.location));
  return el("div", { className: "row" }, dot, text, el("b", {}, time));
}

let diaInicio = "";
function renderHome() {
  const now = today(), sel = diaInicio || now;
  $("week").replaceChildren(...[0, 1, 2, 3, 4, 5, 6].map((i) => {
    const d = addDays(monday(now), i);
    const b = el("button", { className: d === sel ? "on" : "" }, el("small", {}, "LMXJVSD"[i]), el("b", {}, String(Number(d.slice(8)))));
    b.onclick = () => { if (d === sel) { selected = d; location.hash = "agenda"; } else { diaInicio = d; render(); } };
    return b;
  }));
  const m = menuDe(sel);
  $("menu").textContent = [m.comida && "Comida: " + m.comida, m.cena && "Cena: " + m.cena].filter(Boolean).join(" · ") || "Sin menú para hoy.";
  const time = new Date().toLocaleTimeString("sv-SE", { timeZone: "Europe/Madrid" }).slice(0, 5);
  const fam = data?.calendars.find((c) => c.familia)?.id;
  const next = [...(data?.events || [])].sort((a, b) => a.start.localeCompare(b.start)).filter((e) => e.cal === fam).filter((e) => lastDay(e) > now || (lastDay(e) === now && (e.allDay || e.end.slice(11, 16) > time || e.end.slice(0, 10) > now))).slice(0, 5);
  // Con otro día elegido, se ven los eventos de ese día.
  const lista = sel === now ? next : (data?.events || []).filter((e) => e.cal === fam && e.start.slice(0, 10) <= sel && lastDay(e) >= sel);
  $("next").replaceChildren(...lista.map((e) => {
    const day = e.start.slice(0, 10) < now ? now : e.start.slice(0, 10);
    const r = row(e, day);
    r.lastChild.textContent = `${day === now ? "Hoy" : fmt(day, { weekday: "short", day: "numeric" })} ${e.allDay ? "" : r.lastChild.textContent}`;
    return r;
  }));
  if (!lista.length) $("next").append(el("p", { className: "soft" }, data ? sel === now ? "No hay eventos próximos en Familia." : "Sin eventos en Familia ese día." : "Cargando…"));
}

function renderAgenda() {
  const hidden = store.get("hidden", []);
  $("filters").replaceChildren(...(data?.calendars || []).map((c) => {
    const b = el("button", { className: hidden.includes(c.id) ? "" : "on" }, c.name);
    b.onclick = () => {
      store.set("hidden", hidden.includes(c.id) ? hidden.filter((x) => x !== c.id) : [...hidden, c.id]);
      render();
    };
    return b;
  }));
  const events = visible();
  const cards = [];
  const ir = el("input", { type: "date", value: selected });
  ir.onchange = () => { if (ir.value) { selected = ir.value; load(); } };
  $("filters").append(el("label", {}, "Ir a ", ir));
  for (let d = selected, end = rango().to; d <= end; d = addDays(d, 1)) {
    const list = events.filter((e) => e.start.slice(0, 10) <= d && lastDay(e) >= d);
    if (!list.length && d !== selected) continue;
    cards.push(el("div", { className: "card" + (d === today() ? " today" : "") },
      el("h2", {}, fmt(d, { weekday: "long", day: "numeric", month: "long" })),
      ...(list.length ? [...list].sort((a, b) => b.allDay - a.allDay).map((e) => editable(row(e, d), e)) : [el("p", { className: "soft" }, "Sin eventos.")])));
  }
  $("days").replaceChildren(...cards);
}

function render() {
  const logged = Boolean(session());
  const agenda = location.hash === "#agenda";
  const mod = TITULOS[location.hash.slice(1)] ? location.hash.slice(1) : "";
  $("login").hidden = logged;
  $("home").hidden = !logged || agenda || !!mod;
  $("modulo").hidden = !logged || !mod;
  $("agenda").hidden = !logged || !agenda;
  $("back").hidden = !logged || !(agenda || mod);
  $("refresh").hidden = !logged;
  $("title").textContent = !logged ? "Madrid43" : agenda ? "Agenda" : mod ? TITULOS[mod] : fmt(today(), { weekday: "long", day: "numeric" });
  document.querySelectorAll(".extra").forEach((b) => (b.hidden = !logged || agenda || !!mod));
  aplicarColor();
  const n = articulos("compra").filter((a) => a.pendiente).length;
  const tile = document.querySelector('nav a[href="#compra"]');
  tile.querySelector("small")?.remove();
  if (n) tile.append(h("small", {}, `${n} pendientes`));
  if (logged) agenda ? renderAgenda() : mod ? pintarModulo(mod) : renderHome();
}

let loading = false;
const rango = () => {
  const lunes = monday(today()), fin = addDays(today(), 60), otro = addDays(selected, 60);
  return { from: selected < lunes ? selected : lunes, to: otro > fin ? otro : fin };
};
async function load() {
  render();
  if (!session() || loading) return;
  loading = true;
  say(data ? "Actualizando…" : "Cargando calendarios…");
  let error = "";
  await flush();
  try {
    // Si falla el calendario, lo demás se actualiza igualmente.
    const [ev, hojas] = await Promise.allSettled([api("events", rango()), api("compra")]);
    if (ev.status === "fulfilled") data = ev.value;
    if (hojas.status === "fulfilled") compra = hojas.value;
    const mal = [ev, hojas].find((x) => x.status === "rejected");
    if (mal) throw mal.reason;
  } catch (e) {
    error = !session() ? e.message : navigator.onLine && e.name !== "TypeError" ? e.message : "";
  }
  queue().forEach(apply); // lo pendiente sigue visible aunque el servidor aún no lo tenga
  saveCopy();
  loading = false;
  render();
  if (error) say(error); else status();
}

$("login").onclick = () => {
  if (!window.google) { say("Google aún está cargando o no hay conexión."); return; }
  google.accounts.oauth2.initCodeClient({
    client_id: CLIENT_ID,
    scope: SCOPES,
    ux_mode: "popup",
    select_account: true,
    callback: async (res) => {
      if (!res.code) { say("No se ha completado el acceso."); return; }
      say("Comprobando…");
      try {
        const out = await api("login", { code: res.code });
        localStorage.setItem("m43-session", out.session);
        load();
      } catch (e) { say(e.message); }
    },
    error_callback: () => say("No se ha abierto la ventana de Google."),
  }).requestCode();
};

$("logout").onclick = async () => {
  lock();
  if (queue().length && !confirm("Hay cambios sin enviar y se perderán. ¿Cerrar sesión?")) return;
  localStorage.removeItem("m43-queue");
  try { await api("logout"); } catch { /* se cierra igualmente */ }
  forget();
  say("");
  render();
};

$("back").onclick = () => (navegado ? history.back() : (location.hash = ""));
let navegado = false;
window.addEventListener("hashchange", () => { navegado = !!location.hash; document.querySelectorAll("dialog").forEach((d) => d.dispatchEvent(new Event("cancel", { cancelable: true }))); });
// Trae los cambios del otro móvil mientras no se está escribiendo.
setInterval(() => { if (!document.hidden && !document.querySelector("dialog") && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) load(); }, 60000);
$("refresh").onclick = load;
window.addEventListener("hashchange", () => { render(); if (!location.hash) selected = today(); });
window.addEventListener("online", load);
window.addEventListener("offline", status);
document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js");
load();
