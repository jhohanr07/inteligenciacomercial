/**
 * ============================================================================
 *  MÓDULO INDEPENDIENTE: ESTACIONALIDAD E INTELIGENCIA DE METAS 2027
 *  Archivo: EstacionalidadMeta.gs (Adaptado a formato Español con ';' y sin Merge)
 * ============================================================================
 */

const CFG_EST = {
  NOMBRE_HOJA: 'Estacionalidad',
  ANIO_CORTE: 2026,
  ANIO_PROYECCION: 2027,
  SEP_FORMULA: ';',
  CREC_PESIMISTA: -0.05,
  CREC_REALISTA:   0.15,
  CREC_OPTIMISTA:  0.30,
  MIN_MESES_ANIO_COMPLETO: 9
};

const MESES_EST = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];

function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('📊 Estacionalidad 2027')
      .addItem('Generar / Actualizar Hoja Estacionalidad', 'generarHojaEstacionalidadMeta')
      .addToUi();
    if (typeof crearMenuAccesosVendedores_ === 'function') {
      crearMenuAccesosVendedores_();
    }
  } catch (e) {}
}

function generarHojaEstacionalidadMeta() {
  const ss = typeof obtenerSpreadsheet_ === 'function'
    ? obtenerSpreadsheet_()
    : SpreadsheetApp.getActiveSpreadsheet();

  const ventas = typeof leerVentas_ === 'function'
    ? leerVentas_()
    : leerVentasRespaldoEst_(ss);

  if (!ventas || !ventas.length) {
    throw new Error('No se encontraron ventas con estatus "Sold" en la pestaña Sales.');
  }

  const hojaPrevia = ss.getSheetByName(CFG_EST.NOMBRE_HOJA);
  const configUsuario = rescatarInputsPreviosEst_(hojaPrevia);
  const matrizDatos = agruparVentasPorAnioMesEst_(ventas);

  let sh = hojaPrevia;
  if (!sh) {
    sh = ss.insertSheet(CFG_EST.NOMBRE_HOJA);
  } else {
    sh.setFrozenRows(0);
    sh.setFrozenColumns(0);
    sh.getCharts().forEach(function(ch) { sh.removeChart(ch); });
    sh.clear();
  }

  sh.setHiddenGridlines(false);
  sh.setColumnWidth(1, 245);
  for (let c = 2; c <= 13; c++) sh.setColumnWidth(c, 92);
  sh.setColumnWidth(14, 130);

  pintarBarraTituloEst_(
    sh, 1,
    'MODELO DE ESTACIONALIDAD HISTÓRICA Y PROYECCIÓN DE METAS ' + CFG_EST.ANIO_PROYECCION + ' (PESIMISTA · REALISTA · OPTIMISTA)',
    '#0f172a', '#ffffff', 11, 34
  );

  sh.getRange(2, 1, 1, 14).setBackground('#f8fafc');
  sh.getRange(2, 1)
    .setValue('💡 Celdas en amarillo suave son editables: agrega eventos por mes (Congresos, Llegada de Equipos) y ajusta % de escenarios.')
    .setFontColor('#475569')
    .setFontStyle('italic')
    .setFontSize(9)
    .setWrap(false);
  sh.setRowHeight(2, 24);

  const resUSD = construirBloqueEstacionalidad_(sh, 4, {
    tituloUnidad: 'DÓLARES USD (COLUMNA R - BASE IMPONIBLE)',
    etiquetaFila: 'Vtas (USD)',
    formatoNumero: '$#,##0',
    esMoneda: true,
    datosPorAnio: matrizDatos.usd,
    aniosBase: matrizDatos.aniosBase,
    ultimoMesCorte: matrizDatos.ultimoMesCorte,
    inputsGuardados: configUsuario.usd
  });

  const filaInicioUnidades = resUSD.filaFin + 26;
  const resUnid = construirBloqueEstacionalidad_(sh, filaInicioUnidades, {
    tituloUnidad: 'UNIDADES DE EQUIPOS MÉDICOS (DEVICE)',
    etiquetaFila: 'Vtas (unid)',
    formatoNumero: '#,##0',
    esMoneda: false,
    datosPorAnio: matrizDatos.unid,
    aniosBase: matrizDatos.aniosBase,
    ultimoMesCorte: matrizDatos.ultimoMesCorte,
    inputsGuardados: configUsuario.unid
  });

  insertarGraficosBloqueEst_(sh, resUSD, resUSD.filaFin + 2, 'USD');
  insertarGraficosBloqueEst_(sh, resUnid, resUnid.filaFin + 2, 'Unidades');

  sh.setFrozenRows(2);
  sh.setFrozenColumns(1);
  SpreadsheetApp.flush();
}

function agruparVentasPorAnioMesEst_(ventas) {
  const usd = {};
  const unid = {};

  ventas.forEach(function(v) {
    const y = Number(v.y);
    const m = Number(v.m);
    if (!y || m < 1 || m > 12) return;

    if (!usd[y]) usd[y] = new Array(12).fill(0);
    if (!unid[y]) unid[y] = new Array(12).fill(0);

    usd[y][m - 1] += (Number(v.vb) || 0);
    unid[y][m - 1] += (Number(v.dev) || 0);
  });

  const todosAnios = Object.keys(usd).map(Number).sort(function(a, b) { return a - b; });

  let aniosBase = todosAnios.filter(function(y) {
    if (y >= CFG_EST.ANIO_CORTE) return false;
    const mesesConMovimiento = usd[y].filter(function(val) { return val > 0; }).length;
    return mesesConMovimiento >= CFG_EST.MIN_MESES_ANIO_COMPLETO;
  });

  if (aniosBase.length === 0) {
    aniosBase = todosAnios.filter(function(y) { return y < CFG_EST.ANIO_CORTE; });
  }
  if (aniosBase.length === 0) {
    aniosBase = [CFG_EST.ANIO_CORTE];
  }

  let ultimoMesCorte = 0;
  if (usd[CFG_EST.ANIO_CORTE]) {
    usd[CFG_EST.ANIO_CORTE].forEach(function(monto, idx) {
      if (monto > 0) ultimoMesCorte = idx + 1;
    });
  }
  if (ultimoMesCorte === 0) ultimoMesCorte = 12;

  return {
    usd: usd,
    unid: unid,
    aniosBase: aniosBase,
    ultimoMesCorte: ultimoMesCorte
  };
}

function construirBloqueEstacionalidad_(sh, filaInicial, cfg) {
  const S = CFG_EST.SEP_FORMULA;
  let r = filaInicial;
  const textoAniosBase = cfg.aniosBase.join(' - ');

  pintarBarraTituloEst_(
    sh, r,
    '▋ MODELO ESTACIONAL EN ' + cfg.tituloUnidad,
    '#1e293b', '#ffffff', 10.5, 26
  );
  r += 2;

  const filasValoresAniosBase = [];

  cfg.aniosBase.forEach(function(anio) {
    sh.getRange(r, 1).setValue('VENTAS AÑO ' + anio + ' - ' + cfg.tituloUnidad)
      .setFontWeight('bold').setFontColor('#0f172a').setWrap(false);
    r++;

    pintarEncabezadoMesesEst_(sh, r, 'Total');
    r++;

    const valoresMes = (cfg.datosPorAnio[anio] || new Array(12).fill(0)).map(function(v) {
      return Math.round(v * 100) / 100;
    });
    sh.getRange(r, 1).setValue(cfg.etiquetaFila).setFontWeight('bold');
    sh.getRange(r, 2, 1, 12).setValues([valoresMes]).setNumberFormat(cfg.formatoNumero);
    sh.getRange(r, 14).setFormula('=SUM(B' + r + ':M' + r + ')')
      .setFontWeight('bold').setNumberFormat(cfg.formatoNumero).setBackground('#f8fafc');

    filasValoresAniosBase.push(r);
    r += 2;
  });

  const datosCorte = cfg.datosPorAnio[CFG_EST.ANIO_CORTE] || new Array(12).fill(0);
  const nombreUltimoMes = MESES_EST[cfg.ultimoMesCorte - 1].toUpperCase();

  sh.getRange(r, 1).setValue('VENTAS A ' + nombreUltimoMes + ' ' + CFG_EST.ANIO_CORTE + ' - ' + cfg.tituloUnidad)
    .setFontWeight('bold').setFontColor('#1d4ed8').setWrap(false);
  r++;

  pintarEncabezadoMesesEst_(sh, r, 'Total Corte');
  r++;

  const filaVentasCorte = r;
  const filaCorteValores = datosCorte.map(function(v, idx) {
    return idx < cfg.ultimoMesCorte ? Math.round(v * 100) / 100 : '';
  });
  sh.getRange(r, 1).setValue(cfg.etiquetaFila).setFontWeight('bold');
  sh.getRange(r, 2, 1, 12).setValues([filaCorteValores]).setNumberFormat(cfg.formatoNumero);
  sh.getRange(r, 14).setFormula('=SUM(B' + r + ':M' + r + ')')
    .setFontWeight('bold').setBackground('#fef08a').setNumberFormat(cfg.formatoNumero);
  r += 2;

  sh.getRange(r, 1)
    .setValue('ÍNDICE ESTACIONALIDAD - BASE: ' + textoAniosBase)
    .setFontWeight('bold').setFontSize(10.5).setFontColor('#1e3a8a').setWrap(false);
  r++;

  pintarEncabezadoMesesEst_(sh, r, 'Prom. Gral.');
  r++;

  const filaPromedio = r;
  sh.getRange(r, 1).setValue('Promedio').setFontWeight('bold');
  const formulasPromMes = [];
  for (let col = 2; col <= 13; col++) {
    const letra = letraColEst_(col);
    const refs = filasValoresAniosBase.map(function(fAnio) { return letra + fAnio; }).join(S);
    formulasPromMes.push('=AVERAGE(' + refs + ')');
  }
  sh.getRange(r, 2, 1, 12).setFormulas([formulasPromMes]).setNumberFormat(cfg.formatoNumero);
  sh.getRange(r, 14).setFormula('=AVERAGE(B' + r + ':M' + r + ')')
    .setFontWeight('bold').setNumberFormat(cfg.formatoNumero).setBackground('#f1f5f9');
  r++;

  const filaIndices = r;
  sh.getRange(r, 1).setValue('Índices').setFontWeight('bold').setBackground('#e2e8f0');
  const formulasIndices = [];
  for (let col = 2; col <= 13; col++) {
    const letra = letraColEst_(col);
    formulasIndices.push('=IFERROR(' + letra + filaPromedio + '/$N$' + filaPromedio + S + '1)');
  }
  sh.getRange(r, 2, 1, 12).setFormulas([formulasIndices])
    .setNumberFormat('0.00').setFontWeight('bold').setBackground('#f8fafc')
    .setBorder(true, true, true, true, true, true, '#94a3b8', SpreadsheetApp.BorderStyle.SOLID);

  sh.getRange(r, 14).setFormula('=SUM(B' + r + ':M' + r + ')')
    .setNumberFormat('0.00').setFontWeight('bold').setBackground('#dcfce7').setFontColor('#166534')
    .setBorder(true, true, true, true, false, false, '#166534', SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
  r += 2;

  const filaMax = r;
  const filaMin = r + 1;
  sh.getRange(filaMax, 1).setValue('Máximo').setFontWeight('bold');
  sh.getRange(filaMin, 1).setValue('Mínimo').setFontWeight('bold');

  const fMaxArr = [], fMinArr = [];
  for (let col = 2; col <= 13; col++) {
    const letra = letraColEst_(col);
    fMaxArr.push('=IF(' + letra + filaIndices + '=MAX($B$' + filaIndices + ':$M$' + filaIndices + ')' + S + letra + filaIndices + S + '"")');
    fMinArr.push('=IF(' + letra + filaIndices + '=MIN($B$' + filaIndices + ':$M$' + filaIndices + ')' + S + letra + filaIndices + S + '"")');
  }
  sh.getRange(filaMax, 2, 1, 12).setFormulas([fMaxArr]).setNumberFormat('0.00').setBackground('#fefce8').setFontWeight('bold').setFontColor('#15803d');
  sh.getRange(filaMin, 2, 1, 12).setFormulas([fMinArr]).setNumberFormat('0.00').setBackground('#fefce8').setFontWeight('bold').setFontColor('#b91c1c');
  sh.getRange(filaMax, 1, 2, 13).setBorder(true, true, true, true, true, true, '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID);
  r += 3;

  const letraUltimoMes = letraColEst_(1 + cfg.ultimoMesCorte);
  sh.getRange(r, 1).setValue('PROYECCIÓN CIERRE ' + CFG_EST.ANIO_CORTE + ' (BASE ESTACIONAL)')
    .setFontWeight('bold').setFontColor('#0f172a').setWrap(false);
  r++;

  const filaAcumCorte = r;
  sh.getRange(r, 1).setValue('Ventas a ' + MESES_EST[cfg.ultimoMesCorte - 1] + ' ' + CFG_EST.ANIO_CORTE).setFontWeight('bold');
  sh.getRange(r, 2).setFormula('=SUM(B' + filaVentasCorte + ':' + letraUltimoMes + filaVentasCorte + ')')
    .setNumberFormat(cfg.formatoNumero).setFontWeight('bold').setBackground('#eff6ff')
    .setBorder(true, true, true, true, false, false, '#2563eb', SpreadsheetApp.BorderStyle.SOLID);
  r++;

  const filaSumaIndCorte = r;
  sh.getRange(r, 1).setValue('Suma Índices (' + MESES_EST[0] + '-' + MESES_EST[cfg.ultimoMesCorte - 1] + ')').setFontWeight('bold');
  sh.getRange(r, 2).setFormula('=SUM(B' + filaIndices + ':' + letraUltimoMes + filaIndices + ')')
    .setNumberFormat('0.00').setFontWeight('bold').setBackground('#fff1f2')
    .setBorder(true, true, true, true, false, false, '#e11d48', SpreadsheetApp.BorderStyle.SOLID);
  r++;

  const filaCierreAnualizado = r;
  sh.getRange(r, 1).setValue('Cierre Proyectado ' + CFG_EST.ANIO_CORTE + ' (Base 2027)')
    .setFontWeight('bold').setFontColor('#c2410c');
  sh.getRange(r, 2).setFormula('=IFERROR(ROUND(B' + filaAcumCorte + '/B' + filaSumaIndCorte + '*12' + S + '0)' + S + '0)')
    .setNumberFormat(cfg.formatoNumero).setFontWeight('bold').setBackground('#ffedd5')
    .setBorder(true, true, true, true, false, false, '#ea580c', SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
  sh.getRange(r, 3)
    .setValue('← Fórmula: =SI.ERROR(REDONDEAR(Ventas Corte / Suma Índices * 12; 0); 0) · Editable si deseas otra base.')
    .setFontSize(8.5).setFontColor('#64748b').setFontStyle('italic').setWrap(false);
  r += 2;

  pintarBarraTituloEst_(
    sh, r,
    '📅 CALENDARIO DE EVENTOS COMERCIALES ' + CFG_EST.ANIO_PROYECCION + ' (LLEGADA DE EQUIPOS, CONGRESOS, JORNADAS - CELDAS AMARILLAS EDITABLES)',
    '#0f172a', '#ffffff', 9.5, 25
  );
  r++;

  pintarEncabezadoMesesEst_(sh, r, 'Resumen Eventos');
  r++;

  const filaNombreEvento = r;
  const filaImpulsoPct   = r + 1;
  const filaImpulsoFijo  = r + 2;

  const evNombres = (cfg.inputsGuardados && cfg.inputsGuardados.nombres) ||
    ['', '', 'Llegada Equipos Q1', '', 'Congreso Médico', '', '', 'Llegada Equipos Q3', 'Congreso Especialidad', 'Jornada Comercial', '', 'Cierre Fiscal'];
  const evPct = (cfg.inputsGuardados && cfg.inputsGuardados.pcts) ||
    new Array(12).fill(0);
  const evFijo = (cfg.inputsGuardados && cfg.inputsGuardados.fijos) ||
    new Array(12).fill(0);

  sh.getRange(filaNombreEvento, 1).setValue('Evento Comercial (Texto)').setFontWeight('bold');
  sh.getRange(filaNombreEvento, 2, 1, 12).setValues([evNombres])
    .setBackground('#fef9c3').setHorizontalAlignment('center').setFontSize(8.5).setWrap(true);
  sh.getRange(filaNombreEvento, 14).setFormula('=COUNTA(B' + filaNombreEvento + ':M' + filaNombreEvento + ')&" meses c/evento"')
    .setHorizontalAlignment('center').setFontColor('#475569');

  sh.getRange(filaImpulsoPct, 1).setValue('Impulso Evento (+% sobre el mes)').setFontWeight('bold');
  sh.getRange(filaImpulsoPct, 2, 1, 12).setValues([evPct])
    .setNumberFormat('+0.0%;-0.0%;0.0%').setBackground('#fef9c3').setFontWeight('bold').setFontColor('#0369a1');
  sh.getRange(filaImpulsoPct, 14).setFormula('=AVERAGE(B' + filaImpulsoPct + ':M' + filaImpulsoPct + ')')
    .setNumberFormat('+0.0%;-0.0%;0.0%').setBackground('#f1f5f9');

  sh.getRange(filaImpulsoFijo, 1).setValue('Adicional Fijo Evento (+' + (cfg.esMoneda ? 'USD' : 'Unid') + ')').setFontWeight('bold');
  sh.getRange(filaImpulsoFijo, 2, 1, 12).setValues([evFijo])
    .setNumberFormat(cfg.formatoNumero).setBackground('#fef9c3').setFontWeight('bold').setFontColor('#047857');
  sh.getRange(filaImpulsoFijo, 14).setFormula('=SUM(B' + filaImpulsoFijo + ':M' + filaImpulsoFijo + ')')
    .setNumberFormat(cfg.formatoNumero).setFontWeight('bold').setBackground('#f1f5f9');

  sh.getRange(filaNombreEvento, 1, 3, 14)
    .setBorder(true, true, true, true, true, true, '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID);
  r += 4;

  sh.getRange(r, 1)
    .setValue('🎯 PARÁMETROS DE CRECIMIENTO ANUAL ' + CFG_EST.ANIO_PROYECCION + ' (EDITABLES)')
    .setFontWeight('bold').setFontColor('#0f172a').setWrap(false);
  r++;

  sh.getRange(r, 1, 1, 4).setValues([['Escenario', '% Crecimiento vs. 2026', 'Base Anual Sin Eventos', 'Promedio Mensual Base']])
    .setBackground('#e2e8f0').setFontWeight('bold').setHorizontalAlignment('center');
  r++;

  const tasasDef = (cfg.inputsGuardados && cfg.inputsGuardados.tasas) ||
    [CFG_EST.CREC_PESIMISTA, CFG_EST.CREC_REALISTA, CFG_EST.CREC_OPTIMISTA];

  const configEscenarios = [
    { nombre: 'Escenario Pesimista', tasa: tasasDef[0], bgFila: '#fff1f2', colorTxt: '#9f1239' },
    { nombre: 'Escenario Realista (Meta Sugerida)', tasa: tasasDef[1], bgFila: '#eff6ff', colorTxt: '#1e40af' },
    { nombre: 'Escenario Optimista', tasa: tasasDef[2], bgFila: '#ecfdf5', colorTxt: '#065f46' }
  ];

  const filasParamEscenario = [];
  configEscenarios.forEach(function(esc) {
    sh.getRange(r, 1).setValue(esc.nombre).setFontWeight('bold').setFontColor(esc.colorTxt);
    sh.getRange(r, 2).setValue(esc.tasa).setNumberFormat('+0.0%;-0.0%;0.0%').setBackground('#fef9c3').setFontWeight('bold');
    sh.getRange(r, 3).setFormula('=ROUND($B$' + filaCierreAnualizado + '*(1+B' + r + ')' + S + '0)').setNumberFormat(cfg.formatoNumero);
    sh.getRange(r, 4).setFormula('=C' + r + '/12').setNumberFormat(cfg.formatoNumero);
    filasParamEscenario.push(r);
    r++;
  });
  sh.getRange(r - 3, 1, 3, 4).setBorder(true, true, true, true, true, true, '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID);
  r++;

  pintarBarraTituloEst_(
    sh, r,
    '🚀 PROYECCIÓN MENSUAL ESTACIONAL DE METAS ' + CFG_EST.ANIO_PROYECCION + ' CON EVENTOS (' + cfg.tituloUnidad + ')',
    '#0f172a', '#ffffff', 9.5, 25
  );
  r++;

  const filaHeaderEscenarios = r;
  pintarEncabezadoMesesEst_(sh, r, 'META ANUAL ' + CFG_EST.ANIO_PROYECCION);
  r++;

  const filasEscenariosResultado = [];
  configEscenarios.forEach(function(esc, idxEsc) {
    const filaParam = filasParamEscenario[idxEsc];
    sh.getRange(r, 1).setValue(esc.nombre).setFontWeight('bold').setBackground(esc.bgFila).setFontColor(esc.colorTxt);

    const formulasMes2027 = [];
    for (let col = 2; col <= 13; col++) {
      const letra = letraColEst_(col);
      formulasMes2027.push(
        '=ROUND((($D$' + filaParam + '*' + letra + '$' + filaIndices + ')*(1+' + letra + '$' + filaImpulsoPct + '))+' + letra + '$' + filaImpulsoFijo + S + '0)'
      );
    }
    sh.getRange(r, 2, 1, 12).setFormulas([formulasMes2027])
      .setNumberFormat(cfg.formatoNumero).setBackground(esc.bgFila).setFontWeight(idxEsc === 1 ? 'bold' : 'normal');

    sh.getRange(r, 14).setFormula('=SUM(B' + r + ':M' + r + ')')
      .setNumberFormat(cfg.formatoNumero).setFontWeight('bold').setBackground(esc.bgFila).setFontColor(esc.colorTxt);

    filasEscenariosResultado.push(r);
    r++;
  });

  sh.getRange(filaHeaderEscenarios, 1, 4, 14)
    .setBorder(true, true, true, true, true, true, '#94a3b8', SpreadsheetApp.BorderStyle.SOLID);

  const filaAuxHeader = r + 1;
  const filaAuxNormal = r + 2;
  const filaAuxMax    = r + 3;
  const filaAuxMin    = r + 4;

  sh.getRange(filaAuxHeader, 1, 1, 13).setValues([['Serie'].concat(MESES_EST)]);
  sh.getRange(filaAuxNormal, 1).setValue('Índice Estacional');
  sh.getRange(filaAuxMax, 1).setValue('Pico Máximo');
  sh.getRange(filaAuxMin, 1).setValue('Valle Mínimo');

  const fNorm = [], fMx = [], fMn = [];
  for (let col = 2; col <= 13; col++) {
    const L = letraColEst_(col);
    fMx.push('=IF(' + L + filaIndices + '=MAX($B$' + filaIndices + ':$M$' + filaIndices + ')' + S + L + filaIndices + S + '0)');
    fMn.push('=IF(AND(' + L + filaIndices + '=MIN($B$' + filaIndices + ':$M$' + filaIndices + ')' + S + L + filaIndices + '<>MAX($B$' + filaIndices + ':$M$' + filaIndices + '))' + S + L + filaIndices + S + '0)');
    fNorm.push('=IF(AND(' + L + filaAuxMax + '=0' + S + L + filaAuxMin + '=0)' + S + L + filaIndices + S + '0)');
  }
  sh.getRange(filaAuxNormal, 2, 1, 12).setFormulas([fNorm]).setNumberFormat('0.00');
  sh.getRange(filaAuxMax, 2, 1, 12).setFormulas([fMx]).setNumberFormat('0.00');
  sh.getRange(filaAuxMin, 2, 1, 12).setFormulas([fMn]).setNumberFormat('0.00');
  sh.hideRows(filaAuxHeader, 4);

  return {
    textoAniosBase: textoAniosBase,
    filaHeaderEscenarios: filaHeaderEscenarios,
    filasEscenariosResultado: filasEscenariosResultado,
    filaAuxHeader: filaAuxHeader,
    filaFin: filaAuxMin
  };
}

function insertarGraficosBloqueEst_(sh, infoBloque, filaDestinoGrafico, etiquetaCorta) {
  const rangoIndice = sh.getRange(infoBloque.filaAuxHeader, 1, 4, 13);
  const chartIndice = sh.newChart()
    .setChartType(Charts.ChartType.COLUMN)
    .addRange(rangoIndice)
    .setTransposeRowsAndColumns(true)
    .setNumHeaders(1)
    .setOption('isStacked', true)
    .setOption('title', 'ÍNDICE DE ESTACIONALIDAD (' + etiquetaCorta + ') - BASE: ' + infoBloque.textoAniosBase)
    .setOption('titleTextStyle', { bold: true, fontSize: 12, color: '#0f172a' })
    .setOption('legend', { position: 'top' })
    .setOption('colors', ['#3b82f6', '#16a34a', '#dc2626'])
    .setOption('vAxis', { minValue: 0 })
    .setOption('width', 640)
    .setOption('height', 360)
    .setPosition(filaDestinoGrafico, 1, 0, 0)
    .build();
  sh.insertChart(chartIndice);

  const rangoEscenarios = sh.getRange(infoBloque.filaHeaderEscenarios, 1, 4, 13);
  const chartEscenarios = sh.newChart()
    .setChartType(Charts.ChartType.LINE)
    .addRange(rangoEscenarios)
    .setTransposeRowsAndColumns(true)
    .setNumHeaders(1)
    .setOption('title', 'PROYECCIÓN METAS ' + CFG_EST.ANIO_PROYECCION + ' CON EVENTOS (' + etiquetaCorta + ')')
    .setOption('titleTextStyle', { bold: true, fontSize: 12, color: '#0f172a' })
    .setOption('legend', { position: 'top' })
    .setOption('curveType', 'function')
    .setOption('pointSize', 5)
    .setOption('colors', ['#f43f5e', '#2563eb', '#10b981'])
    .setOption('width', 640)
    .setOption('height', 360)
    .setPosition(filaDestinoGrafico, 8, 0, 0)
    .build();
  sh.insertChart(chartEscenarios);
}

function pintarBarraTituloEst_(sh, fila, texto, colorFondo, colorTexto, tamFuente, altoFila) {
  sh.getRange(fila, 1, 1, 14)
    .setBackground(colorFondo)
    .setVerticalAlignment('middle');
  sh.getRange(fila, 1)
    .setValue(texto)
    .setFontColor(colorTexto)
    .setFontWeight('bold')
    .setFontSize(tamFuente || 10)
    .setHorizontalAlignment('left')
    .setWrap(false);
  if (altoFila) sh.setRowHeight(fila, altoFila);
}

function pintarEncabezadoMesesEst_(sh, fila, tituloColN) {
  const encabezados = ['Concepto'].concat(MESES_EST, [tituloColN]);
  sh.getRange(fila, 1, 1, 14)
    .setValues([encabezados])
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setBackground('#f1f5f9')
    .setFontColor('#1e293b')
    .setBorder(false, false, true, false, false, false, '#2563eb', SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
}

function letraColEst_(numColumna) {
  let temp = '', letra = '';
  while (numColumna > 0) {
    temp = (numColumna - 1) % 26;
    letra = String.fromCharCode(temp + 65) + letra;
    numColumna = (numColumna - temp - 1) / 26;
  }
  return letra;
}

function rescatarInputsPreviosEst_(sh) {
  const res = { usd: null, unid: null };
  if (!sh || sh.getLastRow() < 10) return res;

  try {
    const todo = sh.getDataRange().getValues();
    const bloquesEncontrados = [];

    for (let i = 0; i < todo.length; i++) {
      const etq = String(todo[i][0] || '').trim();
      if (etq === 'Evento Comercial (Texto)' && i + 2 < todo.length) {
        const nombres = todo[i].slice(1, 13).map(function(x) { return String(x || ''); });
        const pcts = todo[i + 1].slice(1, 13).map(function(x) { return Number(x) || 0; });
        const fijos = todo[i + 2].slice(1, 13).map(function(x) { return Number(x) || 0; });

        let tasas = [CFG_EST.CREC_PESIMISTA, CFG_EST.CREC_REALISTA, CFG_EST.CREC_OPTIMISTA];
        for (let k = i + 3; k < Math.min(todo.length - 2, i + 12); k++) {
          if (String(todo[k][0] || '').indexOf('Escenario Pesimista') === 0) {
            tasas = [
              Number(todo[k][1]) || 0,
              Number(todo[k + 1][1]) || 0,
              Number(todo[k + 2][1]) || 0
            ];
            break;
          }
        }
        bloquesEncontrados.push({ nombres: nombres, pcts: pcts, fijos: fijos, tasas: tasas });
      }
    }

    if (bloquesEncontrados[0]) res.usd = bloquesEncontrados[0];
    if (bloquesEncontrados[1]) res.unid = bloquesEncontrados[1];
  } catch (e) {}
  return res;
}

function leerVentasRespaldoEst_(ss) {
  const sh = ss.getSheetByName('Sales');
  if (!sh) throw new Error('No existe la pestaña "Sales".');
  const datos = sh.getDataRange().getValues();
  if (datos.length < 2) return [];
  const mapaMes = {
    january:1, february:2, march:3, april:4, may:5, june:6, july:7, august:8, september:9, october:10, november:11, december:12,
    enero:1, febrero:2, marzo:3, abril:4, mayo:5, junio:6, julio:7, agosto:8, septiembre:9, setiembre:9, octubre:10, noviembre:11, diciembre:12
  };
  const headers = datos[0].map(function(h) { return String(h || '').trim().toLowerCase(); });
  const iStatus = headers.indexOf('status');
  const iCat = headers.indexOf('category');
  const salida = [];

  for (let i = 1; i < datos.length; i++) {
    const r = datos[i];
    if (iStatus >= 0 && String(r[iStatus] || '').trim().toLowerCase() !== 'sold') continue;
    const iLinea = headers.indexOf('linea') >= 0 ? headers.indexOf('linea') : 11;
    const valLin = String(r[iLinea] || '').trim().toLowerCase();
    if (valLin === 'others' || valLin === 'other' || valLin.indexOf('printer') >= 0) continue;
    const anio = Math.round(Number(r[0]) || 0);
    const mesTxt = String(r[2] || '').trim().toLowerCase();
    const mes = mapaMes[mesTxt] || 0;
    const vb = parseFloat(String(r[17] || '0').replace(/[^0-9.\-]/g, '')) || 0;
    if (!anio || !mes || vb === 0) continue;
    const esDev = iCat < 0 || String(r[iCat] || '').trim().toLowerCase() === 'device';
    salida.push({ y: anio, m: mes, vb: vb, dev: esDev ? (vb < 0 ? -1 : 1) : 0 });
  }
  return salida;
}
