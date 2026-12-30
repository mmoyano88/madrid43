/**
 * Madrid43 - servidor (Apps Script). Paso 1: acceso y estructura de hojas.
 * Propiedades de la secuencia de comandos necesarias:
 *   CLIENT_SECRET   secreto del cliente OAuth
 *   ALLOWED_EMAILS  los dos correos, separados por coma
 */
const CLIENT_ID = '101841005683-7kuvabg8udpdgqncqqd2chjm01tt39b6.apps.googleusercontent.com';

/** Ejecutar una vez desde el editor para conceder permisos al script. */
function autorizar() {
  UrlFetchApp.fetch('https://www.googleapis.com/discovery/v1/apis', { muteHttpExceptions: true });
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const p = props_();
  Logger.log('Hoja vinculada: ' + (ss ? ss.getName() : 'FALTA'));
  Logger.log('CLIENT_SECRET: ' + (p.getProperty('CLIENT_SECRET') ? 'ok' : 'FALTA'));
  Logger.log('ALLOWED_EMAILS: ' + (p.getProperty('ALLOWED_EMAILS') || 'FALTA'));
}

/** Crea las pestañas iniciales sin borrar ni sobrescribir datos existentes. */
function crearHojas() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Este script no está vinculado a ninguna hoja de cálculo.');

  const definiciones = [
    { nombre: 'Notas', cabeceras: ['id', 'icono', 'titulo', 'subtitulo', 'texto', 'creada_en', 'actualizada_en'] },
    { nombre: 'Listas', cabeceras: ['id', 'nombre', 'orden'] },
    { nombre: 'Categorias', cabeceras: ['id', 'nombre', 'icono', 'orden'] },
    { nombre: 'Articulos', cabeceras: ['id', 'nombre', 'icono', 'categoriaId', 'listaId', 'pendiente', 'usado_en'] },
    { nombre: 'Menu', cabeceras: ['semana', 'dia', 'comida', 'cena'] },
    { nombre: 'MenuCambios', cabeceras: ['fecha', 'comida', 'cena'] },
    { nombre: 'Cuentas', cabeceras: ['id', 'nombre', 'tipo', 'saldo', 'actualizado_en', 'orden'] },
    { nombre: 'Apartados', cabeceras: ['id', 'nombre', 'cantidad', 'actualizado_en', 'orden'] },
    { nombre: 'Ajustes', cabeceras: ['clave', 'valor'] }
  ];

  definiciones.forEach(function (def) {
    let hoja = ss.getSheetByName(def.nombre);
    const esNueva = !hoja;
    if (esNueva) {
      hoja = ss.insertSheet(def.nombre);
    }
    if (hoja.getLastRow() === 0) {
      const rango = hoja.getRange(1, 1, 1, def.cabeceras.length);
      rango.setValues([def.cabeceras]).setFontWeight('bold');
      hoja.setFrozenRows(1);
    }
    Logger.log(def.nombre + ': ' + (esNueva ? 'creada' : 'ya existía (sin cambios)'));
  });

  const hojaCategorias = ss.getSheetByName('Categorias');
  if (hojaCategorias && hojaCategorias.getLastRow() === 1) {
    const categorias = [
      ['frutas-verduras', 'Frutas y verduras', '', 1],
      ['carniceria-aves', 'Carnicería y aves', '', 2],
      ['pescaderia', 'Pescadería', '', 3],
      ['lacteos-huevos', 'Lácteos y huevos', '', 4],
      ['panaderia-bolleria', 'Panadería y bollería', '', 5],
      ['charcuteria-quesos', 'Charcutería y quesos', '', 6],
      ['despensa', 'Despensa y conservas', '', 7],
      ['bebidas', 'Bebidas', '', 8],
      ['congelados', 'Congelados', '', 9],
      ['limpieza', 'Limpieza y hogar', '', 10],
      ['higiene', 'Higiene y cuidado personal', '', 11],
      ['farmacia', 'Farmacia', '', 12],
      ['mascotas', 'Mascotas', '', 13],
      ['otros', 'Otros', '', 14]
    ];
    hojaCategorias.getRange(2, 1, categorias.length, 4).setValues(categorias);
    Logger.log('Categorias: rellenadas ' + categorias.length + ' categorías iniciales.');
  } else {
    Logger.log('Categorias: ya tenía datos (sin cambios).');
  }
}

function doGet() { return json_({ ok: true, service: 'madrid43' }); }

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return json_({ ok: false, error: 'Petición vacía.' });
    }
    const req = JSON.parse(e.postData.contents);
    if (req.action === 'login') return json_({ ok: true, data: login_(req.code) });
    const email = sessionEmail_(req.session);
    if (!email) return json_({ ok: false, auth: true, error: 'Inicia sesión de nuevo.' });
    if (req.action === 'logout') {
      props_().deleteProperty('S_' + hash_(req.session));
      return json_({ ok: true });
    }
    if (req.action === 'calendars') return json_({ ok: true, data: calendars_(email) });
    return json_({ ok: false, error: 'Acción no reconocida.' });
  } catch (err) {
    return json_({ ok: false, auth: err.message === 'REAUTH', error: err.message === 'REAUTH' ? 'Inicia sesión de nuevo.' : err.message });
  }
}

function login_(code) {
  if (!code) throw new Error('Falta el código de Google.');
  const t = token_({ code: code, redirect_uri: 'postmessage', grant_type: 'authorization_code' });
  if (!t.id_token) throw new Error('Google no ha devuelto la identidad.');
  // El id_token llega directamente de Google por HTTPS.
  let b = t.id_token.split('.')[1];
  b += '==='.slice((b.length + 3) % 4);
  const id = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(b)).getDataAsString('UTF-8'));
  const email = String(id.email || '').toLowerCase();
  if (id.aud !== CLIENT_ID || id.email_verified !== true || !allowed_(email)) {
    throw new Error('Esta cuenta no está autorizada.');
  }
  const scopes = String(t.scope || '').split(/\s+/);
  const tieneCalendarios =
    scopes.indexOf('https://www.googleapis.com/auth/calendar.events') !== -1 &&
    scopes.indexOf('https://www.googleapis.com/auth/calendar.calendarlist.readonly') !== -1;
  const refresh = t.refresh_token || props_().getProperty('R_' + email);
  if (!refresh || !tieneCalendarios) {
    if (t.access_token) {
      UrlFetchApp.fetch('https://oauth2.googleapis.com/revoke', { method: 'post', payload: { token: t.access_token }, muteHttpExceptions: true });
    }
    throw new Error('Vuelve a pulsar Entrar y marca todos los permisos.');
  }
  props_().setProperty('R_' + email, refresh);
  CacheService.getScriptCache().put('A_' + email, t.access_token, 3000);
  const session = Utilities.getUuid() + Utilities.getUuid();
  props_().setProperty('S_' + hash_(session), email);
  return { session: session, email: email };
}

function token_(data) {
  const secret = props_().getProperty('CLIENT_SECRET');
  if (!secret) throw new Error('Falta configurar CLIENT_SECRET.');
  data.client_id = CLIENT_ID;
  data.client_secret = secret;
  const r = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', { method: 'post', payload: data, muteHttpExceptions: true });
  const out = JSON.parse(r.getContentText());
  if (out.error === 'invalid_grant' && data.grant_type === 'refresh_token') throw new Error('REAUTH');
  if (out.error) throw new Error('Google: ' + (out.error_description || out.error));
  return out;
}

/** Permiso temporal del usuario para llamar a sus APIs. */
function accessToken_(email) {
  const cache = CacheService.getScriptCache();
  let a = cache.get('A_' + email);
  if (a) return a;
  const refresh = props_().getProperty('R_' + email);
  if (!refresh) throw new Error('REAUTH');
  try {
    a = token_({ refresh_token: refresh, grant_type: 'refresh_token' }).access_token;
  } catch (err) {
    if (err.message === 'REAUTH') props_().deleteProperty('R_' + email);
    throw err;
  }
  cache.put('A_' + email, a, 3000);
  return a;
}

function calendars_(email) {
  const r = UrlFetchApp.fetch('https://www.googleapis.com/calendar/v3/users/me/calendarList', {
    headers: { Authorization: 'Bearer ' + accessToken_(email) }, muteHttpExceptions: true
  });
  const out = JSON.parse(r.getContentText());
  if (out.error) throw new Error('Calendar: ' + out.error.message);
  return (out.items || []).map(function (c) {
    return { id: c.id, name: c.summaryOverride || c.summary, color: c.backgroundColor };
  });
}

function sessionEmail_(session) {
  if (!session) return '';
  const email = props_().getProperty('S_' + hash_(session));
  return email && allowed_(email) ? email : '';
}
function allowed_(email) {
  if (!email) return false;
  return (props_().getProperty('ALLOWED_EMAILS') || '').toLowerCase().split(',')
    .map(function (s) { return s.trim(); }).indexOf(email) !== -1;
}
function hash_(s) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s)));
}
function props_() { return PropertiesService.getScriptProperties(); }
function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}