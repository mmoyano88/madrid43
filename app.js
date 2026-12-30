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

function forget() {
  localStorage.removeItem("m43-session");
  localStorage.removeItem("m43-events");
  data = null;
}

const visible = () => {
  const hidden = store.get("hidden", []);
  return (data?.events || []).filter((e) => !hidden.includes(e.cal)).sort((a, b) => a.start.localeCompare(b.start));
};

function row(e, day) {
  const cal = data.calendars.find((c) => c.id === e.cal);
  const dot = el("i");
  dot.style.background = cal?.color || "#1f6f5c";
  const time = e.allDay ? "" : e.start.slice(0, 10) === day ? e.start.slice(11, 16) : "sigue";
  const text = el("div", {}, e.title);
  if (e.location) text.append(el("small", {}, e.location));
  return el("div", { className: "row" }, dot, text, el("b", {}, time));
}

function renderHome() {
  const now = today();
  $("week").replaceChildren(...[0, 1, 2, 3, 4, 5, 6].map((i) => {
    const d = addDays(monday(now), i);
    const b = el("button", { className: d === now ? "on" : "" }, el("small", {}, "LMXJVSD"[i]), el("b", {}, String(Number(d.slice(8)))));
    b.onclick = () => { selected = d; location.hash = "agenda"; };
    return b;
  }));
  const time = new Date().toLocaleTimeString("sv-SE", { timeZone: "Europe/Madrid" }).slice(0, 5);
  const next = visible().filter((e) => lastDay(e) > now || (lastDay(e) === now && (e.allDay || e.end.slice(11, 16) > time || e.end.slice(0, 10) > now))).slice(0, 5);
  $("next").replaceChildren(...next.map((e) => {
    const day = e.start.slice(0, 10) < now ? now : e.start.slice(0, 10);
    const r = row(e, day);
    r.lastChild.textContent = `${day === now ? "Hoy" : fmt(day, { weekday: "short", day: "numeric" })} ${e.allDay ? "" : r.lastChild.textContent}`;
    return r;
  }));
  if (!next.length) $("next").append(el("p", { className: "soft" }, data ? "No hay eventos próximos." : "Cargando…"));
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
  for (let d = selected, end = addDays(today(), 60); d <= end; d = addDays(d, 1)) {
    const list = events.filter((e) => e.start.slice(0, 10) <= d && lastDay(e) >= d);
    if (!list.length && d !== selected) continue;
    cards.push(el("div", { className: "card" + (d === today() ? " today" : "") },
      el("h2", {}, fmt(d, { weekday: "long", day: "numeric", month: "long" })),
      ...(list.length ? list.map((e) => row(e, d)) : [el("p", { className: "soft" }, "Sin eventos.")])));
  }
  $("days").replaceChildren(...cards);
}

function render() {
  const logged = Boolean(session());
  const agenda = location.hash === "#agenda";
  $("login").hidden = logged;
  $("home").hidden = !logged || agenda;
  $("agenda").hidden = !logged || !agenda;
  $("back").hidden = !logged || !agenda;
  $("refresh").hidden = !logged;
  $("title").textContent = !logged ? "Madrid43" : agenda ? "Agenda" : fmt(today(), { weekday: "long", day: "numeric" });
  if (logged) agenda ? renderAgenda() : renderHome();
}

let loading = false;
async function load() {
  render();
  if (!session() || loading) return;
  loading = true;
  say(data ? "Actualizando…" : "Cargando calendarios…");
  try {
    data = await api("events", { from: monday(today()), to: addDays(today(), 60) });
    store.set("events", data);
    say(data.failed.length ? "Sin leer: " + data.failed.join(", ") : "");
  } catch (e) {
    say(!session() ? e.message : navigator.onLine && e.name !== "TypeError" ? e.message : "Sin conexión: se muestran los últimos datos guardados.");
  }
  loading = false;
  render();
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
  try { await api("logout"); } catch { /* se cierra igualmente */ }
  forget();
  say("");
  render();
};

$("back").onclick = () => { location.hash = ""; };
$("refresh").onclick = load;
window.addEventListener("hashchange", () => { render(); if (!location.hash) selected = today(); });
window.addEventListener("online", load);
document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js");
load();
