/**
 * ============================================================================
 *  CONFIGURACIÓN DE CONEXIÓN VERCEL <-> GOOGLE APPS SCRIPT
 * ============================================================================
 *  Instrucciones:
 *  1. Despliega 'apps-script/Code.gs' en tu Google Sheet como "Aplicación web"
 *     con acceso para "Cualquier persona" (Anyone).
 *  2. Copia la URL que termina en '/exec' y pégala en APPS_SCRIPT_URL.
 *  3. Opcional: Si deseas pedir un PIN numérico al abrir el dashboard, escríbelo
 *     en PIN_ACCESO (ej. '2026'). Déjalo vacío ('') para abrir directamente.
 *  4. Opcional: Si configuras API_TOKEN aquí, pon exactamente el mismo texto
 *     en CFG.API_TOKEN dentro de Code.gs.
 * ============================================================================
 */
window.DASHBOARD_CONFIG = {
  APPS_SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbw3RH6OnTRR5qt7cW9mJDpr3GB4tpb8n_oc4YQwTOllMYg2Wp3KC19_wKCduN1VlrSSqQ/exec',
  API_TOKEN: '',
  PIN_ACCESO: ''
};
