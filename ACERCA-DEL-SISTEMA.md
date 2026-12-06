# Acerca de Nexo

Nexo es una aplicación web para organizar y dar seguimiento al inventario de una organización desde un panel central. Reúne el catálogo de productos, las existencias, las ubicaciones y el historial de movimientos para facilitar las tareas de control diario.

## ¿Qué permite hacer?

- Consultar productos y su estado: en stock, stock bajo o agotado.
- Registrar productos, categorías, dependencias, usuarios y proveedores.
- Registrar entradas, salidas y transferencias de inventario.
- Identificar artículos mediante códigos QR, códigos de barras o búsqueda manual.
- Consultar movimientos e indicadores operativos.
- Exportar información del inventario y los movimientos a Excel.

## Cómo iniciar el sistema

1. Instala las dependencias con `npm install`.
2. Ejecuta `npm run dev:full` para iniciar la interfaz y la API local. Para probar en local sin
   configurar Firebase, usa antes `ALLOW_UNAUTHENTICATED_LOCAL=1 npm run dev:full` (solo vale si
   la API escucha en `127.0.0.1`). Con Firebase configurado (`FIREBASE_PROJECT_ID` en `.env`,
   ver `.env.example`), la API exige iniciar sesión y responde `503` si no está configurada.
3. Abre la dirección que muestra Vite y selecciona **Abrir el panel**, o visita `/panel`.
   El panel exige iniciar sesión con Firebase Auth (`VITE_FIREBASE_*` en `.env`); sin esa
   configuración muestra una pantalla de aviso y no abre el panel.

La página principal (`/`) presenta el sistema y su vista previa. El panel de trabajo está disponible en `/panel`.

## Datos y tecnología

La interfaz está desarrollada con React, TypeScript y Vite. Los registros se guardan en **Firebase Firestore** a través de la API (acceso solo en servidor con Firebase Admin; las reglas de Firestore deniegan el acceso directo desde el navegador) —ver `.env.example` para la cuenta de servicio y comprueba la conexión con `npm run db:check`—; la API local conserva un modo JSON (`data/inventory.json`) únicamente para desarrollo/tests sin Firebase. Para guardar los cambios de forma persistente, inicia la aplicación con `npm run dev:full`, que ejecuta la interfaz y la API.
