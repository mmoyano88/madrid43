"use strict";
const API_URL = "https://script.google.com/macros/s/AKfycbzc0L_oQG9eoeaoIaTpAajyP1B7auDxwHp5qUlipwTL7HP-tvnjdZ4h_IfcD-knQK-eDQ/exec";
const CLIENT_ID = "101841005683-7kuvabg8udpdgqncqqd2chjm01tt39b6.apps.googleusercontent.com";
const SCOPES = "openid email profile https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist.readonly";

const $ = (id) => document.getElementById(id);
const say = (t) => { $("msg").textContent = t; };
const session = () => localStorage.getItem("m43-session");

async function api(action, data = {}) {
  const r = await fetch(API_URL, { method: "POST", body: JSON.stringify({ action, session: session(), ...data }) });
  const out = await r.json();
  if (!out.ok) {
    if (out.auth) localStorage.removeItem("m43-session");
    throw new Error(out.error);
  }
  return out.data;
}

function screen(logged) {
  $("login").hidden = logged;
  $("logout").hidden = !logged;
  if (!logged) $("list").replaceChildren();
}

async function load() {
  if (!session()) { screen(false); say("Entra con tu cuenta."); return; }
  screen(true);
  say("Cargando calendarios…");
  try {
    const cals = await api("calendars");
    $("list").replaceChildren(...cals.map((c) => {
      const li = document.createElement("li");
      const dot = document.createElement("span");
      dot.style.background = c.color;
      li.append(dot, c.name);
      return li;
    }));
    say("Conexión correcta. Estos son tus calendarios:");
  } catch (e) {
    screen(Boolean(session()));
    say(e.message);
  }
}

$("login").addEventListener("click", () => {
  if (!window.google) { say("Google aún está cargando; prueba otra vez."); return; }
  google.accounts.oauth2.initCodeClient({
    client_id: CLIENT_ID,
    scope: SCOPES,
    ux_mode: "popup",
    select_account: true,
    callback: async (res) => {
      if (!res.code) { say("No se ha completado el acceso."); return; }
      say("Comprobando…");
      try {
        const data = await api("login", { code: res.code });
        localStorage.setItem("m43-session", data.session);
        load();
      } catch (e) { say(e.message); }
    },
    error_callback: () => say("No se ha abierto la ventana de Google."),
  }).requestCode();
});

$("logout").addEventListener("click", async () => {
  try { await api("logout"); } catch (e) { /* se cierra igualmente */ }
  localStorage.removeItem("m43-session");
  load();
});

load();