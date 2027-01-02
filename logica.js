// Reglas de la app, sin pantallas. Usa la copia local (compra) y saveRow de app.js.
const tabla = (t) => compra?.[t] ?? [];
const limpio = (s) => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const raiz = (t) => limpio(t).split(" ").map((p) => p.replace(/(es|s)$/, "")).join(" ");
const porOrden = (a, b) => a.orden - b.orden;

// ---------- Lista de la compra ----------
const articulos = (lista) => tabla("Articulos").filter((a) => a.listaId === lista && !a.borrado);

// Pendientes agrupados en el orden de los pasillos.
function pendientes(lista = "compra") {
  const items = articulos(lista).filter((a) => a.pendiente);
  return [...tabla("Categorias")].sort(porOrden)
    .map((c) => ({ ...c, items: items.filter((a) => a.categoriaId === c.id) }))
    .filter((c) => c.items.length);
}

const recientes = (lista = "compra") => articulos(lista).filter((a) => !a.pendiente && a.usado_en)
  .sort((a, b) => b.usos - a.usos || String(b.usado_en).localeCompare(a.usado_en));

// Apunta o tacha. Devuelve una función para deshacer.
function alternar(id) {
  const a = tabla("Articulos").find((x) => x.id === id);
  if (!a) return () => {};
  const antes = { id, pendiente: a.pendiente, usos: a.usos || 0, usado_en: a.usado_en || "" };
  saveRow("Articulos", a.pendiente
    ? { id, pendiente: false, usos: antes.usos + 1, usado_en: new Date().toISOString() }
    : { id, pendiente: true });
  return () => saveRow("Articulos", antes);
}

// Si ya existe se reactiva; si no, se crea en "Otros".
// Devuelve el id si es un producto nuevo que ha ido a "Otros".
function anadir(nombre, lista = "compra") {
  
  const a = articulos(lista).find((x) => raiz(x.nombre) === raiz(nombre));
  if (a) { if (!a.pendiente) alternar(a.id); return; }
  const igual = tabla("Articulos").find((x) => !x.borrado && limpio(x.nombre) === limpio(nombre));
  const id = newId();
  saveRow("Articulos", { id, nombre: nombre.trim(), icono: "", categoriaId: igual?.categoriaId || "otros", listaId: lista, pendiente: true, usos: 0, borrado: false });
  return igual ? null : id;
}

// ---------- Menú ----------
// En la pestaña Menu: semana 1, 2, 3… y día 1 (lunes) a 7 (domingo).
function semanaDe(fecha) {
  const semanas = [...new Set(tabla("Menu").map((m) => Number(m.semana)))].filter(Boolean).sort((a, b) => a - b);
  if (!semanas.length) return null;
  const inicio = tabla("Ajustes").find((x) => x.clave === "menu_inicio_ciclo")?.valor || "2027-01-04";
  const n = Math.round((Date.parse(monday(fecha)) - Date.parse(monday(inicio))) / (7 * 864e5));
  return semanas[((n % semanas.length) + semanas.length) % semanas.length];
}

// Plantilla de la semana que toca, con los cambios de esa fecha por encima.
function menuDe(fecha) {
  const semana = semanaDe(fecha);
  const dia = ((new Date(fecha).getUTCDay() + 6) % 7) + 1;
  const base = tabla("Menu").find((m) => Number(m.semana) === semana && Number(m.dia) === dia);
  const cambio = tabla("MenuCambios").find((m) => m.fecha === fecha);
  return { comida: cambio?.comida || base?.comida || "", cena: cambio?.cena || base?.cena || "" };
}

// Ingredientes (separados por comas en Recetas) de los platos entre dos fechas.
function ingredientes(desde, hasta, lista = "compra") {
  const total = new Map();
  for (let d = desde; d <= hasta; d = addDays(d, 1)) {
    for (const plato of Object.values(menuDe(d))) {
      const receta = tabla("Recetas").find((r) => plato && limpio(r.nombre) === limpio(plato));
      for (const i of String(receta?.ingredientes || "").split(/[\n,;]/).map((x) => x.trim()).filter(Boolean)) {
        const k = limpio(i);
        total.set(k, { nombre: i, veces: (total.get(k)?.veces || 0) + 1 });
      }
    }
  }
  return [...total].map(([k, v]) => ({ ...v, yaPendiente: articulos(lista).some((a) => a.pendiente && limpio(a.nombre) === k) }));
}

// ---------- Buscador ----------
// No incluye Cuentas ni Documentos: van protegidos con PIN.
function buscar(texto) {
  const q = limpio(texto);
  if (!q) return { compra: [], agenda: [], recetas: [], notas: [] };
  const hay = (...v) => v.some((x) => limpio(x).includes(q));
  return {
    compra: tabla("Articulos").filter((a) => !a.borrado && hay(a.nombre, a.nota)),
    agenda: (data?.events ?? []).filter((e) => hay(e.title, e.location)),
    recetas: tabla("Recetas").filter((r) => hay(r.nombre, r.ingredientes)),
    notas: tabla("Notas").filter((n) => hay(n.titulo, n.subtitulo, n.texto)),
  };
}

// Añade a la compra los ingredientes elegidos (los que no estaban ya pendientes).
const anadirIngredientes = (elegidos, lista = "compra") => elegidos.forEach((i) => anadir(i.nombre, lista));

// ---------- Notas: casillas guardadas como "- [ ]" dentro del texto ----------
const CASILLA = /^- \[( |x)\] ?/;
const guardarTexto = (id, lineas) => saveRow("Notas", { id, texto: lineas.join("\n") });
const lineasDe = (id) => String(tabla("Notas").find((n) => n.id === id)?.texto ?? "").split("\n");

function alternarCasilla(id, n) {
  const l = lineasDe(id);
  if (!CASILLA.test(l[n])) return;
  l[n] = l[n].replace(CASILLA, (_, x) => `- [${x === "x" ? " " : "x"}] `);
  guardarTexto(id, l);
}

const anadirCasilla = (id, texto = "") => guardarTexto(id, [...lineasDe(id).filter((x, i, l) => x || i < l.length - 1), `- [ ] ${texto}`]);

// Las marcadas pasan al final, sin cambiar el orden del resto.
function marcadasAlFinal(id) {
  const l = lineasDe(id);
  const hecha = (x) => x.startsWith("- [x]");
  guardarTexto(id, [...l.filter((x) => !hecha(x)), ...l.filter(hecha)]);
}
