// Pantallas de los módulos. Versión funcional; la interfaz se afinará después.
const h = (tag, props, ...c) => el(tag, props || {}, ...c.flat(Infinity).filter(Boolean));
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
  d.addEventListener("cancel", cerrar);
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
    ["categoriaId", "Categoría", tabla("Categorias").map((c) => [c.id, c.nombre]), a.categoriaId], ["listaId", "Lista", tabla("Listas").map((l) => [l.id, l.nombre]), a.listaId]],
    (r) => saveRow("Articulos", { id: a.id, ...r }), () => saveRow("Articulos", { id: a.id, borrado: true }));
}
function ficha(a, catalogo) {
  const b = btn("", () => {
    if (editando) return editarArticulo(a);
    // Desde el catálogo, quitar no cuenta como compra.
    if (catalogo === true && a.pendiente) return saveRow("Articulos", { id: a.id, pendiente: false });
    const deshacer = alternar(a.id);
    aviso(a.nombre + (a.pendiente ? " comprado" : " apuntado"), deshacer);
  }, "ficha" + (a.pendiente ? " on" : ""));
  b.append(h("b", {}, a.nombre), h("small", {}, a.nota || ""));
  b.oncontextmenu = (e) => { e.preventDefault(); editarArticulo(a); };
  return b;
}
function pasillo(c, items) {
  return h("div", { className: "pasillo" }, h("img", { src: ICONOS[c.id] || ICONOS.otros, alt: "" }),
    h("h2", {}, c.nombre), h("div", { className: "fichas" }, items.map((a) => ficha(a))));
}
let listaActual = "compra", semanaVista = null, editando = false;
function editarCategoria(c = {}) {
  formulario("Categoría", [["nombre", "Nombre", "text", c.nombre], ["orden", "Posición en la tienda", "number", c.orden ?? tabla("Categorias").length + 1]],
    (v) => v.nombre && saveRow("Categorias", { ...c, ...v, orden: Number(v.orden) || 99 }),
    c.id && c.id !== "otros" && (() => { tabla("Articulos").filter((a) => a.categoriaId === c.id).forEach((a) => saveRow("Articulos", { id: a.id, categoriaId: "otros" })); deleteRow("Categorias", c.id); }));
}
function editarLista(l = {}) {
  formulario(l.id ? "Lista" : "Nueva lista", [["nombre", "Nombre", "text", l.nombre]],
    (v) => { if (!v.nombre) return; const id = l.id || newId(); listaActual = id; saveRow("Listas", { id, nombre: v.nombre, orden: l.orden ?? tabla("Listas").length + 1 }); },
    l.id && l.id !== "compra" && (() => { listaActual = "compra"; articulos(l.id).forEach((a) => saveRow("Articulos", { id: a.id, borrado: true })); deleteRow("Listas", l.id); }));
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
    usados.length && card("Recientes", h("div", { className: "fichas" }, usados.map((a) => ficha(a)))),
    h("div", { className: "fila" }, btn(editando ? "✓ Terminar de editar" : "✎ Editar productos", () => { editando = !editando; render(); }, editando ? "on" : ""), editando && btn("+ Categoría", () => editarCategoria())),
    card("Catálogo", [...tabla("Categorias")].sort(porOrden).map((c) => {
      const d = h("details", {}, h("summary", {}, c.nombre),
        editando && btn("Editar categoría", () => editarCategoria(c)),
        h("div", { className: "fichas" }, todos.filter((a) => a.categoriaId === c.id).map((a) => ficha(a, true))));
      d.open = store.get("abierta", "") === c.id;
      d.querySelector("summary").onclick = () => store.set("abierta", d.open ? "" : c.id);
      return d;
    })),
    suave("Mantén pulsado un producto para editarlo. Iconos: OpenMoji (CC BY-SA 4.0).")];
}

// ---------- Menú y platos ----------
const DIAS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const CATS = { arroces: ["🍚", "Arroces", "#e0a100"], pastas: ["🍝", "Pastas y lasañas", "#e4672a"], aves: ["🐔", "Aves", "#b07d3c"], cerdo: ["🐷", "Cerdo", "#d0577a"], pescados: ["🐟", "Pescados", "#2a7fc1"], caliente: ["🥘", "Caliente", "#c0392b"], picoteo: ["🌮", "Picoteo cenas", "#7a4a8f"], otros: ["🍳", "Otros", "#5f7a3a"] };
const platos = () => [...tabla("Recetas")].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
const catDe = (x) => (CATS[x.categoria] ? x.categoria : "otros");
const plato = (nombre) => tabla("Recetas").find((r) => limpio(r.nombre) === limpio(nombre));
function etiquetaPlato(nombre) {
  const r = nombre && plato(nombre), c = r && CATS[catDe(r)];
  const e = h("span", { className: "plato" }, nombre ? `${c ? c[0] + " " : ""}${nombre}` : "—");
  if (c) e.style.borderColor = c[2];
  return e;
}
function ventana(titulo, contenido, accion) {
  const d = h("dialog", { className: "nota" });
  const cerrar = () => { d.close(); d.remove(); };
  d.addEventListener("cancel", cerrar);
  d.append(h("div", { className: "fila cabecera" }, btn("✕", cerrar), h("h2", {}, titulo), accion && btn(accion[0], () => accion[1](cerrar), "primary")), ...contenido);
  document.body.append(d); d.showModal();
  return cerrar;
}
const porCategorias = (lista, boton) => Object.entries(CATS).map(([k, [icono, nombre]]) => {
  const suyos = lista.filter((r) => catDe(r) === k);
  return suyos.length && h("div", {}, h("h3", {}, `${icono} ${nombre}`), suyos.map(boton));
});

// Buscador de platos para un hueco del menú.
function elegirPlato(titulo, actual, elegir) {
  const res = h("div", {});
  const input = h("input", { type: "search", placeholder: "Buscar o escribir un plato…" });
  let cerrar;
  const usar = (n) => { cerrar(); elegir(n); };
  const pintar = () => {
    const q = limpio(input.value);
    res.replaceChildren(...[
      q && btn(`Usar «${input.value.trim()}»`, () => usar(input.value.trim())),
      q && !plato(input.value) && btn("+ Guardar como plato nuevo", () => editarReceta({ nombre: input.value.trim() }, usar)),
      ...porCategorias(platos().filter((r) => limpio(r.nombre).includes(q)), (r) => btn(r.nombre, () => usar(r.nombre), "casilla")),
    ].filter(Boolean));
  };
  input.oninput = pintar;
  cerrar = ventana(titulo, [h("div", { className: "fila" }, input), h("div", { className: "fila" }, btn("+ Plato nuevo", () => editarReceta({}, usar)), actual && btn("Dejar vacío", () => usar(""))), res]);
  pintar();
}

// Editor de plato: un campo por ingrediente, con sugerencias de la compra.
function editarReceta(r = {}, despues) {
  const nombre = h("input", { placeholder: "Nombre del plato", value: r.nombre || "" });
  const categoria = h("select", {}, Object.entries(CATS).map(([value, c]) => h("option", { value }, `${c[0]} ${c[1]}`)));
  categoria.value = catDe(r);
  const notas = h("textarea", { rows: 3, placeholder: "Preparación o notas" });
  notas.value = r.notas || "";
  const campos = h("div", {});
  const catalogo = () => [...new Map(tabla("Articulos").filter((a) => !a.borrado).map((a) => [limpio(a.nombre), a.nombre])).values()];
  const campo = (valor = "") => {
    const i = h("input", { placeholder: "Ingrediente", value: valor, autocomplete: "off" });
    const sug = h("div", { className: "fila" });
    const sugerir = () => {
      const q = limpio(i.value);
      const s = q ? catalogo().filter((n) => limpio(n).includes(q) && limpio(n) !== q).slice(0, 5) : [];
      sug.replaceChildren(...s.map((n) => { const b = btn(n, () => { i.value = n; sug.replaceChildren(); }); b.onpointerdown = (e) => e.preventDefault(); return b; }));
    };
    i.oninput = sugerir;
    i.onblur = () => setTimeout(() => sug.replaceChildren(), 200);
    i.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); campo().focus(); } };
    const caja = h("div", {}, h("div", { className: "fila" }, i, btn("✕", () => caja.remove())), sug);
    campos.append(caja);
    return i;
  };
  String(r.ingredientes || "").split(/[\n,;]/).map((x) => x.trim()).filter(Boolean).forEach(campo);
  campo();
  ventana(r.id ? "Editar plato" : "Plato nuevo", [
    h("div", { className: "fila" }, nombre), h("div", { className: "fila" }, categoria), h("h3", {}, "Ingredientes"), campos,
    btn("+ Ingrediente", () => campo().focus()), h("div", { className: "fila" }, notas),
    r.id && btn("Borrar plato", () => { if (confirm("¿Borrar el plato?")) { document.querySelector("dialog:last-of-type").remove(); deleteRow("Recetas", r.id); } }),
  ].filter(Boolean), ["Guardar", (cerrar) => {
    const n = nombre.value.trim();
    if (!n) return alert("Falta el nombre.");
    // Se usa el nombre del catálogo (huevo = Huevos). Lo que no exista, se añade.
    const lista = [...campos.querySelectorAll("input")].map((i) => i.value.trim()).filter(Boolean).map((x) => {
      const a = tabla("Articulos").find((y) => !y.borrado && raiz(y.nombre) === raiz(x));
      if (a) return a.nombre;
      saveRow("Articulos", { nombre: x, icono: "", categoriaId: "otros", listaId: "compra", pendiente: false, usos: 0, borrado: false });
      return x;
    });
    saveRow("Recetas", { ...r, nombre: n, categoria: categoria.value, ingredientes: [...new Set(lista)].join("\n"), notas: notas.value.trim(), activo: true });
    cerrar();
    despues?.(n);
  }]);
}

const diaSemana = (fecha) => (new Date(fecha).getUTCDay() + 6) % 7;
const filaMenu = (semana, i) => tabla("Menu").find((m) => Number(m.semana) === semana && Number(m.dia) === i + 1);
const listaSemanas = () => [...new Set(tabla("Menu").map((m) => Number(m.semana)))].filter(Boolean).sort((a, b) => a - b);

// Creador de semanas: comida y cena de lunes a domingo.
function editarSemana(semana) {
  const borrador = DIAS.map((_, i) => ({ comida: filaMenu(semana, i)?.comida || "", cena: filaMenu(semana, i)?.cena || "" }));
  const hueco = (i, k, titulo) => {
    const b = btn("", () => elegirPlato(`${DIAS[i]} · ${titulo}`, borrador[i][k], (n) => { borrador[i][k] = n; pintar(); }), "hueco");
    const pintar = () => b.replaceChildren(h("small", {}, titulo), etiquetaPlato(borrador[i][k]));
    pintar();
    return b;
  };
  const existe = listaSemanas().includes(semana);
  ventana("Semana " + semana, [
    h("div", { className: "fila" }, btn("📋 Platos", verPlatos), btn("+ Plato", () => editarReceta())),
    ...DIAS.map((d, i) => h("div", {}, h("h3", {}, d), hueco(i, "comida", "Comida"), hueco(i, "cena", "Cena"))),
    ...(existe ? [btn("Borrar semana", () => { if (confirm("¿Borrar la semana " + semana + "?")) { document.querySelector("dialog:last-of-type").remove(); DIAS.forEach((_, i) => filaMenu(semana, i) && deleteRow("Menu", `${semana}|${i + 1}`)); } })] : []),
  ], ["Guardar", (cerrar) => { borrador.forEach((x, i) => saveRow("Menu", { semana, dia: i + 1, ...x })); semanaVista = semana; cerrar(); }]);
}

// Cambia un plato de un día de la semana en curso.
function cambiarPlato(fecha, k, titulo) {
  const m = menuDe(fecha);
  elegirPlato(titulo, m[k], (n) => formulario("¿Dónde guardarlo?", [["donde", "Aplicar a", [["dia", "Solo este día"], ["plantilla", "Siempre que toque esta semana"]]]], ({ donde }) => {
    const nuevo = { ...m, [k]: n };
    if (donde === "dia") return void saveRow("MenuCambios", { fecha, ...nuevo });
    saveRow("Menu", { semana: semanaDe(fecha) || 1, dia: diaSemana(fecha) + 1, [k]: n });
    if (tabla("MenuCambios").some((x) => x.fecha === fecha)) saveRow("MenuCambios", { fecha, [k]: n });
  }));
}

function verPlatos() {
  ventana("Platos guardados", porCategorias(platos(), (r) => btn(r.nombre, () => { document.querySelector("dialog:last-of-type").remove(); editarReceta(r); }, "casilla")).filter(Boolean), ["+ Nuevo", (cerrar) => { cerrar(); editarReceta(); }]);
}
function aLaCompra() {
  formulario("Ingredientes a la compra", [["dias", "¿Para cuándo?", [["1", "Hoy y mañana"], ["2", "3 días"], ["6", "7 días"], ["13", "2 semanas"]], "6"]], ({ dias }) => {
    const nuevos = ingredientes(today(), addDays(today(), Number(dias))).filter((i) => !i.yaPendiente);
    if (!nuevos.length) return "No hay ingredientes nuevos.";
    setTimeout(() => formulario("Desmarca lo que ya tengas", nuevos.map((i, n) => [String(n), i.nombre, "checkbox", true]),
      (v) => anadirIngredientes(nuevos.filter((_, n) => v[n]))));
  });
}

function pantallaMenu() {
  const semanas = listaSemanas(), actual = semanaDe(today());
  if (!semanas.includes(semanaVista)) semanaVista = actual;
  const lunes = monday(today());
  return [
    h("div", { className: "tira" }, btn("+", () => editarSemana((semanas.at(-1) || 0) + 1), "mas"),
      semanas.map((s) => btn(`Semana ${s}${s === actual ? " · ahora" : ""}`, () => { semanaVista = s; render(); }, s === semanaVista ? "on" : ""))),
    btn("🛒 Añadir ingredientes a la compra", aLaCompra, "a-compra"),
    !semanas.length && suave("Crea vuestra primera semana con el +."),
    semanaVista && btn(`✎ Editar semana ${semanaVista}`, () => editarSemana(semanaVista)),
    ...(semanaVista ? DIAS.map((d, i) => {
      const fecha = addDays(lunes, i), enCurso = semanaVista === actual;
      const m = enCurso ? menuDe(fecha) : filaMenu(semanaVista, i) || {};
      return card(enCurso ? `${d} ${Number(fecha.slice(8))}` : d, [["comida", "Comida"], ["cena", "Cena"]].map(([k, t]) => {
        const b = btn("", () => (enCurso ? cambiarPlato(fecha, k, `${d} · ${t}`) : editarSemana(semanaVista)), "hueco");
        b.append(h("small", {}, t), etiquetaPlato(m[k]));
        return b;
      }));
    }) : []),
  ];
}

// ---------- Notas ----------
// El texto se guarda con marcas: **negrita**, ~cursiva~, __subrayado__, "- [ ] " casilla y "- " punto.
const EMOJIS = "📝 📌 ⭐ ❤️ 🏠 🛒 🍽️ 🎂 🎁 🎄 ✈️ 🚗 🏖️ 👶 👧 🧸 🎒 🏫 💊 🩺 🐾 🔧 💡 🔑 📞 📅 ⏰ 💶 🧾 📦 🧹 🌱 🎵 🎬 📷 📚 ⚽ 🏃 🎨 ✅ ❗ ❓".split(" ");
const TIPOS = [["- [x] ", "x"], ["- [ ] ", "c"], ["- ", "p"]];

function formato(texto) {
  return String(texto).split(/(\*\*.+?\*\*|__.+?__|~.+?~)/).filter(Boolean).map((t) =>
    /^\*\*.+\*\*$/.test(t) ? h("b", {}, formato(t.slice(2, -2)))
      : /^__.+__$/.test(t) ? h("u", {}, formato(t.slice(2, -2))) : /^~.+~$/.test(t) ? h("i", {}, formato(t.slice(1, -1))) : document.createTextNode(t));
}
function lineaEditor(l) {
  const [marca, tipo] = TIPOS.find(([m]) => l.startsWith(m)) || ["", ""];
  const d = h("div", {}, l.length > marca.length ? formato(l.slice(marca.length)) : h("br", {}));
  if (tipo) d.dataset.t = tipo;
  return d;
}
const MARCAS = [["b", "**"], ["u", "__"], ["i", "~"]];
function trozos(nodo, f = {}) {
  if (nodo.nodeType === 3) return [{ ...f, texto: nodo.textContent.replace(/\u00a0/g, " ") }];
  const t = nodo.tagName, e = nodo.style || {}, g = { ...f };
  if (t === "B" || t === "STRONG" || /bold|[6-9]00/.test(e.fontWeight)) g.b = true;
  if (t === "I" || t === "EM" || e.fontStyle === "italic") g.i = true;
  if (t === "U" || /underline/.test(e.textDecoration)) g.u = true;
  return [...nodo.childNodes].flatMap((h) => trozos(h, g));
}
function marcar(lista, nivel = 0) {
  if (nivel === MARCAS.length) return lista.map((x) => x.texto).join("");
  const [clave, marca] = MARCAS[nivel];
  let salida = "";
  for (let i = 0, j; i < lista.length; i = j) {
    for (j = i + 1; j < lista.length && !!lista[j][clave] === !!lista[i][clave]; j++);
    const dentro = marcar(lista.slice(i, j), nivel + 1);
    salida += lista[i][clave] ? marca + dentro + marca : dentro;
  }
  return salida;
}
const aTexto = (nodo) => marcar(trozos(nodo).filter((x) => x.texto));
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

function editarNota(n = {}, despues) {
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
  let rango = null; // última selección dentro del texto (Android la pierde al tocar un botón)
  const recuperar = () => {
    const s = getSelection();
    if (document.activeElement === ed && s.rangeCount && ed.contains(s.anchorNode)) return;
    ed.focus();
    if (rango) { s.removeAllRanges(); s.addRange(rango); }
  };
  const seleccionadas = () => [...ed.children].filter((x) => x.tagName === "DIV" && rango?.intersectsNode(x));
  const tipo = (t) => {
    if (!linea()) document.execCommand("formatBlock", false, "div");
    const lineas = seleccionadas().length ? seleccionadas() : [linea()].filter(Boolean);
    const quitar = lineas.every((l) => l.dataset.t === t || (t === "c" && l.dataset.t === "x"));
    lineas.forEach((l) => { if (quitar) delete l.dataset.t; else l.dataset.t = t; });
  };
  const botones = [];
  const resaltar = () => botones.forEach(([b, activo]) => b.classList.toggle("on", !!activo()));
  const herramienta = (contenido, fn, activo) => {
    const b = btn(contenido, () => { recuperar(); fn(); resaltar(); });
    b.onpointerdown = b.onmousedown = (e) => e.preventDefault();
    botones.push([b, activo]);
    return b;
  };
  const formatoBtn = (contenido, orden) => herramienta(contenido, () => document.execCommand(orden), () => document.queryCommandState(orden));
  const barra = h("div", { className: "fila barra" },
    formatoBtn(h("b", {}, "N"), "bold"), formatoBtn(h("i", {}, "C"), "italic"), formatoBtn(h("u", {}, "S"), "underline"),
    herramienta("☑", () => tipo("c"), () => ["c", "x"].includes(linea()?.dataset.t)),
    herramienta("• ≡", () => tipo("p"), () => linea()?.dataset.t === "p"));
  const alSeleccionar = () => {
    const s = getSelection();
    if (!s.rangeCount || !ed.contains(s.anchorNode)) return;
    rango = s.getRangeAt(0).cloneRange();
    resaltar();
  };
  document.addEventListener("selectionchange", alSeleccionar);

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
  const salir = () => { document.removeEventListener("selectionchange", alSeleccionar); d.close(); d.remove(); despues?.(); };
  const cancelar = () => { if (JSON.stringify(valores()) === inicial || confirm("¿Descartar los cambios?")) salir(); };
  const guardar = () => {
    const ahora = tabla("Notas").find((x) => x.id === n.id);
    if (ahora && ahora.actualizada_en !== n.actualizada_en && !confirm("La nota ha cambiado en otro móvil. ¿Guardar la tuya encima?")) return;
    const v = valores();
    if (v.titulo || v.texto) saveRow("Notas", { ...n, ...v });
    salir();
  };
  d.addEventListener("cancel", (e) => { e.preventDefault(); cancelar(); });
  d.append(
    h("div", { className: "fila cabecera" }, btn("✕", cancelar), h("h2", {}, n.id ? "Editar nota" : "Nueva nota"), btn("Guardar", guardar, "primary")),
    h("div", { className: "fila" }, boton, titulo), rejilla, h("div", { className: "fila" }, subtitulo), barra, ed,
    h("div", { className: "pie" }, h("label", {}, fijada, "Fijar arriba"),
    ...(n.id ? [btn("Borrar nota", () => { if (confirm("¿Borrar la nota?")) { despues = null; salir(); deleteRow("Notas", n.id); } }, "borrar")] : [])));
  document.body.append(d);
  d.showModal();
}

function verNota(id) {
  const d = h("dialog", { className: "nota" });
  const cerrar = () => { d.close(); d.remove(); };
  const pintar = () => {
    const n = tabla("Notas").find((x) => x.id === id);
    if (!n) return cerrar();
    const lineas = String(n.texto || "").split("\n");
    d.replaceChildren(...[
      h("div", { className: "fila cabecera" }, btn("✕", cerrar), h("h2", {}), btn("Editar", () => { cerrar(); editarNota(n, () => verNota(id)); }, "primary")),
      h("div", { className: "titulo-nota" }, h("span", {}, n.icono || "📝"), h("div", {}, h("h1", {}, n.titulo || "Sin título"), n.subtitulo && suave(n.subtitulo))),
      h("div", { className: "lectura" }, lineas.map((l, i) => CASILLA.test(l)
        ? h("button", { type: "button", className: "casilla" + (l.startsWith("- [x]") ? " hecha" : ""), onclick: () => { alternarCasilla(id, i); pintar(); } }, l.startsWith("- [x]") ? "☑ " : "☐ ", formato(l.replace(CASILLA, "")))
        : h("p", {}, l.startsWith("- ") ? ["• ", formato(l.slice(2))] : l ? formato(l) : h("br", {})))),
      h("div", { className: "fila" },
        lineas.some((l) => l.startsWith("- [x]")) && btn("Marcadas al final", () => { marcadasAlFinal(id); pintar(); }),
        btn("Copiar", () => navigator.clipboard.writeText(String(n.texto || "").replace(/\*\*|__|~/g, "")).then(() => alert("Texto copiado.")))),
    ].filter(Boolean));
  };
  d.addEventListener("cancel", cerrar);
  document.body.append(d);
  pintar();
  d.showModal();
}
function pantallaNotas() {
  const notas = [...tabla("Notas")].sort((a, b) => b.fijada - a.fijada || String(b.actualizada_en).localeCompare(a.actualizada_en));
  return [btn("+ Nota", () => editarNota(), "primary"), ...notas.map((n) => {
    const t = h("div", { className: "card titulo-nota", onclick: () => verNota(n.id) }, h("span", {}, n.icono || "📝"),
      h("div", {}, h("h1", {}, n.titulo || "Sin título"), n.subtitulo && suave(n.subtitulo)), n.fijada && h("small", {}, "📌"));
    return t;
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
    [campo, "Importe (€)", "text", x[campo]],
    !cuenta && ["objetivo", "Objetivo (€, opcional)", "text", x.objetivo], !cuenta && ["fecha_objetivo", "Fecha objetivo", "date", x.fecha_objetivo], !cuenta && ["origen", "Dónde está el dinero", "text", x.origen]].filter(Boolean),
    (v) => {
      const n = importe(v[campo]);
      if (!v.nombre || !Number.isFinite(n)) return alert("Revisa el nombre y el importe.");
      guardarDinero({ tabla: tablaNombre, row: { ...x, ...v, [campo]: String(n), id: x.id || newId(), actualizado_en: new Date().toISOString() } });
    },
    x.id && (() => guardarDinero({ tabla: tablaNombre, borrar: x.id })));
}
const guardarDinero = (op) => intentar(async () => { privado.cuentas = await secure("saveCuentas", { ops: [op] }); });
function actualizarSaldos(cuentas) {
  formulario("Actualizar saldos", cuentas.map((c) => [c.id, c.nombre, "text", String(c.saldo).replace(".", ",")]), (v) => {
    if (cuentas.some((c) => !Number.isFinite(importe(v[c.id])))) return "Revisa los importes.";
    const ahora = new Date().toISOString();
    intentar(async () => { privado.cuentas = await secure("saveCuentas", { ops: cuentas.map((c) => ({ tabla: "Cuentas", row: { id: c.id, saldo: String(importe(v[c.id])), actualizado_en: ahora } })) }); });
  });
}
function pantallaCuentas() {
  const d = privado.cuentas;
  if (!d) { cargar("cuentas"); return [suave("Cargando…")]; }
  if (d.error) return fallo("cuentas", d.error);
  const num = (v) => importe(v) || 0;
  const euros = (n) => n.toLocaleString("es-ES", { style: "currency", currency: "EUR" });
  const suma = (l, campo, f = () => true) => l.filter(f).reduce((t, x) => t + num(x[campo]), 0);
  const total = suma(d.Cuentas, "saldo"), reservado = suma(d.Apartados, "cantidad"), ahorro = suma(d.Cuentas, "saldo", (c) => c.tipo === "ahorro");
  const fecha = d.Cuentas.map((c) => c.actualizado_en).filter(Boolean).sort().at(-1);
  const historial = [...(d.historial || [])].sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 12);
  const tope = Math.max(1, ...historial.map((f) => num(f.total)));
  return [card("Disponible", h("h1", {}, euros(total - reservado)), suave(`Total ${euros(total)} · Reservado ${euros(reservado)}`),
      suave(`Liquidez ${euros(total - ahorro)} · Ahorro ${euros(ahorro)} · Ahorro libre ${euros(ahorro - reservado)}`),
      fecha && suave("Actualizado el " + new Date(fecha).toLocaleDateString("es-ES")),
      d.Cuentas.length && btn("Actualizar saldos", () => actualizarSaldos(d.Cuentas), "primary")),
    card("Cuentas", d.Cuentas.map((c) => btn(`${c.nombre}: ${euros(num(c.saldo))}`, () => editarDinero("Cuentas", c), "casilla")), btn("+ Cuenta", () => editarDinero("Cuentas"))),
    card("Apartados y huchas", d.Apartados.map((a) => [btn(`${a.nombre}: ${euros(num(a.cantidad))}${num(a.objetivo) ? " de " + euros(num(a.objetivo)) : ""}${a.fecha_objetivo ? " · " + a.fecha_objetivo.split("-").reverse().join("/") : ""}${a.origen ? " · " + a.origen : ""}`, () => editarDinero("Apartados", a), "casilla"),
      num(a.objetivo) > 0 && h("progress", { max: num(a.objetivo), value: num(a.cantidad) })]), btn("+ Apartado", () => editarDinero("Apartados"))),
    historial.length && card("Evolución", historial.map((f) => [suave(`${fmt(f.fecha, { day: "numeric", month: "short", year: "numeric" })}: ${euros(num(f.total))}`), h("progress", { max: tope, value: Math.max(0, num(f.total)) })]))];
}
const refrescarDocs = (accion, datos) => intentar(async () => { await secure(accion, datos); delete privado.docs; });
async function reducir(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 1e6) return file;
  const img = await createImageBitmap(file), k = Math.min(1, 2000 / Math.max(img.width, img.height));
  const c = h("canvas", { width: img.width * k, height: img.height * k });
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.85));
  return new File([blob], file.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" });
}
async function subir(folderId, original) {
  if (!original) return;
  const file = await reducir(original);
  if (file.size > 8e6) return alert("Pesa más de 8 MB. Súbelo desde Drive.");
  const r = new FileReader();
  r.onload = () => { say("Subiendo…"); refrescarDocs("upload", { folderId, name: file.name, mime: file.type, data: r.result.split(",")[1] }); };
  r.readAsDataURL(file);
}
function verImagen(f) {
  intentar(async () => {
    say("Abriendo…");
    const x = await secure("getFile", { id: f.id });
    const d = h("dialog", { className: "nota" });
    const cerrar = () => { d.close(); d.remove(); };
    d.addEventListener("cancel", cerrar);
    d.append(btn("✕ Cerrar", cerrar), h("img", { src: `data:${x.mime};base64,${x.data}`, alt: x.name, className: "visor" }));
    document.body.append(d); d.showModal();
  });
}
function editarArchivo(f, carpeta) {
  formulario("Archivo", [["name", "Nombre", "text", f.name], ["folderId", "Carpeta", privado.docs.map((c) => [c.id, c.name]), carpeta.id]],
    (v) => { refrescarDocs("editFile", { id: f.id, name: v.name, folderId: v.folderId === carpeta.id ? "" : v.folderId }); },
    () => refrescarDocs("deleteFile", { id: f.id }));
}
function editarCarpeta(c) {
  formulario("Carpeta", [["name", "Nombre", "text", c.name]], (v) => { refrescarDocs("editFolder", { id: c.id, name: v.name }); },
    () => refrescarDocs("editFolder", { id: c.id, borrar: true }));
}
function pantallaDocs() {
  const d = privado.docs;
  if (!d) { cargar("docs"); return [suave("Cargando…")]; }
  if (d.error) return fallo("docs", d.error);
  return [btn("+ Carpeta", () => { const name = prompt("Nombre de la carpeta"); if (name) refrescarDocs("newFolder", { name }); }, "primary"),
    ...d.map((c) => card(c.name, c.files.map((f) => h("div", { className: "fila" },
      f.mime.startsWith("image/") ? btn(f.name, () => verImagen(f), "casilla") : h("a", { href: `https://drive.google.com/file/d/${f.id}/view`, target: "_blank", rel: "noopener" }, f.name),
      btn("✎", () => editarArchivo(f, c)))),
      h("input", { type: "file", onchange: (e) => subir(c.id, e.target.files[0]) }),
      btn("Editar carpeta", () => editarCarpeta(c))))];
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
      bloque("Compra", r.compra.map((a) => ficha(a))),
      bloque("Agenda", r.agenda.map((e) => editable(row(e, e.start.slice(0, 10)), e))),
      bloque("Recetas", r.recetas.map((x) => btn(x.nombre, () => editarReceta(x)))),
      bloque("Notas", r.notas.map((n) => btn(n.titulo || "Sin título", () => verNota(n.id)))),
      consulta && !Object.values(r).some((x) => x.length) && suave("Sin resultados."),
    ].filter(Boolean));
  };
  const input = h("input", { type: "search", placeholder: "Buscar en la app…", value: consulta, oninput: (e) => { consulta = e.target.value; pintar(); } });
  pintar();
  return [h("div", { className: "fila" }, input), res];
}

// ---------- Configuración ----------
const VERSION = 18;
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
