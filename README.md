# Dashboard Ejecutivo de Inteligencia Comercial 2026 (Vercel + Google Sheets)

Este proyecto contiene todo el código fuente necesario para alojar el **Dashboard Ejecutivo Comercial 2026** en **GitHub + Vercel**, conectado en vivo a tu archivo de **Google Sheets** mediante un puente ligero en **Google Apps Script** (sin necesidad de cuentas de servicio ni llaves complejas en Google Cloud).

---

## Estructura de la carpeta

```text
dashboard-comercial-2026/
├── index.html                      # Aplicación web principal (lista para Vercel)
├── config.js                       # Archivo donde pegas la URL /exec de tu Apps Script
├── vercel.json                     # Configuración de rutas y cabeceras para Vercel
├── package.json                    # Metadatos del repositorio
├── .gitignore                      # Archivos ignorados por Git
├── README.md                       # Guía paso a paso de implementación
└── apps-script/                    # Scripts para pegar en Google Sheets > Extensiones > Apps Script
    ├── Code.gs                     # API REST JSON (doGet / doPost) con toda tu lógica comercial
    └── EstacionalidadMeta.gs       # Generador de la pestaña Estacionalidad y Metas 2027
```

---

## Paso 1: Configurar la API en Google Apps Script

1. Abre tu archivo de **Google Sheets** y entra en **Extensiones > Apps Script**.
2. Abre `Code.gs`, borra su contenido anterior y pega el contenido de `apps-script/Code.gs`.
3. Asegúrate de tener también tu segundo archivo `EstacionalidadMeta.gs` (copia de respaldo incluida en `apps-script/EstacionalidadMeta.gs`).
4. Presiona **Guardar proyecto** (`Ctrl + S`).
5. Arriba a la derecha haz clic en **Implementar > Nueva implementación** (o *Administrar implementaciones > Editar > Versión nueva*):
   - **Tipo:** Aplicación web (*Web App*).
   - **Ejecutar como:** *Yo* (tu cuenta de Google).
   - **Quién tiene acceso:** **Cualquier persona** (*Anyone*) — *Importante para que Vercel pueda consultar los datos sin bloqueo de inicio de sesión*.
6. Haz clic en **Implementar** y copia la **URL de la aplicación web** (termina en `/exec`).

---

## Paso 2: Pegar la URL en `config.js`

Abre el archivo `config.js` en tu computadora y pega tu URL dentro de `APPS_SCRIPT_URL`:

```javascript
window.DASHBOARD_CONFIG = {
  APPS_SCRIPT_URL: 'https://script.google.com/macros/s/TU_ID_AQUI/exec',
  API_TOKEN: '',
  PIN_ACCESO: '' // Opcional: pon ej. '2026' si deseas pedir un PIN al entrar
};
```

---

## Paso 3: Subir a GitHub y desplegar en Vercel

1. Crea un repositorio nuevo en **GitHub** (puede ser privado o público).
2. Sube todos los archivos de esta carpeta a la raíz de ese repositorio.
3. Entra a [vercel.com](https://vercel.com), inicia sesión con tu cuenta de GitHub y haz clic en **Add New... > Project**.
4. Importa tu repositorio recién creado:
   - **Framework Preset:** *Other* (Sitio estático).
   - **Build Command:** *(déjalo vacío)*.
   - **Output Directory:** *(déjalo vacío)*.
5. Haz clic en **Deploy** ¡y en menos de 30 segundos tendrás tu enlace de producción listo!
