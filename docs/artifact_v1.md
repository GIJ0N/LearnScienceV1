# Ruta como artifact de Claude (`artifact_v1`)

## Propósito
Usar la app desde un enlace de claude.ai, sin la PC encendida. Es el mismo código: el servidor de Python (`learnscience/`, `memory_store.py`) corre dentro de la página con Pyodide y `app.js` no cambia.

## Piezas
- `artifact/bridge.js`: arranque, `/api/*` dentro de la página, consultas a Claude y guardado en la cuenta.
- `artifact/bridge.py`: ejecuta `Handler` con cada petición y reemplaza `proveedor._model_call`.
- `artifact/overrides.js`: funciones de la app que cambian aquí (sin calendario; tope diario; descargas).
- `artifact/shell.html` y `tools/build_artifact.py`: arman la carpeta a publicar. Los textos que hablan de la PC se cambian ahí; si uno deja de existir, la construcción falla.

## Consultas a Claude
Una petición se ejecuta de golpe. Si necesita el modelo, se restauran la base y los contadores, la página pregunta a Claude y la petición se repite con la respuesta. En las repeticiones los sorteos e identificadores son los mismos. Si la consulta ya no es la misma, se pregunta de nuevo (máximo 8).
Los validadores y la política de evidencia son los del servidor. Gasta del plan de Claude de quien la usa; tope por defecto 40 al día, ajustable a 20 u 80.

## Guardado
La base SQLite se parte en trozos con nombre según su contenido, en `data/users/<id>/ruta` (privado de cada persona). El índice, con número de versión, se escribe al final: un corte a medias deja la versión anterior. Si otro dispositivo guardó antes, no se sobrescribe: se avisa y se ofrece usar lo más reciente. Lo que no llegó a subir queda en el dispositivo y se sube al volver a abrir.
La comprobación de versión y la escritura no son una sola operación: dos dispositivos que guarden en el mismo instante pueden perder el cambio de uno.

## Diferencias con la app de la PC
- La base con las respuestas correctas está en la página: quien use las herramientas del navegador puede verlas.
- Sin ejecución de código, fotos ni recordatorio de calendario.
- Los avances de la PC y del artifact son independientes. Se pasan con «Exportar respaldo durable» y restaurar; restaurar reemplaza el perfil y no trae casos prácticos en curso.

## Publicar
1. `npm pack pyodide@314.0.8` y descomprimir.
2. `python tools/build_artifact.py SALIDA --engine package`.
3. Publicar la carpeta con las capacidades `db`, `user`, `downloads` y `sample`. Los `.zip` no se sirven dentro de un artifact: por eso la biblioteca viaja como texto.

## Pruebas
`RUTA_PYODIDE=package node tests/browser_artifact.test.js`: Claude y base de datos simulados, con la red cerrada como en un artifact. Sin validar: respuestas de Claude reales e iPhone.
