/**
 * ============================================================================
 *  DASHBOARD EJECUTIVO DE INTELIGENCIA COMERCIAL 2026 · API REST (Code.gs)
 * ============================================================================
 *  Arquitectura Puente para GitHub + Vercel:
 *   - Expone endpoints JSON mediante doGet(e) y doPost(e) compatibles con CORS
 *     (usando text/plain en POST para evitar bloqueos preflight del navegador).
 *   - Conserva 100% intacta toda la lógica comercial:
 *       * Lectura masiva en memoria (1 sola llamada getValues() por pestaña).
 *       * Ingreso Financiero VIVA en filas 'CREDIT': AH - (S + W).
 *       * Clasificación Modalidad AB: CASH, CREDIT BNH (<12m) y CREDIT.
 *       * Gestión persistente de Metas_2026 y Metas_Regiones_2026 (LockService).
 * ============================================================================
 */

/* ----------------------- PARÁMETROS CONFIGURABLES ------------------------ */
const CFG = {
  // Déjalo vacío ('') si este script vive dentro del propio Google Sheet
  // (Extensiones > Apps Script). Si es un script suelto, pega aquí el ID.
  SPREADSHEET_ID: '',

  // Opcional: Si escribes una clave aquí, debes poner la misma en config.js (API_TOKEN)
  API_TOKEN: '',

  HOJA_VENTAS: 'Sales',
  HOJA_VENDEDORES: 'Vendors',
  HOJA_MASTER: 'sales master',
  HOJA_METAS: 'Metas_2026',
  HOJA_METAS_REGIONES: 'Metas_Regiones_2026',
  HOJA_CONFIG: 'Config',
  HOJA_ESTACIONALIDAD: 'Estacionalidad',
  HOJA_PLAN_CONFIG: 'Planificacion_Config',
  HOJA_STOCK_EQUIPOS: 'Stock_Equipos',

  // Valores a excluir de la 1ª columna 'Linea' (Columna L / M de Modelo en Sales)
  LINEAS_EXCLUIDAS: ['OTHERS', 'OTHER', 'PRINTER', 'PRINTERS'],

  // Columnas en la pestaña 'Vendors' para el portal de vendedores (/vendedores)
  COL_NOMBRE_VENDORS:  1, // Columna B (índice 1 en base cero: Nombre y Apellido en 'Vendors')
  COL_USUARIO_VENDORS: 4, // Columna E (índice 4 en base cero: Usuario generado)
  COL_CLAVE_VENDORS:   5, // Columna F (índice 5 en base cero: Clave alfanumérica de 8 caracteres)
  LONGITUD_CLAVE_VEND: 8, // 8 dígitos alfanuméricos

  ANIO_META: 2026,
  META_GLOBAL_DEFECTO: 5000000,

  PESO_ESTACIONALIDAD: 0.70,
  PESO_HIST_VENDEDOR: 0.75,
  DIAS_VENDEDOR_ACTIVO: 240,
  REDONDEO_META: 100,

  CACHE_SEG: 600
};

const MESES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

const MAPA_MESES = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6,
  julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12
};

// Catálogo oficial de las 6 regiones comerciales y sus estados (sin Dependencias Federales)
const REGIONES_OFICIALES_VE = [
  { region: 'Centro', estados: ['aragua', 'distrito capital', 'dtto capital', 'dtto. capital', 'distrito federal', 'caracas', 'dc', 'd.c.', 'd.c', 'guarico', 'carabobo', 'miranda', 'vargas', 'la guaira'] },
  { region: 'Centro Occidente', estados: ['cojedes', 'falcon', 'trujillo', 'lara', 'portuguesa', 'yaracuy'] },
  { region: 'Zulia', estados: ['zulia'] },
  { region: 'Oriente Sur', estados: ['bolivar', 'delta amacuro', 'delta', 'monagas', 'amazonas'] },
  { region: 'Oriente Norte', estados: ['anzoategui', 'nueva esparta', 'margarita', 'sucre'] },
  { region: 'Banned Zone', estados: ['apure', 'barinas', 'merida', 'tachira'] }
];

/* ========================================================================= */
/* SERVIDOR API REST PARA VERCEL (doGet y doPost)                            */
/* ========================================================================= */

/** Envuelve cualquier objeto JavaScript en una respuesta JSON compatible con CORS. */
function respuestaJSON_(objeto) {
  return ContentService
    .createTextOutput(JSON.stringify(objeto))
    .setMimeType(ContentService.MimeType.JSON);
}

/** Verifica el token opcional si CFG.API_TOKEN está configurado. */
function validarToken_(tokenRecibido) {
  if (!CFG.API_TOKEN) return true;
  return String(tokenRecibido || '') === String(CFG.API_TOKEN);
}

/**
 * Atiende peticiones GET desde Vercel o pruebas directas en el navegador.
 */
function doGet(e) {
  try {
    const params = (e && e.parameter) ? e.parameter : {};
    if (!validarToken_(params.token)) {
      return respuestaJSON_({ ok: false, error: 'Token de API inválido.' });
    }

    const accion = String(params.action || 'status');
    if (accion === 'getDashboardData') {
      const forzar = String(params.forzar || '') === 'true';
      return respuestaJSON_(getDashboardData(forzar));
    }
    if (accion === 'limpiarCache') {
      return respuestaJSON_(limpiarCache());
    }

    return respuestaJSON_({
      ok: true,
      servicio: 'API Dashboard Comercial 2026 activa',
      anioMeta: CFG.ANIO_META,
      mensaje: 'Conecta esta URL en el archivo config.js de tu proyecto en Vercel.'
    });
  } catch (err) {
    return respuestaJSON_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

/**
 * Atiende peticiones POST desde Vercel (lectura de datos y guardado de metas).
 * Recibe text/plain con cuerpo JSON para evitar bloqueos preflight CORS.
 */
function doPost(e) {
  try {
    const crudo = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const body = JSON.parse(crudo);

    if (!validarToken_(body.token)) {
      return respuestaJSON_({ ok: false, error: 'Token de API inválido.' });
    }

    const accion = String(body.action || '');
    switch (accion) {
      case 'getDashboardData':
        return respuestaJSON_(getDashboardData(!!body.forzar));
      case 'limpiarCache':
        return respuestaJSON_(limpiarCache());
      case 'guardarMetas':
        return respuestaJSON_(guardarMetas(body.payload));
      case 'restablecerMetas':
        return respuestaJSON_(restablecerMetas(body.modo));
      case 'guardarMetasRegiones':
        return respuestaJSON_(guardarMetasRegiones(body.payload));
      case 'restablecerMetasRegiones':
        return respuestaJSON_(restablecerMetasRegiones(body.modo));
      case 'guardarProyeccionAnual':
        return respuestaJSON_(guardarProyeccionAnual(body.payload));
      case 'guardarInventarioModelos':
        return respuestaJSON_(guardarInventarioModelos(body.payload));
      case 'getVendedorDashboardData':
        return respuestaJSON_(getVendedorDashboardData(!!body.forzar, body.auth));
      default:
        return respuestaJSON_({ ok: false, error: 'Acción no reconocida: ' + accion });
    }
  } catch (err) {
    return respuestaJSON_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

/* ------------------------ FUNCIONES UTILITARIAS -------------------------- */
function obtenerSpreadsheet_() {
  return CFG.SPREADSHEET_ID
    ? SpreadsheetApp.openById(CFG.SPREADSHEET_ID)
    : SpreadsheetApp.getActiveSpreadsheet();
}

function normalizar_(texto) {
  return String(texto == null ? '' : texto)
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

function aNumero_(valor) {
  if (typeof valor === 'number') return isFinite(valor) ? valor : 0;
  if (valor == null || valor === '') return 0;
  const limpio = String(valor).replace(/[^0-9.\-]/g, '');
  const n = parseFloat(limpio);
  return isFinite(n) ? n : 0;
}

function aFecha_(valor) {
  if (valor instanceof Date && !isNaN(valor.getTime())) return valor;
  if (typeof valor === 'string' && valor.trim() !== '') {
    const d = new Date(valor);
    if (!isNaN(d.getTime())) return d;
  }
  return null;
}

function formatearISO_(anio, mes, dia) {
  const mm = mes < 10 ? '0' + mes : String(mes);
  const dd = dia < 10 ? '0' + dia : String(dia);
  return anio + '-' + mm + '-' + dd;
}

function leerHojaCompleta_(nombreHoja) {
  const sh = obtenerSpreadsheet_().getSheetByName(nombreHoja);
  if (!sh) throw new Error('No se encontró la pestaña "' + nombreHoja + '" en el Google Sheet.');
  const datos = sh.getDataRange().getValues();
  if (datos.length < 2) return { headers: [], rows: [] };
  return {
    headers: datos[0].map(function(h) { return String(h == null ? '' : h).trim(); }),
    rows: datos.slice(1)
  };
}

function indiceCol_(headers, nombreBuscado, usarUltima) {
  const objetivo = normalizar_(nombreBuscado);
  let encontrado = -1;
  for (let i = 0; i < headers.length; i++) {
    if (normalizar_(headers[i]) === objetivo) {
      encontrado = i;
      if (!usarUltima) return encontrado;
    }
  }
  return encontrado;
}

/* ------------------- LECTURA Y LIMPIEZA DE LA BASE ----------------------- */
function leerCatalogoVendedores_() {
  const info = { inactivos: {}, tipoPorNombre: {} };
  try {
    const { headers, rows } = leerHojaCompleta_(CFG.HOJA_VENDEDORES);
    const iVend = indiceCol_(headers, 'Vendors');
    const iTipo = indiceCol_(headers, 'Tipo de Vendedor');
    if (iVend < 0 || iTipo < 0) return info;

    rows.forEach(function(r) {
      const nombre = String(r[iVend] || '').trim();
      const tipoNorm = normalizar_(r[iTipo]);
      if (!nombre || /^v-\d+$/i.test(nombre)) return;
      if (tipoNorm === 'inactivo') {
        info.inactivos[normalizar_(nombre)] = true;
      } else if (tipoNorm === 'freelance') {
        info.tipoPorNombre[normalizar_(nombre)] = 'Freelance';
      } else if (tipoNorm === 'nomina') {
        info.tipoPorNombre[normalizar_(nombre)] = 'Nómina';
      }
    });
  } catch (e) {}
  return info;
}

function leerMasterFinanciero_() {
  const mapa = {};
  try {
    const { headers, rows } = leerHojaCompleta_(CFG.HOJA_MASTER);
    const iPK = indiceCol_(headers, 'Primary Key');
    const iViva = indiceCol_(headers, 'VIVA Income');
    const iBNH = indiceCol_(headers, 'BNH Income');
    if (iPK < 0 || iViva < 0) return mapa;

    rows.forEach(function(r) {
      const pk = String(r[iPK] || '').trim();
      if (pk) {
        mapa[pk] = {
          viva: aNumero_(r[iViva]),
          bnh: iBNH >= 0 ? aNumero_(r[iBNH]) : 0
        };
      }
    });
  } catch (e) {}
  return mapa;
}

function leerVentas_() {
  const { headers, rows } = leerHojaCompleta_(CFG.HOJA_VENTAS);

  const c = {
    anio: indiceCol_(headers, 'Year') >= 0 ? indiceCol_(headers, 'Year') : 0,
    fecha: indiceCol_(headers, 'Date'),
    mesTexto: indiceCol_(headers, 'Sale Month') >= 0 ? indiceCol_(headers, 'Sale Month') : 2,
    mesNota: indiceCol_(headers, 'Mes nota de entrega'),
    nota: indiceCol_(headers, 'Nota de Entrega'),
    serial: indiceCol_(headers, 'Serial Number'),
    vendedor: indiceCol_(headers, 'Vendor'),
    status: indiceCol_(headers, 'Status'),
    modelo: indiceCol_(headers, 'Linea', false) >= 0 ? indiceCol_(headers, 'Linea', false) : 11, // 1ª Columna titulada 'Linea' (Columna L / M)
    especialidad: headers.length > 35 && normalizar_(headers[35]) === 'linea'
      ? 35 // Columna AJ exacta ('Linea' de Especialidad: GI, CV, OB...)
      : (indiceCol_(headers, 'Especialidad') >= 0 ? indiceCol_(headers, 'Especialidad') : indiceCol_(headers, 'Linea', true)),
    categoria: indiceCol_(headers, 'Category'),
    baseImp: indiceCol_(headers, 'BASE IMPONIBLE') >= 0 ? indiceCol_(headers, 'BASE IMPONIBLE') : 17,
    precioIva: indiceCol_(headers, 'PRECIO CON IVA'),
    comision: indiceCol_(headers, 'Commission'),
    clienteId: indiceCol_(headers, 'Customer Number'),
    cliente: indiceCol_(headers, 'Customer'),
    modalidad: indiceCol_(headers, 'Modalidad de Pago') >= 0 ? indiceCol_(headers, 'Modalidad de Pago') : 27,
    inicial: indiceCol_(headers, 'TOTAL Downpayment'),
    plazo: indiceCol_(headers, 'Installment (Months)') >= 0 ? indiceCol_(headers, 'Installment (Months)') : 31, // Columna AF
    colS: 18,
    colW: 22,
    colAE: 30,
    bnhViva: indiceCol_(headers, 'Total BNH+VIVA') >= 0 ? indiceCol_(headers, 'Total BNH+VIVA') : 33,
    estado: indiceCol_(headers, 'Estado') >= 0
      ? indiceCol_(headers, 'Estado')
      : indiceCol_(headers, 'City'),
    ciudad: indiceCol_(headers, 'Ciudad'),
    tipoVend: indiceCol_(headers, 'Tipo de vendedor')
  };

  if (c.vendedor < 0 || c.estado < 0) {
    throw new Error('Faltan columnas esenciales en "Sales" (Vendor, City/Estado).');
  }

  const catVend = leerCatalogoVendedores_();

  const filasVendidas = [];
  const conteoItemsPorNota = {};

  // Lista normalizada de líneas excluidas en la 1ª columna titulada 'Linea'
  const lineasExcluidasMap = {};
  (CFG.LINEAS_EXCLUIDAS || ['OTHERS', 'OTHER', 'PRINTER', 'PRINTERS']).forEach(function(palabra) {
    lineasExcluidasMap[normalizar_(palabra)] = true;
  });

  rows.forEach(function(r, idxFila) {
    const st = c.status >= 0 ? normalizar_(r[c.status]) : '';
    if (st !== 'sold') return;

    // Excluir de las 3 pestañas todo lo que diga OTHERS o PRINTER en la columna titulada 'Linea' (Columna L / 1ª Linea)
    if (c.modelo >= 0) {
      const valLinea = normalizar_(r[c.modelo]);
      if (lineasExcluidasMap[valLinea] || valLinea.indexOf('printer') >= 0 || valLinea === 'others' || valLinea === 'other') {
        return;
      }
    }

    let anio = 0, mes = 0, dia = 1;
    const yCelda = c.anio >= 0 ? Math.round(aNumero_(r[c.anio])) : 0;
    const mTxt = c.mesTexto >= 0 ? normalizar_(r[c.mesTexto]) : '';
    const fExacta = c.fecha >= 0 ? aFecha_(r[c.fecha]) : null;
    const fNota = c.mesNota >= 0 ? aFecha_(r[c.mesNota]) : null;

    if (yCelda >= 2000 && MAPA_MESES[mTxt]) {
      anio = yCelda;
      mes = MAPA_MESES[mTxt];
      if (fExacta && fExacta.getFullYear() === anio && (fExacta.getMonth() + 1) === mes) {
        dia = fExacta.getDate();
      }
    } else if (fExacta) {
      anio = fExacta.getFullYear();
      mes = fExacta.getMonth() + 1;
      dia = fExacta.getDate();
    } else if (fNota) {
      anio = fNota.getFullYear();
      mes = fNota.getMonth() + 1;
    }
    if (!anio || !mes) return;

    const notaRaw = c.nota >= 0 ? String(r[c.nota] || '').trim() : '';
    const claveOrden = notaRaw || ('SIN_NOTA_' + anio + '_' + mes + '_' + idxFila);
    conteoItemsPorNota[claveOrden] = (conteoItemsPorNota[claveOrden] || 0) + 1;

    filasVendidas.push({ r: r, idx: idxFila, anio: anio, mes: mes, dia: dia, nota: notaRaw, orden: claveOrden });
  });

  const ordenYaContadaUnidades = {};
  const salida = [];

  filasVendidas.forEach(function(item) {
    const r = item.r;
    const modalRaw = c.modalidad >= 0 ? String(r[c.modalidad] || '').trim().toUpperCase().replace(/\s+/g, ' ') : '';
    const esContado = modalRaw === 'CASH';
    const esCredito = modalRaw === 'CREDIT';

    const pIva   = c.precioIva >= 0 ? aNumero_(r[c.precioIva]) : 0;
    const pBnh   = aNumero_(r[c.bnhViva]);   // Columna AH
    const pBase  = aNumero_(r[c.baseImp]);   // Columna R
    const pColS  = aNumero_(r[c.colS]);      // Columna S
    const pColW  = aNumero_(r[c.colW]);      // Columna W
    const pColAE = aNumero_(r[c.colAE]);     // Columna AE

    if (pBase === 0) return;
    const signo = pBase < 0 ? -1 : 1;
    const ventaBase = pBase;

    const ventaFactura  = pIva !== 0 ? pIva : pBase * 1.16;
    const ventaContrato = (!esContado && pBnh !== 0) ? pBnh : ventaFactura;

    let unidadesTotales = 1;
    if (!ordenYaContadaUnidades[item.orden]) {
      unidadesTotales = conteoItemsPorNota[item.orden] || 1;
      ordenYaContadaUnidades[item.orden] = true;
    } else {
      unidadesTotales = 0;
    }
    unidadesTotales = unidadesTotales * signo;

    // Ingreso Financiero VIVA exacto en filas CREDIT: AH - (S + W)
    let interesViva = 0;
    let baseProfitViva = 0;
    if (esCredito && pBnh !== 0) {
      const sumaSW = pColS + pColW;
      const montoFinanciado = sumaSW - pColAE;
      interesViva = pBnh - sumaSW;
      baseProfitViva = interesViva + montoFinanciado;
    }

    const vendNombre = String(r[c.vendedor] || 'Sin asignar').trim();
    const tvHoja = c.tipoVend >= 0 ? normalizar_(r[c.tipoVend]) : '';
    const tipoVendedor = catVend.tipoPorNombre[normalizar_(vendNombre)]
      || (tvHoja === 'freelance' ? 'Freelance' : 'Nómina');

    let lineaEsp = c.especialidad >= 0 ? String(r[c.especialidad] || '').trim().toUpperCase() : '';
    if (!lineaEsp || lineaEsp === 'NAN') lineaEsp = 'OTHERS';

    const catNorm = c.categoria >= 0 ? normalizar_(r[c.categoria]) : 'device';
    const estadoLim = String(r[c.estado] || '').trim() || 'Sin Estado';
    const ciudadLim = c.ciudad >= 0 ? String(r[c.ciudad] || '').trim() : '';
    const clienteLim = c.cliente >= 0 ? String(r[c.cliente] || '').trim() : '';

    salida.push({
      f: formatearISO_(item.anio, item.mes, item.dia),
      y: item.anio,
      m: item.mes,
      d: item.dia,
      ord: item.orden,
      nota: item.nota,
      vend: vendNombre,
      tv: tipoVendedor,
      lin: lineaEsp,
      modEq: c.modelo >= 0 ? String(r[c.modelo] || '').trim() : '',
      dev: catNorm === 'device' ? signo : 0,
      utot: unidadesTotales,
      est: estadoLim,
      ciu: ciudadLim,
      cli: clienteLim || ('CLI_' + item.orden),
      mod: modalRaw || 'OTRO',
      vc: Math.round(ventaContrato * 100) / 100,
      vf: Math.round(ventaFactura * 100) / 100,
      vb: Math.round(ventaBase * 100) / 100,
      viva: Math.round(interesViva * 100) / 100,
      finCred: Math.round(baseProfitViva * 100) / 100,
      ini: c.inicial >= 0 ? Math.round(aNumero_(r[c.inicial]) * 100) / 100 : 0,
      plz: c.plazo >= 0 ? Math.round(aNumero_(r[c.plazo])) : 0,
      com: c.comision >= 0 ? Math.round(aNumero_(r[c.comision]) * 100) / 100 : 0
    });
  });

  return salida;
}

/* --------------------- CACHÉ FRAGMENTADA (90 KB) ------------------------- */
function guardarEnCache_(clave, textoJSON) {
  const cache = CacheService.getScriptCache();
  const tamBloque = 90000;
  const partes = Math.ceil(textoJSON.length / tamBloque);
  const paquete = {};
  for (let i = 0; i < partes; i++) {
    paquete[clave + '_' + i] = textoJSON.substr(i * tamBloque, tamBloque);
  }
  paquete[clave + '_partes'] = String(partes);
  cache.putAll(paquete, CFG.CACHE_SEG);
}

function leerDeCache_(clave) {
  const cache = CacheService.getScriptCache();
  const partes = parseInt(cache.get(clave + '_partes'), 10);
  if (!partes) return null;
  const claves = [];
  for (let i = 0; i < partes; i++) claves.push(clave + '_' + i);
  const obtenido = cache.getAll(claves);
  let resultado = '';
  for (let i = 0; i < partes; i++) {
    if (!obtenido[clave + '_' + i]) return null;
    resultado += obtenido[clave + '_' + i];
  }
  return resultado;
}

function limpiarCache() {
  const cache = CacheService.getScriptCache();
  const partes = parseInt(cache.get('ventas2026_v10_partes'), 10) || 0;
  const claves = ['ventas2026_v10_partes'];
  for (let i = 0; i < partes; i++) claves.push('ventas2026_v10_' + i);
  cache.removeAll(claves);
  return { ok: true };
}

/* ------------------------- FUNCIÓN DE DATOS ------------------------------ */
function getDashboardData(forzarRecarga) {
  try {
    let ventas = null;
    if (!forzarRecarga) {
      const enCache = leerDeCache_('ventas2026_v10');
      if (enCache) ventas = JSON.parse(enCache);
    }
    if (!ventas) {
      ventas = leerVentas_();
      try { guardarEnCache_('ventas2026_v10', JSON.stringify(ventas)); } catch (e) {}
    }

    const metas = getMetas();
    const metasRegiones = getMetasRegiones(ventas);
    const catVend = leerCatalogoVendedores_();
    const tieneCiudad = ventas.some(function(v) { return v.ciu && v.ciu !== ''; });

    return {
      ok: true,
      ventas: ventas,
      metas: metas,
      metasRegiones: metasRegiones,
      anioMeta: CFG.ANIO_META,
      tieneCiudad: tieneCiudad,
      catalogoTipos: catVend.tipoPorNombre,
      planificacion: obtenerDatosPlanificacion_(),
      actualizado: new Date().toISOString()
    };
  } catch (err) {
    return { ok: false, error: String(err && err.message ? err.message : err) };
  }
}

/* --------------------- MÓDULO DE METAS POR VENDEDOR ---------------------- */
function asegurarHojaConfig_() {
  const ss = obtenerSpreadsheet_();
  let sh = ss.getSheetByName(CFG.HOJA_CONFIG);
  if (!sh) {
    sh = ss.insertSheet(CFG.HOJA_CONFIG);
    sh.getRange(1, 1, 3, 2).setValues([
      ['Parámetro', 'Valor'],
      ['META_GLOBAL', CFG.META_GLOBAL_DEFECTO],
      ['ANIO_META', CFG.ANIO_META]
    ]);
    sh.getRange('A1:B1').setFontWeight('bold').setBackground('#0f172a').setFontColor('#ffffff');
    sh.getRange('B2').setNumberFormat('$#,##0');
    sh.setColumnWidth(1, 180);
    sh.setColumnWidth(2, 150);
  }
  return sh;
}

function leerMetaGlobal_() {
  const v = asegurarHojaConfig_().getRange('B2').getValue();
  const n = aNumero_(v);
  return n > 0 ? n : CFG.META_GLOBAL_DEFECTO;
}

function getMetas() {
  const ss = obtenerSpreadsheet_();
  let sh = ss.getSheetByName(CFG.HOJA_METAS);
  if (!sh || sh.getLastRow() < 2) {
    return inicializarMetas('ponderado');
  }

  const numFilas = sh.getLastRow() - 1;
  const valores = sh.getRange(2, 1, numFilas, 13).getValues();
  const vendedores = [];

  valores.forEach(function(fila) {
    const nombre = String(fila[0] || '').trim();
    if (!nombre || normalizar_(nombre) === 'total') return;
    const meses = fila.slice(1, 13).map(aNumero_);
    const total = meses.reduce(function(a, b) { return a + b; }, 0);
    vendedores.push({
      vendedor: nombre,
      meses: meses,
      total: Math.round(total * 100) / 100
    });
  });

  return {
    global: leerMetaGlobal_(),
    vendedores: vendedores
  };
}

function inicializarMetas(modo) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const esEquitativo = modo === 'equitativo';
    const ventas = leerVentas_();
    const metaGlobal = leerMetaGlobal_();
    const catVend = leerCatalogoVendedores_();

    let maxTime = 0;
    ventas.forEach(function(v) {
      const t = new Date(v.f + 'T12:00:00').getTime();
      if (t > maxTime) maxTime = t;
    });
    const fechaCorte = maxTime > 0 ? new Date(maxTime) : new Date();

    let pesosMes = new Array(12).fill(1 / 12);
    if (!esEquitativo) {
      const ventasPorAnioMes = {};
      ventas.forEach(function(v) {
        if (!ventasPorAnioMes[v.y]) ventasPorAnioMes[v.y] = new Array(12).fill(0);
        ventasPorAnioMes[v.y][v.m - 1] += v.vb;
      });
      const aniosBase = Object.keys(ventasPorAnioMes).filter(function(y) {
        const mesesConVenta = ventasPorAnioMes[y].filter(function(mVal) { return mVal > 0; }).length;
        return Number(y) < CFG.ANIO_META && mesesConVenta >= 10;
      });
      if (aniosBase.length > 0) {
        const curvaHist = new Array(12).fill(0);
        aniosBase.forEach(function(y) {
          const totalAnio = ventasPorAnioMes[y].reduce(function(a, b) { return a + b; }, 0) || 1;
          ventasPorAnioMes[y].forEach(function(val, idx) {
            curvaHist[idx] += (val / totalAnio) / aniosBase.length;
          });
        });
        pesosMes = curvaHist.map(function(h) {
          return CFG.PESO_ESTACIONALIDAD * h + (1 - CFG.PESO_ESTACIONALIDAD) * (1 / 12);
        });
      }
    }

    const msActivo = CFG.DIAS_VENDEDOR_ACTIVO * 86400000;
    const ms12Meses = 365 * 86400000;
    const activosMap = {};
    const acum12m = {};

    ventas.forEach(function(v) {
      if (catVend.inactivos[normalizar_(v.vend)]) return;
      const t = new Date(v.f + 'T12:00:00').getTime();
      if (fechaCorte.getTime() - t <= msActivo) activosMap[v.vend] = true;
      if (fechaCorte.getTime() - t <= ms12Meses) acum12m[v.vend] = (acum12m[v.vend] || 0) + v.vb;
    });

    let listaActivos = Object.keys(activosMap);
    if (!listaActivos.length) {
      Object.keys(acum12m).forEach(function(k) { activosMap[k] = true; });
      listaActivos = Object.keys(activosMap);
    }
    if (!listaActivos.length) {
      throw new Error('No se detectaron vendedores activos con ventas para distribuir la meta.');
    }

    const totalBase12m = listaActivos.reduce(function(acc, k) { return acc + (acum12m[k] || 0); }, 0) || 1;
    const pesoVendedor = {};
    listaActivos.forEach(function(k) {
      if (esEquitativo) {
        pesoVendedor[k] = 1 / listaActivos.length;
      } else {
        const propHist = (acum12m[k] || 0) / totalBase12m;
        pesoVendedor[k] = CFG.PESO_HIST_VENDEDOR * propHist + (1 - CFG.PESO_HIST_VENDEDOR) * (1 / listaActivos.length);
      }
    });

    listaActivos.sort(function(a, b) { return pesoVendedor[b] - pesoVendedor[a]; });

    const R = CFG.REDONDEO_META;
    const matriz = listaActivos.map(function(vend) {
      return pesosMes.map(function(wMes) {
        return Math.round((metaGlobal * pesoVendedor[vend] * wMes) / R) * R;
      });
    });

    const sumaActual = matriz.reduce(function(acc, fila) {
      return acc + fila.reduce(function(a, b) { return a + b; }, 0);
    }, 0);
    const diferencia = Math.round((metaGlobal - sumaActual) * 100) / 100;

    if (diferencia !== 0 && matriz.length > 0) {
      let maxI = 0, maxJ = 0;
      matriz.forEach(function(fila, i) {
        fila.forEach(function(celda, j) {
          if (celda > matriz[maxI][maxJ]) { maxI = i; maxJ = j; }
        });
      });
      matriz[maxI][maxJ] = Math.round((matriz[maxI][maxJ] + diferencia) * 100) / 100;
    }

    escribirHojaMetas_(listaActivos, matriz);
    return leerMetasDirecto_(metaGlobal, listaActivos, matriz);
  } finally {
    lock.releaseLock();
  }
}

function leerMetasDirecto_(metaGlobal, nombres, matriz) {
  return {
    global: metaGlobal,
    vendedores: nombres.map(function(n, i) {
      const total = matriz[i].reduce(function(a, b) { return a + b; }, 0);
      return { vendedor: n, meses: matriz[i], total: Math.round(total * 100) / 100 };
    })
  };
}

function escribirHojaMetas_(nombres, matriz) {
  const ss = obtenerSpreadsheet_();
  let sh = ss.getSheetByName(CFG.HOJA_METAS);
  if (!sh) sh = ss.insertSheet(CFG.HOJA_METAS);
  sh.clear();

  const encabezados = ['Vendedor'].concat(MESES_CORTOS, ['Total Anual']);
  sh.getRange(1, 1, 1, 14)
    .setValues([encabezados])
    .setFontWeight('bold')
    .setBackground('#0f172a')
    .setFontColor('#ffffff')
    .setHorizontalAlignment('center');

  if (nombres.length > 0) {
    const filasDatos = nombres.map(function(nombre, i) {
      return [nombre].concat(matriz[i]);
    });
    sh.getRange(2, 1, filasDatos.length, 13).setValues(filasDatos);

    const formulasFila = nombres.map(function(_, i) {
      const r = i + 2;
      return ['=SUM(B' + r + ':M' + r + ')'];
    });
    sh.getRange(2, 14, nombres.length, 1).setFormulas(formulasFila).setFontWeight('bold');

    const filaTotal = nombres.length + 2;
    sh.getRange(filaTotal, 1).setValue('TOTAL').setFontWeight('bold').setBackground('#f1f5f9');
    const formulasCol = [];
    for (let col = 2; col <= 14; col++) {
      const letra = String.fromCharCode(64 + col);
      formulasCol.push('=SUM(' + letra + '2:' + letra + (filaTotal - 1) + ')');
    }
    sh.getRange(filaTotal, 2, 1, 13)
      .setFormulas([formulasCol])
      .setFontWeight('bold')
      .setBackground('#f1f5f9');

    sh.getRange(2, 2, nombres.length + 1, 13).setNumberFormat('$#,##0');
  }

  sh.setFrozenRows(1);
  sh.setFrozenColumns(1);
  sh.setColumnWidth(1, 220);
  for (let c = 2; c <= 14; c++) sh.setColumnWidth(c, 95);
}

function guardarMetas(payload) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    if (!payload || !Array.isArray(payload.vendedores)) {
      throw new Error('Formato de metas inválido.');
    }
    const metaGlobal = aNumero_(payload.global);
    if (metaGlobal <= 0) {
      throw new Error('La Meta Global debe ser mayor a $0 USD.');
    }

    const nombres = [];
    const matriz = [];
    const vistos = {};

    payload.vendedores.forEach(function(item) {
      const nom = String(item.vendedor || '').trim();
      if (!nom) return;
      const clave = normalizar_(nom);
      if (vistos[clave]) throw new Error('Vendedor duplicado en metas: "' + nom + '".');
      vistos[clave] = true;

      if (!Array.isArray(item.meses) || item.meses.length !== 12) {
        throw new Error('El vendedor "' + nom + '" debe tener exactamente 12 meses.');
      }
      const mesesLimpios = item.meses.map(function(val) {
        const num = aNumero_(val);
        if (num < 0) throw new Error('No se permiten metas negativas en "' + nom + '".');
        return Math.round(num * 100) / 100;
      });

      nombres.push(nom);
      matriz.push(mesesLimpios);
    });

    escribirHojaMetas_(nombres, matriz);
    asegurarHojaConfig_().getRange('B2').setValue(metaGlobal);

    const sumaAsignada = matriz.reduce(function(acc, f) {
      return acc + f.reduce(function(a, b) { return a + b; }, 0);
    }, 0);

    return {
      ok: true,
      metas: leerMetasDirecto_(metaGlobal, nombres, matriz),
      diferencia: Math.round((sumaAsignada - metaGlobal) * 100) / 100
    };
  } catch (err) {
    return { ok: false, mensaje: String(err && err.message ? err.message : err) };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function restablecerMetas(modo) {
  try {
    const metas = inicializarMetas(modo || 'ponderado');
    return { ok: true, metas: metas };
  } catch (err) {
    return { ok: false, mensaje: String(err && err.message ? err.message : err) };
  }
}

/* --------------------- MÓDULO DE METAS POR REGIÓN ------------------------ */
function resolverRegionEstado_(estadoTexto) {
  const limpio = normalizar_(estadoTexto).replace(/^(estado|edo\.?)\s+/i, '');
  if (!limpio || limpio.indexOf('dependencia') >= 0) return null;
  for (let i = 0; i < REGIONES_OFICIALES_VE.length; i++) {
    if (REGIONES_OFICIALES_VE[i].estados.indexOf(limpio) >= 0) {
      return REGIONES_OFICIALES_VE[i].region;
    }
  }
  return null;
}

function getMetasRegiones(ventasPrecargadas) {
  const ss = obtenerSpreadsheet_();
  const sh = ss.getSheetByName(CFG.HOJA_METAS_REGIONES);
  if (!sh || sh.getLastRow() < 2) {
    return inicializarMetasRegiones_('ponderado', ventasPrecargadas);
  }

  const numFilas = sh.getLastRow() - 1;
  const filas = sh.getRange(2, 1, numFilas, 2).getValues();
  const mapaGuardado = {};

  filas.forEach(function(f) {
    const reg = String(f[0] || '').trim();
    if (!reg || normalizar_(reg) === 'total') return;
    mapaGuardado[normalizar_(reg)] = Math.max(0, Math.round(aNumero_(f[1]) * 100) / 100);
  });

  return REGIONES_OFICIALES_VE.map(function(item) {
    const clave = normalizar_(item.region);
    const anual = mapaGuardado[clave] != null ? mapaGuardado[clave] : 0;
    return {
      region: item.region,
      anual: anual,
      mensual: Math.round((anual / 12) * 100) / 100
    };
  });
}

function inicializarMetasRegiones_(modo, ventasPrecargadas) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const metaGlobal = leerMetaGlobal_();
    const ventas = ventasPrecargadas || leerVentas_();
    const esEquitativo = modo === 'equitativo';

    const acumPorRegion = {};
    REGIONES_OFICIALES_VE.forEach(function(r) { acumPorRegion[r.region] = 0; });

    if (!esEquitativo) {
      ventas.forEach(function(v) {
        const reg = resolverRegionEstado_(v.est);
        if (reg && v.vb > 0) acumPorRegion[reg] += v.vb;
      });
    }

    const sumaVentas = Object.keys(acumPorRegion).reduce(function(a, k) {
      return a + acumPorRegion[k];
    }, 0);

    const R = CFG.REDONDEO_META;
    const lista = REGIONES_OFICIALES_VE.map(function(item) {
      const peso = (!esEquitativo && sumaVentas > 0)
        ? (acumPorRegion[item.region] / sumaVentas)
        : (1 / REGIONES_OFICIALES_VE.length);
      const anual = Math.round((metaGlobal * peso) / R) * R;
      return { region: item.region, anual: anual };
    });

    const sumaAsignada = lista.reduce(function(a, x) { return a + x.anual; }, 0);
    const dif = Math.round((metaGlobal - sumaAsignada) * 100) / 100;
    if (dif !== 0 && lista.length > 0) {
      let idxMax = 0;
      lista.forEach(function(x, i) { if (x.anual > lista[idxMax].anual) idxMax = i; });
      lista[idxMax].anual = Math.max(0, Math.round((lista[idxMax].anual + dif) * 100) / 100);
    }

    escribirHojaMetasRegiones_(lista);
    return lista.map(function(x) {
      return {
        region: x.region,
        anual: x.anual,
        mensual: Math.round((x.anual / 12) * 100) / 100
      };
    });
  } finally {
    lock.releaseLock();
  }
}

function escribirHojaMetasRegiones_(lista) {
  const ss = obtenerSpreadsheet_();
  let sh = ss.getSheetByName(CFG.HOJA_METAS_REGIONES);
  if (!sh) sh = ss.insertSheet(CFG.HOJA_METAS_REGIONES);
  sh.clear();

  sh.getRange(1, 1, 1, 3)
    .setValues([['Región Comercial', 'Meta Anual (USD)', 'Meta Mensual (Anual ÷ 12)']])
    .setFontWeight('bold')
    .setBackground('#0f172a')
    .setFontColor('#ffffff')
    .setHorizontalAlignment('center');

  if (lista.length > 0) {
    const datos = lista.map(function(x) { return [x.region, x.anual]; });
    sh.getRange(2, 1, datos.length, 2).setValues(datos);

    const formulasMes = lista.map(function(_, i) {
      const fila = i + 2;
      return ['=B' + fila + '/12'];
    });
    sh.getRange(2, 3, lista.length, 1).setFormulas(formulasMes);

    const filaTot = lista.length + 2;
    sh.getRange(filaTot, 1).setValue('TOTAL').setFontWeight('bold').setBackground('#f1f5f9');
    sh.getRange(filaTot, 2, 1, 2)
      .setFormulas([['=SUM(B2:B' + (filaTot - 1) + ')', '=SUM(C2:C' + (filaTot - 1) + ')']])
      .setFontWeight('bold')
      .setBackground('#f1f5f9');

    sh.getRange(2, 2, lista.length + 1, 2).setNumberFormat('$#,##0');
  }

  sh.setFrozenRows(1);
  sh.setColumnWidth(1, 210);
  sh.setColumnWidth(2, 170);
  sh.setColumnWidth(3, 190);
}

function guardarMetasRegiones(listaEnviada) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    if (!Array.isArray(listaEnviada)) {
      throw new Error('Formato de metas regionales inválido.');
    }

    const mapa = {};
    listaEnviada.forEach(function(item) {
      const clave = normalizar_(item && item.region);
      const monto = aNumero_(item && item.anual);
      if (monto < 0) throw new Error('No se permiten metas regionales negativas.');
      if (clave) mapa[clave] = Math.round(monto * 100) / 100;
    });

    const limpia = REGIONES_OFICIALES_VE.map(function(r) {
      const clave = normalizar_(r.region);
      return { region: r.region, anual: mapa[clave] || 0 };
    });

    escribirHojaMetasRegiones_(limpia);
    return {
      ok: true,
      metasRegiones: limpia.map(function(x) {
        return {
          region: x.region,
          anual: x.anual,
          mensual: Math.round((x.anual / 12) * 100) / 100
        };
      })
    };
  } catch (err) {
    return { ok: false, mensaje: String(err && err.message ? err.message : err) };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function restablecerMetasRegiones(modo) {
  try {
    const metasRegiones = inicializarMetasRegiones_(modo || 'ponderado');
    return { ok: true, metasRegiones: metasRegiones };
  } catch (err) {
    return { ok: false, mensaje: String(err && err.message ? err.message : err) };
  }
}


/* ========================================================================= */
/* MÓDULO MULTIAÑO: PROYECCIÓN DE VENTAS Y PLAN DE COMPRAS POR MODELO        */
/* ========================================================================= */

function obtenerDatosPlanificacion_() {
  const salida = {
    desdeEstacionalidad: { usd: null, unid: null },
    proyeccionesGuardadas: {},
    inventario: {
      stockSeguridadPct: 10,
      leadTimeMeses: 2,
      modelos: {}
    }
  };

  const ss = obtenerSpreadsheet_();

  // 1. Leer eventos y escenarios actuales desde la pestaña 'Estacionalidad' si existe
  try {
    const shEst = ss.getSheetByName(CFG.HOJA_ESTACIONALIDAD);
    if (shEst && shEst.getLastRow() >= 10) {
      const vals = shEst.getDataRange().getValues();
      const disp = shEst.getDataRange().getDisplayValues();
      const bloques = [];

      for (let i = 0; i < vals.length; i++) {
        const etq = String(vals[i][0] || '').trim();
        if (etq === 'Evento Comercial (Texto)' && i + 2 < vals.length) {
          const eventos = [];
          for (let m = 1; m <= 12; m++) {
            const nom = String(vals[i][m] || '').trim();
            const rawPct = vals[i + 1][m];
            const dispPct = String(disp[i + 1][m] || '');
            const numPct = dispPct.indexOf('%') >= 0 ? (aNumero_(rawPct) * 100) : aNumero_(rawPct);
            const fijo = aNumero_(vals[i + 2][m]);
            eventos.push({
              nombre: nom,
              pct: Math.round(numPct * 100) / 100,
              fijo: Math.round(fijo * 100) / 100
            });
          }

          let tasas = [15, 25, 40];
          for (let k = i + 3; k < Math.min(vals.length - 2, i + 14); k++) {
            if (String(vals[k][0] || '').indexOf('Escenario Pesimista') === 0) {
              tasas = [0, 1, 2].map(function(offset) {
                const rv = vals[k + offset][1];
                const dv = String(disp[k + offset][1] || '');
                const pct = dv.indexOf('%') >= 0 ? (aNumero_(rv) * 100) : aNumero_(rv);
                return Math.round(pct * 100) / 100;
              });
              break;
            }
          }
          bloques.push({ tasas: tasas, eventos: eventos });
        }
      }
      if (bloques[0]) salida.desdeEstacionalidad.usd = bloques[0];
      if (bloques[1]) salida.desdeEstacionalidad.unid = bloques[1];
    }
  } catch (e) {}

  // 2. Leer configuraciones multiaño desde 'Planificacion_Config' si existe
  try {
    const shCfg = ss.getSheetByName(CFG.HOJA_PLAN_CONFIG);
    if (shCfg && shCfg.getLastRow() >= 2) {
      const filas = shCfg.getRange(2, 1, shCfg.getLastRow() - 1, 2).getValues();
      filas.forEach(function(f) {
        const clave = String(f[0] || '').trim();
        const jsonTxt = String(f[1] || '').trim();
        if (!clave || !jsonTxt) return;
        try {
          const obj = JSON.parse(jsonTxt);
          if (clave === 'INVENTARIO_PARAMS') {
            if (obj.stockSeguridadPct != null) salida.inventario.stockSeguridadPct = aNumero_(obj.stockSeguridadPct);
            if (obj.leadTimeMeses != null) salida.inventario.leadTimeMeses = Math.round(aNumero_(obj.leadTimeMeses));
          } else if (clave.indexOf('PROY_') === 0) {
            salida.proyeccionesGuardadas[clave.replace('PROY_', '')] = obj;
          }
        } catch (errJson) {}
      });
    }
  } catch (e) {}

  // 3. Leer inventario físico por Modelo + Especialidad (Columna AJ) desde 'Stock_Equipos'
  try {
    const shStock = ss.getSheetByName(CFG.HOJA_STOCK_EQUIPOS);
    if (shStock && shStock.getLastRow() >= 2) {
      const filasSt = shStock.getRange(2, 1, shStock.getLastRow() - 1, 4).getValues();
      filasSt.forEach(function(f) {
        const nomMod = String(f[0] || '').trim();
        if (!nomMod) return;
        const nomLin = String(f[1] || 'OTHERS').trim().toUpperCase() || 'OTHERS';
        const claveCompuesta = nomMod.toUpperCase() + '||' + nomLin;
        salida.inventario.modelos[claveCompuesta] = {
          modelo: nomMod,
          linea: nomLin,
          stock: Math.max(0, Math.round(aNumero_(f[2]))),
          transito: Math.max(0, Math.round(aNumero_(f[3])))
        };
      });
    }
  } catch (e) {}

  return salida;
}

function guardarClavePlanConfig_(clave, objetoValor) {
  const ss = obtenerSpreadsheet_();
  let sh = ss.getSheetByName(CFG.HOJA_PLAN_CONFIG);
  if (!sh) {
    sh = ss.insertSheet(CFG.HOJA_PLAN_CONFIG);
    sh.getRange(1, 1, 1, 3)
      .setValues([['Clave', 'Configuracion_JSON', 'Actualizado']])
      .setFontWeight('bold')
      .setBackground('#0f172a')
      .setFontColor('#ffffff');
    sh.setColumnWidth(1, 200);
    sh.setColumnWidth(2, 520);
    sh.setColumnWidth(3, 180);
  }

  const ahora = new Date().toISOString();
  const texto = JSON.stringify(objetoValor);
  const last = sh.getLastRow();

  if (last >= 2) {
    const claves = sh.getRange(2, 1, last - 1, 1).getValues();
    for (let i = 0; i < claves.length; i++) {
      if (String(claves[i][0] || '').trim() === clave) {
        sh.getRange(i + 2, 2, 1, 2).setValues([[texto, ahora]]);
        return;
      }
    }
  }
  sh.getRange(last + 1, 1, 1, 3).setValues([[clave, texto, ahora]]);
}

function guardarProyeccionAnual(payload) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    if (!payload || !payload.anioProyectado) {
      throw new Error('Datos de proyección incompletos.');
    }

    const anioProy = Math.round(aNumero_(payload.anioProyectado));
    const unidad = payload.unidad === 'unid' ? 'unid' : 'usd';
    const tasas = Array.isArray(payload.tasas) ? payload.tasas.map(aNumero_) : [15, 25, 40];
    const eventos = Array.isArray(payload.eventos) ? payload.eventos.slice(0, 12).map(function(ev) {
      return {
        nombre: String((ev && ev.nombre) || '').trim(),
        pct: Math.round(aNumero_(ev && ev.pct) * 100) / 100,
        fijo: Math.round(aNumero_(ev && ev.fijo) * 100) / 100
      };
    }) : [];

    while (eventos.length < 12) eventos.push({ nombre: '', pct: 0, fijo: 0 });

    const registro = {
      anioBase: Math.round(aNumero_(payload.anioBase)),
      anioProyectado: anioProy,
      unidad: unidad,
      baseManual: payload.baseManual != null && payload.baseManual !== '' ? aNumero_(payload.baseManual) : null,
      tasas: tasas,
      eventos: eventos
    };

    guardarClavePlanConfig_('PROY_' + anioProy + '_' + unidad, registro);

    // Sincronizar también la hoja 'Estacionalidad' si existe en Google Sheets
    try {
      const ss = obtenerSpreadsheet_();
      const shEst = ss.getSheetByName(CFG.HOJA_ESTACIONALIDAD);
      if (shEst && shEst.getLastRow() >= 10) {
        const vals = shEst.getDataRange().getValues();
        const indiceBloqueObjetivo = unidad === 'usd' ? 0 : 1;
        let contadorBloque = 0;

        for (let i = 0; i < vals.length; i++) {
          const etq = String(vals[i][0] || '').trim();
          if (etq === 'Evento Comercial (Texto)' && i + 2 < vals.length) {
            if (contadorBloque === indiceBloqueObjetivo) {
              shEst.getRange(i + 1, 2, 1, 12).setValues([eventos.map(function(e) { return e.nombre; })]);
              shEst.getRange(i + 2, 2, 1, 12).setValues([eventos.map(function(e) { return (e.pct || 0) / 100; })]);
              shEst.getRange(i + 3, 2, 1, 12).setValues([eventos.map(function(e) { return e.fijo || 0; })]);

              for (let k = i + 3; k < Math.min(vals.length - 2, i + 14); k++) {
                if (String(vals[k][0] || '').indexOf('Escenario Pesimista') === 0) {
                  shEst.getRange(k + 1, 2, 3, 1).setValues([
                    [(tasas[0] || 0) / 100],
                    [(tasas[1] || 0) / 100],
                    [(tasas[2] || 0) / 100]
                  ]);
                  break;
                }
              }
              break;
            }
            contadorBloque++;
          }
        }
      }
    } catch (eSync) {}

    return { ok: true, guardado: registro };
  } catch (err) {
    return { ok: false, mensaje: String(err && err.message ? err.message : err) };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function guardarInventarioModelos(payload) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    if (!payload || !Array.isArray(payload.modelos)) {
      throw new Error('Formato de inventario inválido.');
    }

    const segPct = Math.max(0, aNumero_(payload.stockSeguridadPct));
    const leadTime = Math.max(0, Math.round(aNumero_(payload.leadTimeMeses)));
    guardarClavePlanConfig_('INVENTARIO_PARAMS', {
      stockSeguridadPct: segPct,
      leadTimeMeses: leadTime
    });

    const ss = obtenerSpreadsheet_();
    let sh = ss.getSheetByName(CFG.HOJA_STOCK_EQUIPOS);
    if (!sh) sh = ss.insertSheet(CFG.HOJA_STOCK_EQUIPOS);
    sh.clear();

    sh.getRange(1, 1, 1, 5)
      .setValues([['Modelo', 'Especialidad', 'Stock Actual (Almacén)', 'Unidades en Tránsito', 'Última Actualización']])
      .setFontWeight('bold')
      .setBackground('#0f172a')
      .setFontColor('#ffffff')
      .setHorizontalAlignment('center');

    const ahora = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const filas = [];
    const mapaDevuelto = {};

    payload.modelos.forEach(function(item) {
      const mod = String((item && item.modelo) || '').trim();
      if (!mod) return;
      const lin = String((item && item.linea) || 'OTHERS').trim().toUpperCase() || 'OTHERS';
      const st = Math.max(0, Math.round(aNumero_(item && item.stock)));
      const tr = Math.max(0, Math.round(aNumero_(item && item.transito)));
      const claveCompuesta = mod.toUpperCase() + '||' + lin;
      filas.push([mod, lin, st, tr, ahora]);
      mapaDevuelto[claveCompuesta] = { modelo: mod, linea: lin, stock: st, transito: tr };
    });

    if (filas.length > 0) {
      sh.getRange(2, 1, filas.length, 5).setValues(filas);
      sh.getRange(2, 3, filas.length, 2).setNumberFormat('#,##0');
    }

    sh.setFrozenRows(1);
    sh.setColumnWidth(1, 220);
    sh.setColumnWidth(2, 140);
    sh.setColumnWidth(3, 175);
    sh.setColumnWidth(4, 175);
    sh.setColumnWidth(5, 175);

    return {
      ok: true,
      inventario: {
        stockSeguridadPct: segPct,
        leadTimeMeses: leadTime,
        modelos: mapaDevuelto
      }
    };
  } catch (err) {
    return { ok: false, mensaje: String(err && err.message ? err.message : err) };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}


/* ========================================================================= */
/* PORTAL EXCLUSIVO DE VENDEDORES (/vendedores) · COLUMNAS E Y F EN VENDORS  */
/* El enlace principal de Administrador (index.html -> getDashboardData)     */
/* permanece intacto y abre directo sin pedir usuario ni clave.              */
/* ========================================================================= */

/**
 * Valida Usuario (Columna E, índice 4) y Clave (Columna F, índice 5) en la pestaña 'Vendors'.
 */
function autenticarVendedorPortal_(usuarioRaw, claveRaw) {
  const uInput = String(usuarioRaw == null ? '' : usuarioRaw).trim().toLowerCase();
  const cInput = String(claveRaw == null ? '' : claveRaw).trim();

  if (!uInput || !cInput) {
    return { ok: false, error: 'Ingresa tu usuario y tu clave de acceso.' };
  }

  const sh = obtenerSpreadsheet_().getSheetByName(CFG.HOJA_VENDEDORES);
  if (!sh || sh.getLastRow() < 2) {
    return { ok: false, error: 'No se encontró la pestaña Vendors para validar tus credenciales.' };
  }

  const datos = sh.getDataRange().getValues();
  const headers = datos[0].map(function(h) { return String(h == null ? '' : h).trim(); });

  const iVend = indiceCol_(headers, 'Vendors') >= 0 ? indiceCol_(headers, 'Vendors') : CFG.COL_NOMBRE_VENDORS;
  const iTipo = indiceCol_(headers, 'Tipo de Vendedor');
  const iUser = headers.length > CFG.COL_USUARIO_VENDORS ? CFG.COL_USUARIO_VENDORS : indiceCol_(headers, 'Usuario');
  const iPass = headers.length > CFG.COL_CLAVE_VENDORS ? CFG.COL_CLAVE_VENDORS : indiceCol_(headers, 'Clave');

  if (iUser < 0 || iPass < 0) {
    return {
      ok: false,
      error: 'Faltan las columnas Usuario (Columna E) y Clave (Columna F) en la pestaña Vendors.'
    };
  }

  for (let i = 1; i < datos.length; i++) {
    const fila = datos[i];
    const nombreVend = String(fila[iVend] || '').trim();
    const tipoNorm = iTipo >= 0 ? normalizar_(fila[iTipo]) : '';
    const userCelda = String(fila[iUser] == null ? '' : fila[iUser]).trim().toLowerCase();
    const passCelda = String(fila[iPass] == null ? '' : fila[iPass]).trim();

    if (!userCelda || !passCelda) continue;
    if (userCelda === uInput && passCelda === cInput) {
      if (tipoNorm === 'inactivo') {
        return { ok: false, error: 'Tu usuario figura como inactivo en el catálogo.' };
      }
      if (!nombreVend) {
        return { ok: false, error: 'Tu fila en Vendors no tiene nombre de vendedor en la Columna B.' };
      }
      return {
        ok: true,
        vendedor: nombreVend,
        usuario: userCelda
      };
    }
  }

  return { ok: false, error: 'Usuario o clave incorrectos. Verifica tus datos e intenta de nuevo.' };
}

/**
 * Calcula la Carrera Comercial en Porcentaje (%) (Opción B: Venta Vendedor / Venta Total Empresa)
 * pre-agrupada por Año, Mes y Criterio ('vb', 'vc', 'vf'), SIN enviar ningún monto en USD ($).
 */
function construirCarreraParticipacionPct_(ventasTodas, catVend) {
  const inactivos = (catVend && catVend.inactivos) ? catVend.inactivos : {};
  const criterios = ['vb', 'vc', 'vf'];
  const resultado = { vb: {}, vc: {}, vf: {} };

  const aniosSet = {};
  const vendedoresActivosSet = {};
  ventasTodas.forEach(function(v) {
    if (v.y) aniosSet[v.y] = true;
    const vn = normalizar_(v.vend);
    if (v.vend && !inactivos[vn]) vendedoresActivosSet[v.vend] = true;
  });
  const listaAnios = Object.keys(aniosSet).map(Number);

  function calcularRankingPeriodo_(criterio, filtroAnio, filtroMes) {
    const acumPorVend = {};
    let totalEmpresa = 0;

    ventasTodas.forEach(function(v) {
      if (filtroAnio !== 'ALL' && v.y !== filtroAnio) return;
      if (filtroMes !== 'ALL' && v.m !== filtroMes) return;
      const vn = normalizar_(v.vend);
      if (inactivos[vn]) return;

      const monto = Number(v[criterio]) || 0;
      acumPorVend[v.vend] = (acumPorVend[v.vend] || 0) + monto;
      totalEmpresa += monto;
    });

    if (filtroAnio === CFG.ANIO_META || filtroAnio === 'ALL') {
      Object.keys(vendedoresActivosSet).forEach(function(nom) {
        if (acumPorVend[nom] == null) acumPorVend[nom] = 0;
      });
    }

    const lista = Object.keys(acumPorVend).map(function(nom) {
      const val = Math.max(0, acumPorVend[nom]);
      const pct = totalEmpresa > 0 ? (val / totalEmpresa) * 100 : 0;
      return {
        vendedor: nom,
        pct: Math.round(pct * 100) / 100
      };
    });

    lista.sort(function(a, b) {
      if (b.pct !== a.pct) return b.pct - a.pct;
      return a.vendedor.localeCompare(b.vendedor, 'es');
    });

    return lista;
  }

  criterios.forEach(function(crit) {
    resultado[crit]['ALL_ALL'] = calcularRankingPeriodo_(crit, 'ALL', 'ALL');
    for (let m = 1; m <= 12; m++) {
      resultado[crit]['ALL_' + m] = calcularRankingPeriodo_(crit, 'ALL', m);
    }
    listaAnios.forEach(function(y) {
      resultado[crit][y + '_ALL'] = calcularRankingPeriodo_(crit, y, 'ALL');
      for (let m = 1; m <= 12; m++) {
        const rkMes = calcularRankingPeriodo_(crit, y, m);
        if (rkMes.some(function(x) { return x.pct > 0; })) {
          resultado[crit][y + '_' + m] = rkMes;
        }
      }
    });
  });

  return resultado;
}

/**
 * Endpoint exclusivo consumido por 'vendedores.html' (enlace /vendedores en Vercel).
 * Filtra en los servidores de Google para que solo viajen las ventas y la meta
 * del vendedor autenticado (con viva = 0) más la Carrera en Porcentajes (%).
 */
function getVendedorDashboardData(forzarRecarga, auth) {
  try {
    const sesion = autenticarVendedorPortal_(auth && auth.usuario, auth && auth.clave);
    if (!sesion.ok) {
      return { ok: false, requiereLogin: true, error: sesion.error };
    }

    let ventasTodas = null;
    if (!forzarRecarga) {
      const enCache = leerDeCache_('ventas2026_v10');
      if (enCache) ventasTodas = JSON.parse(enCache);
    }
    if (!ventasTodas) {
      ventasTodas = leerVentas_();
      try { guardarEnCache_('ventas2026_v10', JSON.stringify(ventasTodas)); } catch (e) {}
    }

    const metasTodas = getMetas();
    const catVend = leerCatalogoVendedores_();
    const carreraPct = construirCarreraParticipacionPct_(ventasTodas, catVend);

    const vendNorm = normalizar_(sesion.vendedor);
    const misVentas = ventasTodas
      .filter(function(v) { return normalizar_(v.vend) === vendNorm; })
      .map(function(v) {
        const copia = Object.assign({}, v);
        copia.viva = 0;
        copia.finCred = 0;
        return copia;
      });

    const misMetasLista = (metasTodas.vendedores || []).filter(function(m) {
      return normalizar_(m.vendedor) === vendNorm;
    });
    const miTotalMeta = misMetasLista.reduce(function(a, m) { return a + (Number(m.total) || 0); }, 0);
    const tieneCiudad = misVentas.some(function(v) { return v.ciu && v.ciu !== ''; });

    return {
      ok: true,
      sesion: { rol: 'vendedor', nombre: sesion.vendedor, vendedor: sesion.vendedor, usuario: sesion.usuario },
      carreraPct: carreraPct,
      ventas: misVentas,
      metas: {
        global: Math.round(miTotalMeta * 100) / 100,
        vendedores: misMetasLista
      },
      metasRegiones: [],
      anioMeta: CFG.ANIO_META,
      tieneCiudad: tieneCiudad,
      catalogoTipos: catVend.tipoPorNombre,
      actualizado: new Date().toISOString()
    };
  } catch (err) {
    return { ok: false, error: String(err && err.message ? err.message : err) };
  }
}


/* ========================================================================= */
/* GENERADOR AUTOMÁTICO DE USUARIOS (COL. E) Y CLAVES DE 8 CARACTERES (COL. F)*/
/* Basado en el Nombre y Apellido de la Columna B ('Vendors')                */
/* ========================================================================= */

/**
 * Crea el menú superior '🔐 Accesos Vendedores' en Google Sheets.
 */
function crearMenuAccesosVendedores_() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('🔐 Accesos Vendedores')
      .addItem('Generar Usuarios y Claves Faltantes (Cols. E y F)', 'generarUsuariosYClavesVendedores')
      .addToUi();
  } catch (e) {}
}

/**
 * Construye un nombre de usuario limpio a partir del Nombre y Apellido (Columna B):
 * - Toma la inicial del primer nombre + el último apellido (ej. 'Eliezer Rea' -> 'erea',
 *   'Maria del Valle Caraballo' -> 'mcaraballo', 'Maikel Peña' -> 'mpena').
 * - Si ya existe otro vendedor con ese usuario (ej. 'Alejandra Garcia' y 'Dayana Garcia',
 *   o 'Eliezer Rea' y 'Miguel Angel Rea' si coincidiera la inicial), agrega letras
 *   adicionales del nombre o un número consecutivo para garantizar que sea 100% único.
 */
function construirUsuarioDesdeNombreColB_(nombreCompleto, mapaUsuariosExistentes) {
  const limpio = String(nombreCompleto || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // Quita tildes y convierte ñ -> n
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const partes = limpio.split(' ').filter(Boolean);
  if (!partes.length) return '';

  const primerNombre = partes[0];
  const ultimoApellido = partes.length > 1 ? partes[partes.length - 1] : '';

  // Base principal: inicial del nombre + último apellido (ej. erea, jcartaya, mcaraballo)
  let base = ultimoApellido ? (primerNombre.charAt(0) + ultimoApellido) : primerNombre;
  if (!mapaUsuariosExistentes[base]) {
    return base;
  }

  // Desempate 1: si hay segundo nombre (ej. 'Miguel Angel Rea' vs 'Maria Rea'), usar inicial 2do nombre
  if (partes.length >= 3) {
    const conSegundaInicial = primerNombre.charAt(0) + partes[1].charAt(0) + ultimoApellido;
    if (!mapaUsuariosExistentes[conSegundaInicial]) {
      return conSegundaInicial;
    }
  }

  // Desempate 2: usar primeras 2 o 3 letras del primer nombre + apellido
  for (let letras = 2; letras <= Math.min(4, primerNombre.length); letras++) {
    const candidato = primerNombre.slice(0, letras) + ultimoApellido;
    if (!mapaUsuariosExistentes[candidato]) {
      return candidato;
    }
  }

  // Desempate final numérico (ej. mgarcia2, mgarcia3...)
  let contador = 2;
  while (mapaUsuariosExistentes[base + contador]) {
    contador++;
  }
  return base + contador;
}

/**
 * Genera una clave aleatoria alfanumérica de 8 caracteres (letras mayúsculas,
 * minúsculas y números, excluyendo caracteres confusos como 0/O y 1/l/I).
 */
function generarClaveAlfanumerica8_(longitud) {
  const tam = longitud || CFG.LONGITUD_CLAVE_VEND || 8;
  const mayus = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const minus = 'abcdefghijkmnopqrstuvwxyz';
  const nums  = '23456789';
  const todos = mayus + minus + nums;

  // Aseguramos al menos 1 mayúscula, 1 minúscula y 2 números para buena seguridad
  const chars = [
    mayus.charAt(Math.floor(Math.random() * mayus.length)),
    minus.charAt(Math.floor(Math.random() * minus.length)),
    nums.charAt(Math.floor(Math.random() * nums.length)),
    nums.charAt(Math.floor(Math.random() * nums.length))
  ];
  while (chars.length < tam) {
    chars.push(todos.charAt(Math.floor(Math.random() * todos.length)));
  }

  // Mezclar posiciones aleatoriamente (algoritmo Fisher-Yates)
  for (let i = chars.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

/**
 * Lee la Columna B ('Vendors') de la pestaña 'Vendors' y rellena automáticamente
 * los Usuarios faltantes en la Columna E y las Claves de 8 dígitos alfanuméricos
 * en la Columna F, respetando los que ya estén creados e ignorando códigos tipo 'V-0005' o Inactivos.
 */
function generarUsuariosYClavesVendedores() {
  const ss = obtenerSpreadsheet_();
  const sh = ss.getSheetByName(CFG.HOJA_VENDEDORES);
  if (!sh) {
    throw new Error('No se encontró la pestaña "' + CFG.HOJA_VENDEDORES + '".');
  }

  const colNombre = CFG.COL_NOMBRE_VENDORS + 1;   // Columna B (2 en base 1)
  const colUsuario = CFG.COL_USUARIO_VENDORS + 1; // Columna E (5 en base 1)
  const colClave = CFG.COL_CLAVE_VENDORS + 1;     // Columna F (6 en base 1)

  // Asegurar encabezados en E1 ('Usuario') y F1 ('Clave') respetando el estilo oscuro de la fila 1
  const encE = String(sh.getRange(1, colUsuario).getValue() || '').trim();
  const encF = String(sh.getRange(1, colClave).getValue() || '').trim();
  if (!encE) sh.getRange(1, colUsuario).setValue('Usuario');
  if (!encF) sh.getRange(1, colClave).setValue('Clave');
  sh.getRange(1, colUsuario, 1, 2)
    .setFontWeight('bold')
    .setBackground('#0f172a')
    .setFontColor('#ffffff')
    .setHorizontalAlignment('center');

  const ultimaFila = sh.getLastRow();
  if (ultimaFila < 2) return { creados: 0 };

  // Forzar formato texto plano ('@') en Columnas E y F para que Sheets no altere ninguna clave
  sh.getRange(2, colUsuario, ultimaFila - 1, 2).setNumberFormat('@');

  const maxCol = Math.max(sh.getLastColumn(), colClave);
  const datos = sh.getRange(1, 1, ultimaFila, maxCol).getValues();
  const headers = datos[0].map(function(h) { return String(h == null ? '' : h).trim(); });

  const idxNom = CFG.COL_NOMBRE_VENDORS; // Columna B exacta (índice 1)
  const idxTipo = indiceCol_(headers, 'Tipo de Vendedor');
  const idxUsr = CFG.COL_USUARIO_VENDORS; // Columna E exacta (índice 4)
  const idxPwd = CFG.COL_CLAVE_VENDORS;   // Columna F exacta (índice 5)

  // 1ª pasada: registrar todos los usuarios que ya existan en la Columna E para no duplicarlos
  const usuariosOcupados = {};
  for (let i = 1; i < datos.length; i++) {
    const uExistente = String(datos[i][idxUsr] == null ? '' : datos[i][idxUsr]).trim().toLowerCase();
    if (uExistente) usuariosOcupados[uExistente] = true;
  }

  // 2ª pasada: generar únicamente los usuarios o claves faltantes en filas válidas
  const nuevosValoresEF = [];
  let generados = 0;

  for (let i = 1; i < datos.length; i++) {
    const r = datos[i];
    const nombreColB = String(r[idxNom] == null ? '' : r[idxNom]).trim();
    const tipoVend = idxTipo >= 0 ? normalizar_(r[idxTipo]) : '';
    let usrActual = String(r[idxUsr] == null ? '' : r[idxUsr]).trim().toLowerCase();
    let pwdActual = String(r[idxPwd] == null ? '' : r[idxPwd]).trim();

    // Ignorar filas vacías, códigos placeholder como 'V-0005' / 'V-0007' y vendedores 'Inactivo'
    const esCodigoVacio = /^v-\d+$/i.test(nombreColB);
    const esInactivo = tipoVend === 'inactivo';

    if (nombreColB && !esCodigoVacio && !esInactivo) {
      let cambioEnFila = false;
      if (!usrActual) {
        usrActual = construirUsuarioDesdeNombreColB_(nombreColB, usuariosOcupados);
        if (usrActual) {
          usuariosOcupados[usrActual] = true;
          cambioEnFila = true;
        }
      }
      if (!pwdActual && usrActual) {
        pwdActual = generarClaveAlfanumerica8_(CFG.LONGITUD_CLAVE_VEND);
        cambioEnFila = true;
      }
      if (cambioEnFila) generados++;
    }

    nuevosValoresEF.push([usrActual, pwdActual]);
  }

  // Escritura masiva en una sola operación sobre las Columnas E y F
  if (nuevosValoresEF.length > 0) {
    sh.getRange(2, colUsuario, nuevosValoresEF.length, 2).setValues(nuevosValoresEF);
    sh.setColumnWidth(colUsuario, 155);
    sh.setColumnWidth(colClave, 135);
  }

  SpreadsheetApp.flush();

  try {
    SpreadsheetApp.getUi().alert(
      '🔐 Accesos de Vendedores Listos',
      'Proceso completado en la pestaña "Vendors":\n\n' +
      '• Nuevas credenciales generadas: ' + generados + '\n' +
      '• Columna E: Usuario (basado en Nombre y Apellido de Columna B)\n' +
      '• Columna F: Clave alfanumérica de 8 caracteres\n\n' +
      '(Los usuarios previos se respetaron intactos y los códigos tipo V-0005 fueron omitidos).',
      SpreadsheetApp.getUi().ButtonSet.OK
    );
  } catch (e) {
    Logger.log('Credenciales generadas en Vendors (Cols E y F): ' + generados);
  }

  return { ok: true, generados: generados };
}
