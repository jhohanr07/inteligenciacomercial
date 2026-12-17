# Suite Ejecutiva de Inteligencia Comercial (Admin Directo + Portal Vendedores + Generador de Accesos)

## Cómo generar los Usuarios y Claves en Google Sheets
1. Abre tu Google Sheet (después de pegar el nuevo `Code.gs` y recargar la hoja).
2. En la barra superior haz clic en **`🔐 Accesos Vendedores > Generar Usuarios y Claves Faltantes (Cols. E y F)`**.
3. El script leerá el **Nombre y Apellido de la Columna B (`Vendors`)** en la pestaña `Vendors`, omitirá los códigos vacíos tipo `V-0005` o vendedores `Inactivo`, y creará automáticamente:
   - **Columna E (`Usuario`):** Inicial del nombre + apellido sin tildes ni espacios (ej. `Eliezer Rea` ➔ `erea`, `Maikel Peña` ➔ `mpena`), resolviendo colisiones automáticamente.
   - **Columna F (`Clave`):** Clave aleatoria segura de **8 dígitos alfanuméricos** (ej. `K7mP4x9R`).

## Dos enlaces independientes en Vercel
- **Panel Administrador (Directo, sin cambios):** `https://tu-proyecto.vercel.app/`
- **Portal Vendedores (Con Usuario/Clave, Mapa de Estados, Torta de Equipos por Modelo y Carrera en %):** `https://tu-proyecto.vercel.app/vendedores`
