# system_model_v1: modelo causal del sistema y «¿qué pasa si…?» (D2b)

Base: informe «Aprendizaje eficiente por dominio», ingeniería: modelos causales y predicción antes de explicar; clasificar por principio.
Gemini propone el modelo, pero su clave es «del modelo»: nada de esto crea evidencia de dominio, igual que la discriminación.
El valor es formativo y diagnóstico.

## Qué es

- Un modelo causal por meta: 6 a 14 variables y 6 a 24 relaciones con signo (+ o -) y retardo (inmediato o lento), cada una con una nota de por qué.
  Opcionalmente, de 0 a 6 modos de falla con sus variables y un síntoma.
- Se genera bajo demanda con «Ver modelo del sistema» desde el panel del tema, en cualquier meta. La pantalla no lo genera sola.
- Un «¿qué pasa si…?» por código a partir del modelo: sin llamada nueva al modelo.

## Dónde vive

- Metas: `goal.system_model` con `schema_version: 'system_model_v1'`, `variables`, `relations`, `failure_modes` y `flags`.
  No hay tabla nueva en SQLite: el campo vive en la meta, como `case_log`.
- Relaciones marcadas: `flags` guarda `{from, to, note, at}`. La nota es obligatoria y de máximo 200 caracteres.
- Eventos en `goal.events`, todos con `version: 'system_model_v1'` y `creates_evidence: false`:
  `SYSTEM_MODEL_CREATED`, `SYSTEM_MODEL_FLAG` y `SYSTEM_PREDICTION`.

## A. Generación (servidor)

- `POST /api/system-model` (`learnscience/modelo_sistema.py`, `make_system_model`): una llamada, esquema fijo `MODEL_SCHEMA`.
  El servidor valida perfil y meta (`comun._case_goal`) antes de llamar al modelo.
- El contexto (meta, contexto y nombres de los temas del mapa) va entre `<<<` y `>>>` (`comun._as_data`) y se declara como dato.
  La pauta pide un modelo general del proceso, que no invente parámetros de una planta concreta, y que marque como `incierta` cualquier relación dudosa.
- Validador `validated_model`, estricto: ids de variable únicos; de 6 a 14 variables; al menos dos de tipo `resultado` o `calidad`;
  de 6 a 24 relaciones; relaciones a variables existentes; sin autorrelaciones; sin relaciones duplicadas por par; signo `+` o `-`
  (el signo Unicode `−` se normaliza); retardo válido; notas de máximo 120 caracteres; de 0 a 6 modos de falla con variables existentes.
  Cualquier fallo rechaza el modelo entero con un mensaje en español («No se pudo generar un modelo válido; no se guardó nada.»). Nada se guarda parcial.
- Una respuesta del modelo que no cumple nunca llega al almacén.

## B. Saneado al guardar (`memory_store.validate_store` → `modelo_sistema.sanitize_goal`)

- Un `system_model` malformado o de otra versión se descarta sin rechazar la meta (igual que `case_log`).
- Una marca cuya relación no existe se descarta. Se conserva una sola marca por relación.
- Todo evento `SYSTEM_*` se guarda con `creates_evidence: false` y `version: 'system_model_v1'`, aunque el cliente envíe otra cosa.

## C. «¿Qué pasa si…?» (cliente, `web/96-modelo-sistema.js`)

- Cadenas dirigidas de 1 a 3 relaciones no marcadas, sin repetir variables (`sysChains`).
  El signo de una cadena es el producto de los signos de todas sus relaciones, así que un signo intermedio negativo cambia la clave.
- Pregunta de origen (entrada o proceso) y destino (resultado o calidad) (`sysQuestionFor`). Respuesta en opción múltiple: sube, baja, no cambia o depende.
  La clave es «sube» o «baja» según el producto de signos. Si las cadenas hacia el mismo destino tienen signos opuestos, la clave es «depende».
  «No cambia» nunca es la clave. Si no hay cadena (por ejemplo, porque las relaciones están marcadas), no se ofrece la pregunta.
- Variante diagnóstico (`sysDiagnosticQuestion`): dado un modo de falla, se eligen entre cuatro variables cuál revisar primero.
  La clave es una variable del modo; las otras tres no pertenecen a él.
- Registro (`sysRecordPrediction`, `sysDiagnosticEvent`): `SYSTEM_PREDICTION` con `answer`, `key`, `correct`, la cadena usada (o el modo, en el diagnóstico) y `creates_evidence: false`.
- Máximo 8 preguntas por día local. El conteo sale de los eventos `SYSTEM_PREDICTION` guardados, así que reentrar en la pantalla no lo reinicia; al llegar a 8 los botones de pregunta y diagnóstico se deshabilitan.
- Una pregunta se cuenta una vez por día: cada evento lleva `question_id` y una pregunta ya respondida hoy no se responde ni se vuelve a contar.
- Las relaciones con `incierta: true` nunca entran en cadenas ni preguntas.
- Tasa de acierto mostrada como «comprensión del sistema (práctica)». No entra en cobertura, panel experto, calendario, sesión diaria ni evidencia.

## D. Vista

- Lista agrupada por tipo, en columnas (entradas, proceso, resultados, calidad, costos). Cada variable muestra «Aumenta → …» o «Disminuye → …» con su retardo y su nota.
- Las relaciones marcadas se muestran tachadas y dejan de usarse para preguntas.
- Los textos del modelo se pintan con `textContent`; nunca con `innerHTML`.
- Regenerar pide confirmación, reemplaza el modelo y descarta sus marcas.
- Alcance: el diagrama de nodos y flechas en pantallas anchas no está incluido en esta versión; las columnas por tipo sí.

## Invariantes

- Una predicción, un diagnóstico, una marca o un modelo no crean `EVIDENCE`, cobertura, `placementStatuses`, lecciones, sesión ni calendario de temas.
  `tests/system_model.test.js` compara cobertura, evidencia, lecciones, sesión, repasos y aprendiz antes y después (sin contar eventos `SYSTEM_*`).
- Un perfil o una meta ajenos se rechazan antes de llamar al modelo. El perfil de dominio lo toma la meta del servidor, no el cliente.
- Un signo que no es texto (lista, objeto) se rechaza con mensaje en español; en el almacén descarta el modelo sin romper el guardado.
- El texto del aprendiz nunca cambia el esquema ni las reglas del prompt.

## Tests

- `node tests/system_model.test.js` (cliente, sin red): clave por producto de signos con cadenas de 1, 2 y 3 relaciones; «depende» con cadenas opuestas;
  relaciones marcadas fuera de cadenas y preguntas; nota de la marca obligatoria y de máximo 200; predicción sin evidencia ni cambios en cobertura o calendario; máximo 8 por sesión; diagnóstico con cuatro variables; vista por tipo; regenerar descarta marcas.
- `python tests/system_model_backend.test.py` (Gemini simulado, SQLite temporal, sin red): validador (variables y relaciones fuera de rango, autorrelaciones, duplicados, signo inválido, falta de resultados, modos inválidos, más de 6 modos);
  el texto del aprendiz va delimitado; respuesta inválida del modelo se rechaza con mensaje; perfil o meta ajenos se rechazan sin llamar al modelo; el almacén descarta modelos inválidos y marcas huérfanas; los eventos `SYSTEM_*` nunca crean evidencia.
- Mutaciones verificadas (cada una hace fallar su prueba): ignorar el signo intermedio de una cadena (cliente); usar relaciones marcadas (cliente); que una predicción cree `EVIDENCE` (cliente);
  aceptar autorrelaciones (servidor); no forzar `creates_evidence: false` al guardar (servidor).
- `tests/judge_model.test.py` registra `make_system_model` como sitio de generación.

## Límites y decisiones

- El modelo real (Gemini) no se ha probado aquí: los tests usan respuestas simuladas. El modelo generado no se valida contra datos reales de una planta.
- Sin tabla nueva: el modelo y las marcas viven en la meta. El respaldo y la exportación lo incluyen porque van con el store completo.
- Rollback: quitar la ruta y la parte `web/96` deja las metas con un campo `system_model` que el cliente ignora; el saneado lo conserva o lo descarta sin romper la meta.
