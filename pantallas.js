// Pantallas de los módulos. Versión funcional; la interfaz se afinará después.
const h = (tag, props, ...c) => el(tag, props || {}, ...c.flat().filter(Boolean));
const btn = (texto, onclick, className = "") => h("button", { type: "button", className, onclick }, texto);
const card = (titulo, ...c) => h("div", { className: "card" }, titulo && h("h2", {}, titulo), ...c);
const suave = (t) => h("p", { className: "soft" }, t);
const TITULOS = { compra: "Compra", menu: "Menú", notas: "Notas", cuentas: "Cuentas", docs: "Documentos" };
let borrador = "", privado = {}, eligiendo = false;

// Formulario emergente. campos: [clave, etiqueta, tipo o lista de opciones, valor]
function formulario(titulo, campos, guardar, borrar) {
  const inputs = campos.map(([k, label, tipo = "text", v = ""]) => {
    const i = Array.isArray(tipo) ? h("select", {}, tipo.map(([value, t]) => h("option", { value }, t)))
      : tipo === "area" ? h("textarea", { rows: 6 }) : h("input", { type: tipo });
    tipo === "checkbox" ? (i.checked = !!v) : (i.value = v);
    return [k, i, h("label", {}, label, i)];
  });
  const d = h("dialog", {});
  const cerrar = () => { d.close(); d.remove(); };
  const f = h("form", {}, h("h2", {}, titulo), inputs.map((x) => x[2]),
    h("div", { className: "fila" }, borrar && btn("Borrar", () => { if (confirm("¿Borrar?")) { cerrar(); borrar(); } }),
      btn("Cancelar", cerrar), h("button", { className: "primary" }, "Guardar")));
  f.onsubmit = (e) => {
    e.preventDefault();
    const r = Object.fromEntries(inputs.map(([k, i]) => [k, i.type === "checkbox" ? i.checked : i.value.trim()]));
    const error = guardar(r);
    if (typeof error === "string" && error) return alert(error);
    cerrar();
  };
  d.append(f); document.body.append(d); d.showModal();
}

// ---------- Agenda: crear y editar en Familia ----------
const COLORES_EVENTO = [["", "Color del calendario", ""], ["1", "Lavanda", "#7986cb"], ["2", "Salvia", "#33b679"], ["3", "Uva", "#8e24aa"], ["4", "Flamenco", "#e67c73"], ["5", "Plátano", "#f6bf26"], ["6", "Mandarina", "#f4511e"], ["7", "Pavo real", "#039be5"], ["8", "Grafito", "#616161"], ["9", "Arándano", "#3f51b5"], ["10", "Albahaca", "#0b8043"], ["11", "Tomate", "#d50000"]];
const REGLAS = { no: "", dia: "FREQ=DAILY", semana: "FREQ=WEEKLY", quincena: "FREQ=WEEKLY;INTERVAL=2", mes: "FREQ=MONTHLY", anio: "FREQ=YEARLY" };

function editarEvento(e) {
  if (!e?.recurringEventId) return formularioEvento(e);
  formulario("Evento que se repite", [["alcance", "¿Qué quieres cambiar?", [["uno", "Solo este día"], ["serie", "Toda la serie"]]]], ({ alcance }) => {
    if (alcance === "uno") return formularioEvento(e, "uno");
    api("getEvent", { id: e.recurringEventId }).then((m) => formularioEvento(m, "serie"), () => alert("Para cambiar la serie necesitas conexión."));
  });
}

function formularioEvento(e, alcance) {
  const dia = e ? e.start.slice(0, 10) : selected;
  const regla = (e?.recurrence?.find((x) => x.startsWith("RRULE:")) || "").slice(6);
  const sinFin = regla.split(";").filter((x) => !x.startsWith("UNTIL=") && !x.startsWith("WKST=")).join(";");
  const repite = Object.keys(REGLAS).find((k) => REGLAS[k] === sinFin) || "otra";
  const hasta = (regla.match(/UNTIL=(\d{4})(\d\d)(\d\d)/) || []).slice(1).join("-");
  const r0 = e?.reminders, avisoAntes = !r0 || r0.useDefault ? "def" : !r0.overrides?.length ? "no" : String(r0.overrides[0].minutes);
  const avisos = [["def", "El habitual"], ["no", "Sin aviso"], ["10", "10 minutos antes"], ["30", "30 minutos antes"], ["60", "1 hora antes"], ["1440", "1 día antes"]];
  if (!avisos.some((x) => x[0] === avisoAntes)) avisos.push([avisoAntes, avisoAntes + " minutos antes"]);
  formulario(e ? "Editar evento" : "Nuevo evento", [
    ["title", "Título", "text", e?.title], ["todo", "Todo el día", "checkbox", e?.allDay],
    ["dia", "Empieza", "date", dia], ["de", "Hora de inicio", "time", e && !e.allDay ? e.start.slice(11, 16) : "10:00"],
    ["fin", "Termina", "date", e ? (e.allDay ? lastDay(e) : e.end.slice(0, 10)) : dia], ["a", "Hora de fin", "time", e && !e.allDay ? e.end.slice(11, 16) : "11:00"],
    ["location", "Lugar", "text", e?.location], ["description", "Descripción", "area", e?.description],
    alcance !== "uno" && ["repite", "Se repite", [["no", "No"], ["dia", "Cada día"], ["semana", "Cada semana"], ["quincena", "Cada 2 semanas"], ["mes", "Cada mes"], ["anio", "Cada año"], ...(repite === "otra" ? [["otra", "Como está ahora"]] : [])], repite],
    alcance !== "uno" && ["hasta", "Repetir hasta (opcional)", "date", hasta],
    ["colorId", "Color", COLORES_EVENTO.map(([v, n]) => [v, n]), e?.colorId || ""],
    ["aviso", "Aviso", avisos, avisoAntes],
    ["transparency", "Disponibilidad", [["opaque", "Ocupado"], ["transparent", "Libre"]], e?.transparency || "opaque"],
    ["visibility", "Visibilidad", [["default", "Predeterminada"], ["public", "Pública"], ["private", "Privada"]], e?.visibility || "default"],
  ].filter(Boolean), (r) => {
    const fin = r.todo ? r.fin || r.dia : r.fin || r.dia;
    const start = r.todo ? r.dia : `${r.dia}T${r.de}:00`, end = r.todo ? addDays(fin, 1) : `${fin}T${r.a}:00`;
    if (!r.title || !r.dia) return "Faltan el título o el día.";
    if (fin < r.dia || (!r.todo && `${fin}T${r.a}` <= `${r.dia}T${r.de}`)) return "El fin debe ser posterior al inicio.";
    const ev = { id: e?.id, title: r.title, location: r.location, description: r.description, allDay: r.todo, start, end,
      colorId: r.colorId, transparency: r.transparency, visibility: r.visibility,
      reminders: r.aviso === "def" ? { useDefault: true } : { useDefault: false, overrides: r.aviso === "no" ? [] : [{ method: "popup", minutes: Number(r.aviso) }] } };
    if (alcance !== "uno" && r.repite !== "otra") {
      const limite = r.hasta ? ";UNTIL=" + r.hasta.replaceAll("-", "") + (r.todo ? "" : "T235959Z") : "";
      ev.recurrence = r.repite === "no" ? [] : ["RRULE:" + REGLAS[r.repite] + limite];
    }
    saveEvent(ev);
    selected = r.dia;
    if (alcance || ev.recurrence?.length) flush().then(load);
  }, e && (() => { deleteEvent(e.id); if (alcance) flush().then(load); }));
}
function editable(fila, e) {
  if (e.cal === data.calendars.find((c) => c.familia)?.id) { fila.onclick = () => editarEvento(e); fila.style.cursor = "pointer"; }
  return fila;
}

// ---------- Compra ----------
function aviso(texto, deshacer, accion = "Deshacer") {
  document.querySelector(".toast")?.remove();
  const t = h("div", { className: "toast" }, texto, btn(accion, () => { t.remove(); deshacer(); }));
  document.body.append(t);
  setTimeout(() => t.remove(), 4000);
}
function editarArticulo(a) {
  formulario("Artículo", [["nombre", "Nombre", "text", a.nombre], ["nota", "Cantidad o nota", "text", a.nota],
    ["categoriaId", "Categoría", tabla("Categorias").map((c) => [c.id, c.nombre]), a.categoriaId]],
    (r) => saveRow("Articulos", { id: a.id, ...r }), () => saveRow("Articulos", { id: a.id, borrado: true }));
}
function ficha(a) {
  const b = btn("", () => {
    const deshacer = alternar(a.id);
    if (a.pendiente) aviso(a.nombre + " comprado", deshacer);
  }, "ficha" + (a.pendiente ? " on" : ""));
  b.append(h("b", {}, a.nombre), h("small", {}, a.nota || ""));
  b.oncontextmenu = (e) => { e.preventDefault(); editarArticulo(a); }; // pulsación larga
  return b;
}
function pasillo(c, items) {
  return h("div", { className: "pasillo" }, h("img", { src: ICONOS[c.id] || ICONOS.otros, alt: "" }),
    h("h2", {}, c.nombre), h("div", { className: "fichas" }, items.map(ficha)));
}
let listaActual = "compra", semanaVista = null;
function editarLista(l = {}) {
  formulario(l.id ? "Lista" : "Nueva lista", [["nombre", "Nombre", "text", l.nombre]],
    (v) => { if (!v.nombre) return; const id = l.id || newId(); listaActual = id; saveRow("Listas", { id, nombre: v.nombre, orden: l.orden ?? tabla("Listas").length + 1 }); },
    l.id && l.id !== "compra" && (() => { listaActual = "compra"; deleteRow("Listas", l.id); }));
}
function chips(items, activo, elegir, mantener) {
  return h("div", { className: "fila" }, items.map(([id, texto]) => {
    const b = btn(texto, () => elegir(id), id === activo ? "on" : "");
    if (mantener) b.oncontextmenu = (e) => { e.preventDefault(); mantener(id); };
    return b;
  }));
}
function pantallaCompra() {
  const input = h("input", { placeholder: "Añadir producto…", value: borrador, oninput: (e) => { borrador = e.target.value; sugerir(); } });
  input.autocomplete = "off";
  const sugerencias = h("div", { className: "fila" });
  const sugerir = () => sugerencias.replaceChildren(...(borrador.trim()
    ? articulos(listaActual).filter((a) => !a.pendiente && limpio(a.nombre).includes(limpio(borrador))).slice(0, 6)
    : []).map((a) => btn(a.nombre, () => { borrador = ""; alternar(a.id); })));
  sugerir();
  const form = h("form", { className: "fila" }, input, h("button", { className: "primary" }, "Añadir"));
  form.onsubmit = (e) => { e.preventDefault(); const n = input.value.trim(); borrador = "";
    const nuevo = n && anadir(n, listaActual);
    if (nuevo) aviso(n + " está en Otros", () => editarArticulo(tabla("Articulos").find((a) => a.id === nuevo)), "Cambiar");
  };
  const lista = pendientes(listaActual), usados = recientes(listaActual).slice(0, 12);
  const todos = articulos(listaActual);
  const listas = [...tabla("Listas")].sort(porOrden);
  return [h("div", { className: "fila" },
      chips(listas.map((l) => [l.id, l.nombre]), listaActual, (id) => { listaActual = id; render(); }, (id) => editarLista(listas.find((l) => l.id === id))),
      btn("+ Lista", () => editarLista())), form, sugerencias,
    ...(lista.length ? lista.map((c) => pasillo(c, c.items)) : [suave("No hay nada pendiente.")]),
    usados.length && card("Recientes", h("div", { className: "fichas" }, usados.map(ficha))),
    card("Catálogo", [...tabla("Categorias")].sort(porOrden).map((c) => {
      const d = h("details", {}, h("summary", {}, c.nombre),
        h("div", { className: "fichas" }, todos.filter((a) => a.categoriaId === c.id).map(ficha)));
      d.open = store.get("abierta", "") === c.id;
      d.querySelector("summary").onclick = () => store.set("abierta", d.open ? "" : c.id);
      return d;
    })),
    suave("Mantén pulsado un producto para editarlo. Iconos: OpenMoji (CC BY-SA 4.0).")];
}

// ---------- Menú y recetas ----------
function editarDia(fecha) {
  const m = menuDe(fecha);
  formulario(fmt(fecha, { weekday: "long", day: "numeric" }), [["comida", "Comida", "text", m.comida],
    ["cena", "Cena", "text", m.cena], ["solo", "Cambiar solo este día", "checkbox"]], ({ solo, ...r }) => {
    if (solo) saveRow("MenuCambios", { fecha, ...r });
    else saveRow("Menu", { semana: semanaDe(fecha) || 1, dia: ((new Date(fecha).getUTCDay() + 6) % 7) + 1, ...r });
  });
}
function editarReceta(r = {}) {
  formulario("Receta", [["nombre", "Nombre", "text", r.nombre], ["ingredientes", "Ingredientes (separados por comas)", "area", r.ingredientes]],
    (v) => v.nombre && saveRow("Recetas", { ...r, ...v, activo: true }));
}
function editarPlantilla(semana, dia, m) {
  formulario(`Semana ${semana} · ${DIAS[dia - 1]}`, [["comida", "Comida", "text", m?.comida], ["cena", "Cena", "text", m?.cena]],
    (v) => saveRow("Menu", { semana, dia, ...v }));
}
const DIAS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
function plantillas() {
  const semanas = [...new Set(tabla("Menu").map((m) => Number(m.semana)))].sort((a, b) => a - b);
  if (!semanas.includes(semanaVista)) semanaVista = semanas[0] ?? null;
  const filas = tabla("Menu").filter((m) => Number(m.semana) === semanaVista);
  return card("Semanas que se repiten",
    chips(semanas.map((s) => [s, "Semana " + s]), semanaVista, (s) => { semanaVista = s; render(); }),
    semanaVista && DIAS.map((nombre, i) => {
      const m = filas.find((x) => Number(x.dia) === i + 1);
      return btn(`${nombre}: ${m?.comida || "—"} / ${m?.cena || "—"}`, () => editarPlantilla(semanaVista, i + 1, m), "casilla");
    }),
    h("div", { className: "fila" },
      btn("+ Semana", () => { semanaVista = (semanas.at(-1) || 0) + 1; saveRow("Menu", { semana: semanaVista, dia: 1, comida: "", cena: "" }); }),
      semanaVista && btn("Borrar semana", () => confirm("¿Borrar la semana " + semanaVista + "?") && filas.forEach((m) => deleteRow("Menu", KEYS.Menu(m))))));
}
function pantallaMenu() {
  const lunes = monday(today());
  const dias = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(lunes, i));
  return [...dias.map((d) => {
    const m = menuDe(d);
    const c = card(fmt(d, { weekday: "long", day: "numeric" }), h("p", {}, "Comida: " + (m.comida || "—")), h("p", {}, "Cena: " + (m.cena || "—")));
    c.onclick = () => editarDia(d);
    return c;
  }),
  btn("Ingredientes de la semana a la compra", () => {
    const nuevos = ingredientes(today(), addDays(lunes, 6)).filter((i) => !i.yaPendiente);
    if (nuevos.length && confirm("Añadir: " + nuevos.map((i) => i.nombre).join(", "))) anadirIngredientes(nuevos);
    else if (!nuevos.length) say("No hay ingredientes nuevos.");
  }, "primary"),
  plantillas(),
  card("Recetas", tabla("Recetas").map((r) => btn(r.nombre, () => editarReceta(r))), btn("+ Receta", () => editarReceta(), "primary"))];
}

// ---------- Notas ----------
// El texto se guarda con marcas: **negrita**, __subrayado__, "- [ ] " casilla y "- " punto.
const EMOJIS = "📝 📌 ⭐ ❤️ 🏠 🛒 🍽️ 🎂 🎁 🎄 ✈️ 🚗 🏖️ 👶 👧 🧸 🎒 🏫 💊 🩺 🐾 🔧 💡 🔑 📞 📅 ⏰ 💶 🧾 📦 🧹 🌱 🎵 🎬 📷 📚 ⚽ 🏃 🎨 ✅ ❗ ❓".split(" ");
const TIPOS = [["- [x] ", "x"], ["- [ ] ", "c"], ["- ", "p"]];

function formato(texto) {
  return String(texto).split(/(\*\*.+?\*\*|__.+?__)/).filter(Boolean).map((t) =>
    /^\*\*.+\*\*$/.test(t) ? h("b", {}, formato(t.slice(2, -2)))
      : /^__.+__$/.test(t) ? h("u", {}, formato(t.slice(2, -2))) : document.createTextNode(t));
}
function lineaEditor(l) {
  const [marca, tipo] = TIPOS.find(([m]) => l.startsWith(m)) || ["", ""];
  const d = h("div", {}, l.length > marca.length ? formato(l.slice(marca.length)) : h("br", {}));
  if (tipo) d.dataset.t = tipo;
  return d;
}
function aTexto(nodo) {
  if (nodo.nodeType === 3) return nodo.textContent.replace(/\u00a0/g, " ");
  const dentro = [...nodo.childNodes].map(aTexto).join("");
  if (!dentro) return "";
  if (nodo.tagName === "B" || nodo.tagName === "STRONG") return `**${dentro}**`;
  return nodo.tagName === "U" ? `__${dentro}__` : dentro;
}
function leerEditor(ed) {
  const lineas = [];
  let suelta = null;
  for (const n of ed.childNodes) {
    if (n.tagName === "DIV") {
      lineas.push((TIPOS.find((t) => t[1] === n.dataset.t)?.[0] || "") + aTexto(n));
      suelta = null;
    } else if (n.tagName === "BR") suelta = null;
    else if (suelta === null) suelta = lineas.push(aTexto(n)) - 1;
    else lineas[suelta] += aTexto(n);
  }
  return lineas.join("\n").replace(/\n+$/, "");
}

function editarNota(n = {}) {
  let icono = n.icono || "📝";
  const titulo = h("input", { placeholder: "Título", value: n.titulo || "" });
  const subtitulo = h("input", { placeholder: "Descripción", value: n.subtitulo || "" });
  const ed = h("div", { className: "editor", contentEditable: "true" }, String(n.texto || "").split("\n").map(lineaEditor));
  const fijada = h("input", { type: "checkbox", checked: !!n.fijada });
  const rejilla = h("div", { className: "emojis", hidden: true }, EMOJIS.map((x) => btn(x, () => { icono = x; boton.textContent = x; rejilla.hidden = true; })));
  const boton = btn(icono, () => (rejilla.hidden = !rejilla.hidden), "emoji");

  // Línea donde está el cursor.
  const linea = () => {
    let x = getSelection().anchorNode;
    while (x && x.parentNode !== ed) x = x.parentNode;
    return x?.tagName === "DIV" ? x : null;
  };
  const tipo = (t) => {
    ed.focus();
    if (!linea()) document.execCommand("formatBlock", false, "div");
    const l = linea();
    if (!l) return;
    if (l.dataset.t === t || (t === "c" && l.dataset.t === "x")) delete l.dataset.t; else l.dataset.t = t;
  };
  const herramienta = (contenido, fn) => {
    const b = btn(contenido, fn);
    b.onpointerdown = (e) => e.preventDefault(); // no se pierde la selección
    return b;
  };
  const barra = h("div", { className: "fila barra" },
    herramienta(h("b", {}, "N"), () => document.execCommand("bold")),
    herramienta(h("u", {}, "S"), () => document.execCommand("underline")),
    herramienta("☐ Casilla", () => tipo("c")), herramienta("• Punto", () => tipo("p")));

  ed.addEventListener("click", (e) => { // tocar el cuadro marca o desmarca
    const l = e.target.closest("div[data-t]");
    if (l && l !== ed && l.dataset.t !== "p" && e.clientX - l.getBoundingClientRect().left < 28) l.dataset.t = l.dataset.t === "x" ? "c" : "x";
  });
  ed.addEventListener("beforeinput", (e) => { // Intro en una línea vacía termina la lista
    const l = linea();
    if (e.inputType === "insertParagraph" && l?.dataset.t && !l.textContent) { e.preventDefault(); delete l.dataset.t; }
  });
  ed.addEventListener("input", () => { const l = linea(); if (l?.dataset.t === "x" && !l.textContent) l.dataset.t = "c"; });
  ed.addEventListener("paste", (e) => { e.preventDefault(); document.execCommand("insertText", false, e.clipboardData.getData("text/plain")); });

  const valores = () => ({ icono, titulo: titulo.value.trim(), subtitulo: subtitulo.value.trim(), texto: leerEditor(ed), fijada: fijada.checked });
  const inicial = JSON.stringify(valores());
  const d = h("dialog", { className: "nota" });
  const salir = () => { d.close(); d.remove(); };
  const cancelar = () => { if (JSON.stringify(valores()) === inicial || confirm("¿Descartar los cambios?")) salir(); };
  const guardar = () => {
    const ahora = tabla("Notas").find((x) => x.id === n.id);
    if (ahora && ahora.actualizada_en !== n.actualizada_en && !confirm("La nota ha cambiado en otro móvil. ¿Guardar la tuya encima?")) return;
    const v = valores();
    salir();
    if (v.titulo || v.texto) saveRow("Notas", { ...n, ...v });
  };
  d.addEventListener("cancel", (e) => { e.preventDefault(); cancelar(); });
  d.append(
    h("div", { className: "fila cabecera" }, btn("✕", cancelar), h("h2", {}, n.id ? "Editar nota" : "Nueva nota"), btn("Guardar", guardar, "primary")),
    h("div", { className: "fila" }, boton, titulo), rejilla, h("div", { className: "fila" }, subtitulo), barra, ed,
    h("label", { className: "fila" }, fijada, "Fijar arriba"),
    ...(n.id ? [btn("Borrar nota", () => { if (confirm("¿Borrar la nota?")) { salir(); deleteRow("Notas", n.id); } })] : []));
  document.body.append(d);
  d.showModal();
}

function pantallaNotas() {
  const notas = [...tabla("Notas")].sort((a, b) => b.fijada - a.fijada || String(b.actualizada_en).localeCompare(a.actualizada_en));
  return [btn("+ Nota", () => editarNota(), "primary"), ...notas.map((n) => {
    const lineas = String(n.texto || "").split("\n");
    return card(`${n.icono || "📝"} ${n.titulo || "Sin título"}`,
      n.subtitulo && suave(n.subtitulo),
      lineas.map((l, i) => CASILLA.test(l)
        ? h("button", { type: "button", className: "casilla", onclick: () => alternarCasilla(n.id, i) }, l.startsWith("- [x]") ? "☑ " : "☐ ", formato(l.replace(CASILLA, "")))
        : h("p", {}, l.startsWith("- ") ? ["• ", formato(l.slice(2))] : formato(l))),
      h("div", { className: "fila" }, btn("Editar", () => editarNota(n)),
        lineas.some((l) => l.startsWith("- [x]")) && btn("Marcadas al final", () => marcadasAlFinal(n.id)),
        btn("Copiar", () => navigator.clipboard.writeText(String(n.texto || "").replace(/\*\*|__/g, "")).then(() => say("Texto copiado.")))));
  })];
}

// ---------- Cuentas y Documentos (con PIN) ----------
async function intentar(fn) {
  try { await fn(); render(); }
  catch (e) { if (e.message === "Escribe el PIN.") lock(); render(); say(navigator.onLine ? e.message : "Necesitas conexión."); }
}
function pedirPin() {
  const input = h("input", { type: "password", inputMode: "numeric", maxLength: 4, placeholder: "PIN de 4 cifras" });
  const form = h("form", { className: "fila" }, input, h("button", { className: "primary" }, "Abrir"));
  form.onsubmit = (e) => {
    e.preventDefault();
    intentar(async () => {
      if (!(await unlock(input.value)).configurado) {
        if (!confirm("No hay PIN todavía. ¿Usar este para los dos?")) return;
        await unlock("", input.value);
      }
    });
  };
  return [form];
}
const enCurso = {};
async function cargar(accion) {
  if (enCurso[accion]) return;
  enCurso[accion] = true;
  try { privado[accion] = await secure(accion); }
  catch (e) {
    if (e.message === "Escribe el PIN.") lock();
    else privado[accion] = { error: navigator.onLine ? e.message : "Necesitas conexión." };
  }
  enCurso[accion] = false;
  render();
}
const fallo = (accion, texto) => [card("No se ha podido cargar", suave(texto), btn("Reintentar", () => { delete privado[accion]; render(); }, "primary"))];
function importe(v) {
  let s = String(v ?? "").replace(/[€\s]/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  return s === "" ? NaN : Number(s);
}
function editarDinero(tablaNombre, x = {}) {
  const cuenta = tablaNombre === "Cuentas", campo = cuenta ? "saldo" : "cantidad";
  formulario(cuenta ? "Cuenta" : "Apartado", [["nombre", "Nombre", "text", x.nombre],
    cuenta && ["tipo", "Tipo", [["corriente", "Corriente"], ["ahorro", "Ahorro"], ["efectivo", "Efectivo"]], x.tipo || "corriente"],
    [campo, "Importe (€)", "text", x[campo]]].filter(Boolean),
    (v) => {
      const n = importe(v[campo]);
      if (!v.nombre || !Number.isFinite(n)) return alert("Revisa el nombre y el importe.");
      guardarDinero({ tabla: tablaNombre, row: { ...x, ...v, [campo]: String(n), id: x.id || newId(), actualizado_en: new Date().toISOString() } });
    },
    x.id && (() => guardarDinero({ tabla: tablaNombre, borrar: x.id })));
}
const guardarDinero = (op) => intentar(async () => { privado.cuentas = await secure("saveCuentas", { ops: [op] }); });
function pantallaCuentas() {
  const d = privado.cuentas;
  if (!d) { cargar("cuentas"); return [suave("Cargando…")]; }
  if (d.error) return fallo("cuentas", d.error);
  const num = (v) => importe(v) || 0;
  const euros = (n) => n.toLocaleString("es-ES", { style: "currency", currency: "EUR" });
  const total = d.Cuentas.reduce((t, c) => t + num(c.saldo), 0), reservado = d.Apartados.reduce((t, a) => t + num(a.cantidad), 0);
  const bloque = (titulo, nombre, campo) => card(titulo,
    d[nombre].map((x) => btn(`${x.nombre}: ${euros(num(x[campo]))}`, () => editarDinero(nombre, x))),
    btn("+ Añadir", () => editarDinero(nombre), "primary"));
  return [card("Disponible", h("h1", {}, euros(total - reservado)), suave(`Total ${euros(total)} · Reservado ${euros(reservado)}`)),
    bloque("Cuentas", "Cuentas", "saldo"), bloque("Apartados", "Apartados", "cantidad"),
    d.historial?.length && card("Evolución", [...d.historial].sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 12)
      .map((f) => h("p", {}, `${fmt(f.fecha, { day: "numeric", month: "short", year: "numeric" })}: ${euros(num(f.total))} · disponible ${euros(num(f.disponible))}`)))];
}
function subir(folderId, file) {
  if (file.size > 8e6) return say("Máximo 8 MB por archivo.");
  const r = new FileReader();
  r.onload = () => intentar(async () => {
    say("Subiendo…");
    await secure("upload", { folderId, name: file.name, mime: file.type, data: r.result.split(",")[1] });
    delete privado.docs;
  });
  r.readAsDataURL(file);
}
function pantallaDocs() {
  const d = privado.docs;
  if (!d) { cargar("docs"); return [suave("Cargando…")]; }
  if (d.error) return fallo("docs", d.error);
  return [btn("+ Carpeta", () => { const name = prompt("Nombre de la carpeta"); if (name) intentar(async () => { await secure("newFolder", { name }); delete privado.docs; }); }, "primary"),
    ...d.map((c) => card(c.name, c.files.map((f) => h("div", { className: "fila" },
      h("a", { href: `https://drive.google.com/file/d/${f.id}/view`, target: "_blank", rel: "noopener" }, f.name),
      btn("✕", () => confirm("¿Borrar " + f.name + "?") && intentar(async () => { await secure("deleteFile", { id: f.id }); delete privado.docs; })))),
      h("input", { type: "file", onclick: () => (eligiendo = true), onchange: (e) => { eligiendo = false; subir(c.id, e.target.files[0]); } })))];
}

function pintarModulo(mod) {
  const protegido = mod === "cuentas" || mod === "docs";
  if (pinToken && !pinVigente()) lock();
  if (protegido && !pinToken) privado = {};
  if (protegido) touchPin();
  const pintar = { buscar: pantallaBuscar, ajustes: pantallaAjustes, compra: pantallaCompra, menu: pantallaMenu, notas: pantallaNotas, cuentas: pantallaCuentas, docs: pantallaDocs }[mod];
  $("modulo").replaceChildren(...(protegido && !pinToken ? pedirPin() : pintar()).filter(Boolean));
}

// ---------- Buscador ----------
TITULOS.buscar = "Buscar";
TITULOS.ajustes = "Configuración";
let consulta = "";
function pantallaBuscar() {
  const res = h("div", {});
  const pintar = () => {
    const r = buscar(consulta);
    const bloque = (t, items) => items.length && card(t, items);
    res.replaceChildren(...[
      bloque("Compra", r.compra.map(ficha)),
      bloque("Agenda", r.agenda.map((e) => editable(row(e, e.start.slice(0, 10)), e))),
      bloque("Recetas", r.recetas.map((x) => btn(x.nombre, () => editarReceta(x)))),
      bloque("Notas", r.notas.map((n) => btn(n.titulo || "Sin título", () => editarNota(n)))),
      consulta && !Object.values(r).some((x) => x.length) && suave("Sin resultados."),
    ].filter(Boolean));
  };
  const input = h("input", { type: "search", placeholder: "Buscar en la app…", value: consulta, oninput: (e) => { consulta = e.target.value; pintar(); } });
  pintar();
  return [h("div", { className: "fila" }, input), res];
}

// ---------- Configuración ----------
const VERSION = 13;
const ajuste = (clave) => tabla("Ajustes").find((x) => x.clave === clave)?.valor || "";
const COLORES = [["#1f6f5c", "Verde"], ["#1f5f8f", "Azul"], ["#7a4a8f", "Morado"], ["#b0532f", "Teja"], ["#37474f", "Gris"]];
const aplicarColor = () => document.documentElement.style.setProperty("--acento", ajuste("accent_color") || "#1f6f5c");
function cambiarPin() {
  formulario("Cambiar PIN", [["actual", "PIN actual", "password"], ["nuevo", "PIN nuevo (4 cifras)", "password"]],
    (r) => intentar(async () => { await unlock(r.actual, r.nuevo); lock(); setTimeout(() => say("PIN cambiado."), 0); }));
}
function pantallaAjustes() {
  const inicio = h("input", { type: "date", value: ajuste("menu_inicio_ciclo") });
  inicio.onchange = () => inicio.value && saveRow("Ajustes", { clave: "menu_inicio_ciclo", valor: inicio.value });
  return [
    card("Color de la app", h("div", { className: "fila" }, COLORES.map(([v, n]) => {
      const b = btn(n, () => saveRow("Ajustes", { clave: "accent_color", valor: v }));
      b.style.background = v; b.style.color = "#fff";
      return b;
    }))),
    card("Menú semanal", suave("Lunes en el que empieza la semana 1:"), inicio),
    card("Seguridad", btn("Cambiar PIN", cambiarPin)),
    card("Sesión", btn("Cerrar sesión", () => $("logout").click())),
    suave(`Madrid43 · versión ${VERSION}`)];
}
