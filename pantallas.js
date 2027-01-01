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
    cerrar(); guardar(r);
  };
  d.append(f); document.body.append(d); d.showModal();
}

// ---------- Agenda: crear y editar en Familia ----------
function editarEvento(e) {
  const dia = e ? e.start.slice(0, 10) : selected;
  formulario(e ? "Editar evento" : "Nuevo evento", [
    ["title", "Título", "text", e?.title], ["dia", "Día", "date", dia], ["todo", "Todo el día", "checkbox", e?.allDay],
    ["de", "Desde", "time", e && !e.allDay ? e.start.slice(11, 16) : "10:00"],
    ["a", "Hasta", "time", e && !e.allDay ? e.end.slice(11, 16) : "11:00"],
    ["location", "Lugar", "text", e?.location],
  ], (r) => {
    if (!r.title || !r.dia) return say("Faltan el título o el día.");
    // Si no cambia el día de un evento de varios días, se respeta su final.
    const finDia = e && r.dia === dia ? e.end.slice(0, 10) : null;
    saveEvent({ id: e?.id, title: r.title, location: r.location, description: e?.description || "", allDay: r.todo,
      start: r.todo ? r.dia : `${r.dia}T${r.de}:00`,
      end: r.todo ? (e?.allDay && finDia ? finDia : addDays(r.dia, 1)) : `${finDia && !e.allDay ? finDia : r.dia}T${r.a}:00` });
  }, e && (() => deleteEvent(e.id)));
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
  const input = h("input", { placeholder: "Añadir producto…", value: borrador, oninput: (e) => (borrador = e.target.value) });
  input.setAttribute("list", "productos");
  const form = h("form", { className: "fila" }, input, h("button", { className: "primary" }, "Añadir"),
    h("datalist", { id: "productos" }, articulos(listaActual).map((a) => h("option", { value: a.nombre }))));
  form.onsubmit = (e) => { e.preventDefault(); const n = input.value.trim(); borrador = "";
    const nuevo = n && anadir(n, listaActual);
    if (nuevo) aviso(n + " está en Otros", () => editarArticulo(tabla("Articulos").find((a) => a.id === nuevo)), "Cambiar");
  };
  const lista = pendientes(listaActual), usados = recientes(listaActual).slice(0, 12);
  const todos = articulos(listaActual);
  const listas = [...tabla("Listas")].sort(porOrden);
  return [h("div", { className: "fila" },
      chips(listas.map((l) => [l.id, l.nombre]), listaActual, (id) => { listaActual = id; render(); }, (id) => editarLista(listas.find((l) => l.id === id))),
      btn("+ Lista", () => editarLista())), form,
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
function editarNota(n = {}) {
  formulario("Nota", [["icono", "Emoji", "text", n.icono || "📝"], ["titulo", "Título", "text", n.titulo],
    ["texto", "Texto", "area", n.texto], ["fijada", "Fijar arriba", "checkbox", n.fijada]],
    (v) => saveRow("Notas", { ...n, ...v }), n.id && (() => deleteRow("Notas", n.id)));
}
function pantallaNotas() {
  const notas = [...tabla("Notas")].sort((a, b) => b.fijada - a.fijada);
  return [btn("+ Nota", () => editarNota(), "primary"), ...notas.map((n) => card(`${n.icono || "📝"} ${n.titulo || "Sin título"}`,
    String(n.texto || "").split("\n").map((l, i) => CASILLA.test(l)
      ? btn((l.startsWith("- [x]") ? "☑ " : "☐ ") + l.replace(CASILLA, ""), () => alternarCasilla(n.id, i), "casilla")
      : h("p", {}, l)),
    h("div", { className: "fila" }, btn("+ Casilla", () => { const t = prompt("Texto de la casilla"); if (t) anadirCasilla(n.id, t); }), btn("Editar", () => editarNota(n)))))];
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
const cargar = (accion) => intentar(async () => { privado[accion] = await secure(accion); });
function editarDinero(tablaNombre, x = {}) {
  const cuenta = tablaNombre === "Cuentas", campo = cuenta ? "saldo" : "cantidad";
  formulario(cuenta ? "Cuenta" : "Apartado", [["nombre", "Nombre", "text", x.nombre],
    cuenta && ["tipo", "Tipo", [["corriente", "Corriente"], ["ahorro", "Ahorro"], ["efectivo", "Efectivo"]], x.tipo || "corriente"],
    [campo, "Importe (€)", "text", x[campo]]].filter(Boolean),
    (v) => guardarDinero({ tabla: tablaNombre, row: { ...x, ...v, id: x.id || newId(), actualizado_en: new Date().toISOString() } }),
    x.id && (() => guardarDinero({ tabla: tablaNombre, borrar: x.id })));
}
const guardarDinero = (op) => intentar(async () => { privado.cuentas = await secure("saveCuentas", { ops: [op] }); });
function pantallaCuentas() {
  const d = privado.cuentas;
  if (!d) { cargar("cuentas"); return [suave("Cargando…")]; }
  const num = (v) => Number(String(v).replace(",", ".")) || 0;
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
  return [btn("+ Carpeta", () => { const name = prompt("Nombre de la carpeta"); if (name) intentar(async () => { await secure("newFolder", { name }); delete privado.docs; }); }, "primary"),
    ...d.map((c) => card(c.name, c.files.map((f) => h("div", { className: "fila" },
      h("a", { href: `https://drive.google.com/file/d/${f.id}/view`, target: "_blank", rel: "noopener" }, f.name),
      btn("✕", () => confirm("¿Borrar " + f.name + "?") && intentar(async () => { await secure("deleteFile", { id: f.id }); delete privado.docs; })))),
      h("input", { type: "file", onclick: () => (eligiendo = true), onchange: (e) => { eligiendo = false; subir(c.id, e.target.files[0]); } })))];
}

function pintarModulo(mod) {
  const protegido = mod === "cuentas" || mod === "docs";
  if (protegido && !pinToken) privado = {};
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
const VERSION = 10;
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
