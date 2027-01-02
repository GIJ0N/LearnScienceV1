# Validación reproducible

Este repositorio mantiene `app_legacy.py` como entrada de compatibilidad. La CI valida esa entrada y las dos suites JavaScript sin cambiar la lógica pedagógica ni iniciar servicios externos.

## Requisitos locales

- Node.js 14 o posterior por la sintaxis de `app.js` (la CI usa Node.js 22 LTS).
- Python 3.7 o posterior por las clases HTTP usadas por `app_legacy.py` (la CI usa Python 3.12).
- No hay `package.json`, `requirements.txt` ni `pyproject.toml`; las validaciones usan únicamente la biblioteca estándar de Node.js y Python.

No se ha declarado una versión mínima formal del proyecto. Las versiones anteriores son el límite práctico derivado del código; la matriz reproducible y revisada es Node.js 22 y Python 3.12.

## Comandos completos

Desde la raíz del repositorio:

```text
python tests/prompt_quality.test.py
python tests/prompt_bench.test.py
node tests/map_areas.test.js
python tests/map_areas_backend.test.py
node tests/expert_panel.test.js
node tests/knowledge_graph.test.js
python tests/knowledge_graph_backend.test.py
node tests/spaced_practice.test.js
python tests/spaced_practice_backend.test.py
node tests/step_lessons.test.js
python tests/step_lessons_backend.test.py
python tests/llm_provider.test.py
python tests/latex_escapes.test.py
node tests/placement.test.js
node tests/qa_round1.test.js
node tests/content_trust.test.js
python tests/content_trust_backend.test.py
node tests/error_hunt.test.js
python tests/error_hunt_backend.test.py
node tests/teach_beto.test.js
python tests/teach_beto_backend.test.py
node tests/real_world_challenges.test.js
python tests/real_world_challenges_backend.test.py
node tests/qa_round2.test.js
python tests/qa_round2_backend.test.py
node tests/qa_round3.test.js
python tests/qa_round3_backend.test.py
node tests/qa_round4.test.js
python tests/qa_round4_backend.test.py
node tests/usage_report.test.js
node tests/fast_track.test.js
node tests/expert_today.test.js
node tests/placement_repeat.test.js
node tests/confianza_medicion.test.js
python tests/confianza_medicion.test.py
python tests/reported_items_backend.test.py
node tests/reported_items.test.js
python tests/local_confirmation_backend.test.py
node tests/local_confirmation.test.js
python tests/challenge_photos_backend.test.py
python tests/choice_balance_backend.test.py
python tests/private_network_access.test.py
python tests/usage_telemetry.test.py
node tests/challenge_photos.test.js
node tests/qa_round5.test.js
node tests/qa_round6.test.js
python tests/placement_backend.test.py
node tests/learner_signals.test.js
python tests/learner_signals_backend.test.py
node tests/evidence_policy.test.js
node tests/evidence_sufficiency.test.js
python tests/evidence_confirmation.test.py
python tests/adaptive_lesson.test.py
python tests/reachable_dimensions.test.py
node tests/delayed_review.test.js
python tests/delayed_review_backend.test.py
python tests/durable_memory.test.py
node tests/durable_memory_frontend.test.js
python tests/store_conflict_backend.test.py
node tests/store_conflict.test.js
node tests/insecure_context_ids.test.js
node tests/microtutoring_repair_episode.test.js
node tests/repair_teaching_v2.test.js
python tests/repair_teaching_backend.test.py
node tests/repair_diagnosis_recovery.test.js
python tests/repair_diagnosis_recovery_backend.test.py
node tests/graded_hints.test.js
python tests/graded_hints_backend.test.py
python tools/build_app_js.py --check
python tests/app_js_build.test.py
node --check app.js
python app_legacy.py --self-test
python -m py_compile app_legacy.py
python tests/served_html_app_js.test.py
python tools/check_size.py
python tests/evaluate_data_delimiters.test.py
python tests/integration_novelty.test.py
node tests/integration_novelty.test.js
node tests/placement_skip_review.test.js
node tests/placement_production.test.js
python tests/placement_production.test.py
node tests/prerequisite_review.test.js
python tests/prerequisite_review.test.py
node tests/expert_staleness.test.js
node tests/selector_confidence.test.js
python tests/local_production_backend.test.py
node tests/local_production.test.js
python tests/faded_examples_backend.test.py
node tests/faded_examples.test.js
python tests/worked_examples_backend.test.py
node tests/worked_examples.test.js
node tests/open_answer_trust.test.js
node tests/daily_session.test.js
node tests/daily_next.test.js
node tests/learn_block_v1.test.js
node tests/discrimination_daily.test.js
python tests/expert_profile_backend.test.py
node tests/expert_profile.test.js
python tests/practice_difficulty.test.py
node tests/practice_difficulty.test.js
python tests/grounded_sources_backend.test.py
node tests/grounded_sources.test.js
python tests/direct_teaching_backend.test.py
node tests/direct_teaching.test.js
node tests/stuck_exits.test.js
python tests/teaching_ladder_backend.test.py
node tests/teaching_ladder.test.js
python tests/judge_model.test.py
node tests/judge_model.test.js
python tests/judge_calibration.test.py
node tests/adaptive_schedule.test.js
python tests/adaptive_schedule_backend.test.py
node tests/study_plan.test.js
node tests/visual_theme.test.js
node tests/lesson_ui.test.js
node tests/path_ui.test.js
node tests/motivation.test.js
node tests/nav_menu.test.js
node tests/mobile_polish.test.js
python tools/ensure_playwright.py
node tests/browser_smoke.test.js
node tests/qa_round8.test.js
```

`python tools/build_app_js.py --check` falla si `app.js` no es exactamente la concatenación de `web/NN-*.js` en orden de nombre, con el mensaje «app.js está desactualizado: edita web/ y corre python tools/build_app_js.py». `python tests/app_js_build.test.py` repite esa comprobación y verifica que cambiar una parte sin reconstruir hace fallar `--check` (mutación sobre copias en un directorio temporal). Las partes no añaden cabeceras ni separadores; `app.js` no cambia de bytes al dividirlo (refactor_r3).

`python tests/served_html_app_js.test.py` comprueba que el HTML servido en `/` contiene exactamente una vez el contenido de `app.js`, leído del disco al arrancar: `app_legacy.py` ya no guarda una copia incrustada. Verifica además que falta de `app.js` produce el error «Falta app.js junto a app_legacy.py», que los finales CRLF/CR se canonicalizan a LF y que ninguna ruta nueva sirve `app.js`, `/static/app.js` ni `/index.html`.

`python tools/check_size.py` falla si `app_legacy.py` (369865 bytes), `app.js` (660510 bytes) o `memory_store.py` (122763 bytes) superan su tamaño tras refactor_r1 más 15 %. Cada parte de `web/` tiene su propio límite (tamaño al dividir en refactor_r3 más 15 %, mínimo 40 KB). El mensaje indica que la función nueva debe dividirse en otro módulo.

Git almacena los archivos de este repositorio con LF, pero un checkout de Windows con `core.autocrlf=true` puede materializar `app.js` con CRLF. La canonicalización evita que ese detalle del checkout produzca un falso fallo de paridad. Una diferencia de contenido, incluso de un solo carácter, sigue terminando con código distinto de cero e informa las longitudes canónicas, el primer byte distinto y su contexto.



`python tests/reachable_dimensions.test.py` simula sin red el generador activo, normaliza mapa y microlección en el backend y entrega las preguntas a `app.js`. Verifica para `variables`, `units`, `equation_manipulation` y `method_selection` el recorrido contrato → evaluación simulada → evento → evidencia → cobertura, además de los casos negativos de familia, rol, ayuda, `UNKNOWN`, idempotencia, reparación hija y datos legacy. También fuerza contratos dirigidos incompatibles y comprueba que el rechazo deja la cobertura intacta, conserva `target_dimension` y ofrece un reintento explícito de una sola solicitud.

`python tests/durable_memory.test.py` usa una base SQLite temporal. Verifica persistencia tras reinicio, aislamiento de perfiles, respuesta y evaluación completas, conflicto de revisión sin sobreescritura, importación idempotente sin evidencia inventada, exportación/restauración y contexto de memoria acotado con procedencia. `node tests/durable_memory_frontend.test.js` verifica el error visible de escritura, su recuperación, la asociación de perfil y la pausa de una sesión breve sin escribir el progreso completo en `localStorage`.

`python tests/store_conflict_backend.test.py` usa SQLite temporal y HTTP local. Verifica que un conflicto de revisión responde con `code: 'STORE_CONFLICT'`, que otros errores de validación no lo llevan y que el historial previo queda intacto. `node tests/store_conflict.test.js` usa DOM simulado y un servidor falso con semántica de revisión: no reenvía la revisión obsoleta tras un conflicto, ofrece descargar y recargar con confirmación, avisa al cerrar solo con cambios pendientes y conserva el borrador `ls-draft:*` hasta el guardado durable exitoso. Ver `docs/store_conflict_v1.md`.

`node tests/repair_teaching_v2.test.js` recorre diagnóstico, selección de laguna, enseñanza, omisión mediante CHECK, ayuda guiada, retirada de apoyo, actividad independiente alternativa, retorno al padre, pausa, recarga, checkpoint e idempotencia. `python tests/repair_teaching_backend.test.py` usa respuestas controladas y valida los dos contratos del generador y la persistencia durable. Ninguna de estas pruebas llama a Gemini.

`node tests/repair_diagnosis_recovery.test.js` verifica error de red, contrato inválido, reintento, doble clic, respuesta tardía, recarga, pausa y fallos de persistencia del diagnóstico inicial. `python tests/repair_diagnosis_recovery_backend.test.py` valida que el estado pendiente solo pueda apuntar al intento y actividad padre existentes. Un diagnóstico pendiente no es un episodio y no añade evidencia.

`python tests/criterion_assessment.test.py` y `node tests/criterion_assessment_frontend.test.js` cubren la vertical `criterion_assessment_v1`: actividad de opción múltiple con explicación separada, clave privada solo en el servidor, evaluación determinista de la opción, explicación `NOT_EVALUATED` cuando el proveedor controlado no responde, ayuda que impide independencia, idempotencia por `attempt_id` y persistencia compatible. Estas pruebas usan respuestas controladas y no validan eficacia pedagógica ni Gemini real.

`python tests/criterion_durability.test.py` comprueba el contrato privado completo en SQLite aislado, borradores tras reinicio, recuperación de evaluaciones ya persistidas, rechazo de fingerprints distintos, reserva concurrente, recuperación explícita de una reserva cuyo propietario pertenece a un proceso anterior, rechazo de respuestas tardías del propietario anterior, aislamiento por perfil/meta, exportación sin claves, restauración sin contrato privado, eliminación por cascada y compatibilidad con stores legacy. El registro `PENDING` no mantiene una transacción abierta durante la llamada al proveedor: la misma instancia no puede iniciar una segunda evaluación, pero una instancia nueva reclama el mismo `attempt_id` y fingerprint. Si el proceso cae durante la llamada, la recuperación no garantiza que el proveedor se ejecutara una sola vez; sí evita duplicar evidencia y evita que una respuesta tardía sobrescriba la evaluación recuperada.

`node tests/graded_hints.test.js` y `python tests/graded_hints_backend.test.py` cubren `graded_hints_v1` (`docs/graded_hints_v1.md`): el evento registra `hint_level_max` (0-5), cualquier pista —incluida P0— impide independencia en el evento, la suficiencia, el cierre de reparación y `validate_store`, los valores ilegibles se tratan como 5, la huella de criterio solo cambia cuando hay nivel, y los eventos legacy sin el campo no reciben un nivel inventado. Usan proveedor controlado y SQLite temporal; no validan Gemini real ni navegador.

`python tests/criterion_server_lock.test.py` usa procesos reales y SQLite temporales. Comprueba que una segunda instancia no puede servir la misma base mientras el primer proceso conserva el handle bloqueado, que la caída abrupta libera el bloqueo, que el mismo intento puede recuperarse después, que dos solicitudes del servidor activo no ejecutan dos evaluaciones, que bases distintas funcionan simultáneamente y que una respuesta HTTP perdida no duplica la evaluación. El bloqueo cubre una SQLite local en un solo equipo; no es un protocolo distribuido.

`node tests/repair_acceptance_controlled.test.js` completa un episodio sintético con diagnóstico confirmado, enseñanza, reintento padre y transferencia novedosa, y comprueba la recarga sin duplicados. `python tests/repair_persistence_acceptance.test.py` usa SQLite temporal y un servidor de prueba que confirma el commit antes de cerrar la respuesta HTTP; la siguiente escritura con revisión antigua recibe conflicto y la recarga conserva exactamente el único intento comprometido. Estas son comprobaciones HTTP/SQLite controladas, no aceptación visual de navegador.

La misma secuencia se ejecuta en `.github/workflows/ci.yml`. Si falta una suite, falla un comando o no se puede usar la versión fijada de Node.js/Python, el paso correspondiente termina con error y el job falla. No se silencian errores ni se convierten en advertencias.

## Respuestas simuladas y Gemini

Las suites automatizadas usan respuestas locales simuladas. `python app_legacy.py --self-test` también sustituye la llamada de red y la clave de Gemini dentro de la prueba; no necesita `GEMINI_API_KEY` y no evalúa respuestas reales. La CI no configura, imprime ni envía ninguna clave y no inicia servicios externos.

Una validación `BLOCKED` significa que una prueba no se pudo ejecutar por falta de navegador, permisos, credenciales o un servicio externo. Debe informarse como `BLOCKED`, nunca como `PASS`. Las pruebas de navegador completo, recarga real, consola y Gemini real no forman parte de esta CI.

## Aceptación manual de `criterion_assessment_v1`

- Sin proveedor pueden comprobarse el arranque, `/api/health`, perfiles sintéticos, recarga de datos existentes, exportación pública, mapa de solo lectura y las suites automatizadas.
- La conservación visual de selección y explicación requiere una actividad sintética ya precargada en una SQLite temporal. El repositorio todavía no incluye un harness visual que la cargue y controle el evaluador desde el navegador.
- Crear una meta, generar una nueva actividad y evaluar semánticamente su explicación usan el proveedor configurado. No forman parte de una prueba local sin API.
- La aceptación visual end-to-end queda `NO EJECUTADA` hasta disponer de ese harness o autorización expresa para Gemini real. Las pruebas HTTP/SQLite controladas no deben presentarse como aceptación visual.

Arranque aislado que no usa la base habitual:

```powershell
cd <worktree>
$env:PORT = '8897'
$env:RUTA_DB_PATH = Join-Path $env:TEMP 'criterion-assessment-review.sqlite3'
python app_legacy.py
```

## Limitaciones conocidas

- No hay una prueba completa de navegador en CI.
- No se evalúan respuestas reales de Gemini.
- La detección de novedad de microtutoría es textual y conservadora; no afirma equivalencia semántica total.
- La detección de copias en ejemplos y pistas también es textual. Una aceptación con Gemini debe revisar manualmente que el ejemplo no filtre la solución del padre ni de la actividad independiente.
- Los servicios modulares extraídos (`*_service.py`, `schemas.py`, `gemini_client.py`, `common.py`, `config.py`) se eliminaron en refactor_r1 porque ningún módulo activo ni test los importaba.

## Lista previa a un merge

Un PR debe mostrar todas las suites, `node --check`, el self-test y la compilación de `app_legacy.py` en PASS, además de la comprobación de paridad. También debe demostrar que no cambió la aplicación fuera de su alcance, que no añadió secretos ni dependencias innecesarias y que la documentación describe las limitaciones como `BLOCKED` cuando corresponde. La revisión humana debe comprobar los contratos de evidencia, la idempotencia, la persistencia legacy y las rutas de RepairEpisode; esta CI no sustituye esas revisiones.

## Prueba manual de una dimensión dirigida

1. Inicia `python app_legacy.py` con una configuración válida de Gemini.
2. Crea una meta cuyo mapa requiera claramente una de las cuatro dimensiones, por ejemplo resolución dimensional para `units`.
3. En el dashboard confirma que la dimensión aparece requerida y `UNKNOWN`.
4. Elige “No sé; enséñamelo” si aparece el diagnóstico inicial y avanza hasta práctica guiada e independiente.
5. En las herramientas del navegador comprueba que `/api/lesson` recibió `target_dimension` y devolvió el `kind` canónico con una única `observable_dimensions`.
6. Tras un resultado independiente correcto, confirma que solo esa dimensión recibe evidencia y cambia de estado. Una respuesta `UNKNOWN` o una familia incompatible debe dejarla sin evidencia positiva.


## Suficiencia v2

La regresión `adaptive_cycle.test.js` ahora finaliza naturalmente: el fixture responde también al guardado posterior a la respuesta tardía y restaura `fetch`; cinco ejecuciones consecutivas terminaron con código 0.

Las suites Python se compararon en el padre `05bbd8289d0494c2cef94491382af100f9bda6fb` y en el integrado `196f394acc6b5105753c2971c0511c9c3c164f82`: ambas pasan en el padre y ambas fallaron inicialmente en el integrado por regresiones de integración en `app_legacy.py`. Tras restaurar selectivamente sus capacidades, las dos suites pasan en el integrado.

La validación histórica del checkout limpio fue parcial respecto al workflow: omitió `node tests/adaptive_cycle.test.js`. La comprobación actual del fixture configura un perfil sintético, espera de forma acotada la pregunta y el contexto de reparación, y conserva la expectativa `session.mode === "CONTEXT"`.

Las pruebas nuevas cubren dos preguntas independientes, exclusión de ayuda/duplicados, correcciones, demora mínima de memoria, visita limitada y continuación provisional. El recorrido HTTP usa la ruta activa `/api/confirmation` y SQLite temporal; comprueba recarga, exportación y restauración de la sesión pendiente. La generación y evaluación del proveedor siguen simuladas; estas pruebas no validan aprendizaje humano ni novedad semántica.

## Microlecciones adaptadas según evidencia durable

Cuando un usuario solicita volver a aprender, se genera una microlección nueva usando hasta cinco intentos recientes almacenados en SQLite para el nodo y, si existe, la dimensión objetivo. Un error reciente elige refuerzo, una respuesta asistida elige apoyo gradual, un acierto independiente elige consolidación y la evidencia ausente o legacy incompleta conserva enseñanza inicial. Esta adaptación solo modifica el contenido y muestra su razón: no acredita dominio ni sustituye los contratos de evidencia v2. El proveedor real todavía requiere prueba manual.

## Repaso diferido verificable

El flujo registra un primer repaso desde un intento correcto de integración
aceptado para el nodo. La programación es idempotente y conserva el intento
de origen, la fecha de origen, la última exposición conocida, el vencimiento,
las fechas de presentación y respuesta, la ayuda y `delayed_review_v1`.

`required` sigue significando que una dimensión debe ser suficiente según
Evidence Policy v1; no implica independencia configurable por meta. La
independencia se exige según la política por dimensión. La programación o la
espera no acreditan dominio. La interfaz distingue práctica inmediata,
recuperación diferida observada y demora no verificable. Los datos legacy sin
ancla temporal quedan en la última categoría y no reciben evidencia inventada.

Para probarlo sin esperar un día, ejecuta `node tests/delayed_review.test.js`.
La prueba inyecta un reloj local y comprueba el estado antes, en y después del
vencimiento, ayuda, fechas inválidas o futuras, contratos dirigidos y
persistencia de los campos en una normalización v4. El reloj del equipo no se
modifica y el resultado no demuestra retención humana.

`node tests/learner_signals.test.js` y `python tests/learner_signals_backend.test.py` cubren `learner_signals_v1`: confianza ausente como `null`, matriz de calibración, que la confianza no concede independencia ni cambia cobertura, rechazo de confianza inválida antes de llamar al proveedor, «No sé» sin señal, contexto del evaluador y de la microlección, y eventos legacy sin señales. Usan respuestas controladas; no validan Gemini real ni el navegador.

`node tests/placement.test.js` y `python tests/placement_backend.test.py` cubren `placement_v1`: entrada por el tema más avanzado, división de lo pendiente, deducción hacia prerrequisitos solo con acierto seguro, laguna hacia dependientes, conflicto, repregunta de temas frágiles, temas con evidencia previa excluidos, saltos que no conceden dominio y se revocan, idempotencia, una sola llamada por lote, clave privada en servidor, corrección sin proveedor, aislamiento por perfil y meta y borrado en cascada. Usan respuestas controladas; no validan Gemini real ni el navegador.

`python tests/prompt_quality.test.py` y `python tests/prompt_bench.test.py` cubren `prompt_quality_v1`: la compuerta de calidad de preguntas (repetidas, «todas las anteriores», correcta delatada por longitud, enunciado que revela la respuesta, sin falsos positivos con variables), que los cinco prompts generadores incluyan las reglas, el banco en modo reproducción con 8 casos sintéticos (cumplimiento, sesgos antes de barajar, costo en llamadas y tokens) y que corra sin red ni claves.

`node tests/map_areas.test.js` y `python tests/map_areas_backend.test.py` cubren `map_areas_v1`: creación en dos llamadas con la primera área abierta, límites y duplicados de áreas, renombrado de ids por área, dependencias hacia temas existentes, fusión de temas repetidos, rechazo de ciclos/ids/prerrequisitos inválidos, expansión que solo agrega sin tocar lo existente ni conceder evidencia, apertura automática no bloqueante, reintento con espera y que el mapa plano anterior siga igual.

`node tests/expert_panel.test.js` cubre `expert_panel_v1`: las 7 capas con sus umbrales (`none`/`partial`/`met`), que `UNKNOWN`, el diagnóstico, las auditorías, la ayuda y otros temas no cuenten donde no deben, calibración con respuestas decisivas, sobreconfianza e infraconfianza, etiquetas y siguiente paso, y que el panel sea de solo lectura.

`node tests/knowledge_graph.test.js` y `python tests/knowledge_graph_backend.test.py` cubren `knowledge_graph_v1`: validación local de proposiciones y cadenas (duplicados, premisas inválidas, topes), deduplicación por enunciado normalizado solo dentro de la meta, procedencia acumulada, extracción que no bloquea ni marca como hecha si falla, composición generada solo desde cadenas guardadas (nunca de otra meta o perfil), corrección sin proveedor, aislamiento entre versiones de pregunta y ausencia de `EVIDENCE`.

`node tests/spaced_practice.test.js` y `python tests/spaced_practice_backend.test.py` cubren `spaced_practice_v1`: tabla de peldaños según ayuda y confianza, tope de la escalera, selección intercalada (vencidos primero, sin temas sin exposición, mínimo dos), ninguna creación de `EVIDENCE`, un acierto que no sube el peldaño, retroceso parcial que nunca atrasa un vencimiento, idempotencia por `attempt_id`, contrato de generación con clave privada y aislamiento entre versiones de pregunta.

`node tests/step_lessons.test.js` y `python tests/step_lessons_backend.test.py` cubren `step_lessons_v1`: ciclo predecir → enseñar → comprobar, reparación con tope de 2 y paso `unresolved`, ninguna creación de `EVIDENCE`, idempotencia por `attempt_id`, reinicio si la lección cambia, pasos inválidos descartados (menos de 2 → respaldo), corrección sin proveedor, aislamiento entre diagnóstico y pasos, y reparación que toma la idea errónea del servidor y rechaza aciertos o respuestas inexistentes.

`python tests/llm_provider.test.py` cubre el cambio de proveedor: contrato HTTP de Anthropic (cabeceras, modelo, herramienta forzada, esquema en JSON Schema), que todos los esquemas de la app sean objetos en raíz, salida truncada y estructura faltante rechazadas, errores en español sin eco de la clave, cuota compartida y proveedor por defecto Gemini. Usa una red simulada; no contacta a ningún proveedor.

`python tests/latex_escapes.test.py` cubre los escapes LaTeX de la salida del modelo (`docs/latex_escapes_v1.md`): reintento tolerante de JSON con barras inválidas, reparo por objeto de `\f`, `\b` y de `\t`/`\n`/`\r` solo dentro de comandos soportados, idempotencia, casos negativos (texto legítimo, `\\` ya escapado, `$$` con saltos reales, rutas) y la igualdad entre la lista de comandos de Python y las tablas `TEX_*` de `app.js`. Usa respuestas controladas y no contacta a ningún proveedor.

## Ronda QA 1 (`fix/qa-round-1`)
Corrige lo hallado en la prueba real con Gemini: `maxOutputTokens` con margen para tokens de razonamiento (causa del `MAX_TOKENS`); la lección por pasos que falla ya no se desactiva para siempre (aviso visible y botón para reintentar); el diagnóstico solo deduce prerrequisitos con ≥2 aciertos directos y termina en una pantalla de resultados; las áreas muestran ✓ solo con verificación y ≈ si se saltaron por diagnóstico; la etiqueta experta pasa a «Iniciando» con avance parcial; el prompt exige español correcto y ejemplos exactos. `node tests/qa_round1.test.js` cubre lo verificable sin proveedor real. No sustituye una segunda prueba en el navegador ni una revisión semántica de las preguntas.

## Avanzar más rápido (`fast_track_v1`)

`node tests/fast_track.test.js` (reglas) y `node tests/browser_avanzar.test.js` (Chromium, 390×844, proveedor simulado): prueba limitada a un área, también sin abrir; «Ponme a prueba» superada sin generar lección, fallida, con «No sé», sin problema escrito disponible y con el problema escrito fallado; y sesión intensiva. Ninguna concede dominio. Diseño en `docs/fast_track_v1.md`.

## Confianza y medición

`python tests/confianza_medicion.test.py` y `node tests/confianza_medicion.test.js` cubren: auditoría de los temas del mapa (limpia, corregida, con dudas que persisten, corrección peor o fallida, sin auditor) y de las preguntas de repaso; el cierre de un caso no envía texto copiado de una misión en preguntas ni respuestas; `/api/health` cuenta las llamadas de hoy tras reiniciar; tiempo por tema (pausas, diagnóstico, ayuda y registros sin fecha) y avisos «Sin revisar». Proveedor simulado: no miden si Gemini real detecta errores.

## Contenido confiable (`content_trust_v1`)
`python tests/content_trust_backend.test.py` y `node tests/content_trust.test.js` cubren: auditoría de contenido que falla abierta y se marca como no verificada; una regeneración de la lección con los errores detectados y descarte si la segunda también falla; descarte solo de las preguntas señaladas del diagnóstico; pistas por pregunta en 3 niveles que nunca revelan la clave; reportes «Esto está mal» guardados y borrados en cascada; profundidad del mapa (curiosidad, sólido, profesional, experto) en ambos prompts; guardados agrupados con el último estado; etiquetas traducidas. Usan respuestas controladas con `CONTENT_VERIFY` activado solo en esta prueba. No miden si la auditoría de Gemini real detecta errores de física: eso necesita la segunda prueba QA con temas distintos.

## Encuentra el error (`error_hunt_v1`)
`python tests/error_hunt_backend.test.py` y `node tests/error_hunt.test.js` cubren: contrato local de la solución (3 a 6 pasos numerados consecutivos desde 1; cada opción cita un paso existente o es la única opción «ningún paso tiene error»), soluciones limpias que el servidor decide y una clave coherente con el tipo pedido, clave privada, descarte de ítems mal formados o repetidos, descarte de los señalados por la auditoría, corrección sin proveedor, idempotencia por `attempt_id`, aislamiento por versión, disponibilidad con un solo tema, evento `DISCRIMINATION` con `variant: 'error_hunt'`, corrección escrita calificada con rúbrica (provisional, idempotente, solo tras un diagnóstico correcto, rechazada en soluciones limpias), evento `ERROR_FIX` ignorado por el panel experto y ausencia total de `EVIDENCE`. Usan respuestas controladas; no miden si Gemini real escribe errores bien escondidos ni si el paso señalado es de verdad el erróneo (eso depende del verificador y del reporte «Esto está mal»).

## Enséñale a Beto (`teach_beto_v1`)
`python tests/teach_beto_backend.test.py` y `node tests/teach_beto.test.js` cubren: creencia e idea correcta privadas (el cliente solo recibe la apertura), auditoría de contenido al crear la actividad, estados válidos del turno, tope de 4 intercambios con cierre automático, respuesta de Beto que filtra la idea correcta rechazada sin guardar nada, idempotencia por `attempt_id` y conflicto con otro texto, aislamiento por meta y por versión, evento `BETO_SESSION` provisional que `expertOutcome` ignora, ausencia de `EVIDENCE`, y repaso que solo se adelanta (nunca se retrasa) cuando Beto no queda convencido. Usan respuestas controladas; no miden si Gemini real inventa creencias falsas verosímiles ni si califica bien una explicación: eso necesita una prueba real con temas distintos.

## Retos del mundo real (`real_world_challenges_v1`)
`python tests/real_world_challenges_backend.test.py` y `node tests/real_world_challenges.test.js` cubren: contrato del reto (2–6 pasos, 2–3 campos, 10–45 min), filtro local de seguridad, auditoría de contenido, tarea oculta hasta bloquear la predicción en el servidor, informe que exige predicción previa, puertas locales antes del modelo, valoración provisional e idempotente, INSUFFICIENT sin evento, NOT_SUPPORTED que solo adelanta el repaso, nunca EVIDENCE. Diseño en `docs/real_world_challenges_v1.md`.

## Ronda QA 2 (`fix/qa-round-2`)
`python tests/qa_round2_backend.test.py` y `node tests/qa_round2.test.js` cubren los hallazgos de la primera prueba con Gemini real: Encuentra el error normaliza pasos en negritas o en una sola línea, ya no penaliza la opción fija «ningún paso» al medir la longitud, reintenta una vez con los motivos y los informa si falla; la pista 3 se descarta si reutiliza los números de la pregunta; el reto reintenta una vez ante contrato, seguridad o auditoría y acepta mediciones cortas con dígito (p. ej. «20»); Beto no da por convencido con una sola línea; ninguna etiqueta interna llega a pantalla; la pista de la práctica de criterios nunca queda muda y siempre cuenta como ayuda. No se probó de nuevo con Gemini real (BLOCKED en el sandbox).

## Ronda QA 3 (`fix/qa-round-3`)
`node tests/qa_round3.test.js` y `python tests/qa_round3_backend.test.py` cubren la segunda prueba con Gemini real: la auditoría de Beto sabe que la creencia es falsa a propósito y Beto reintenta una vez con el motivo (además se corrigió un error que hacía fallar en silencio la auditoría cuando recibía contexto); los enunciados conservan los saltos de línea («Paso 1:» en su propia línea); la pista de criterios se ve junto al aviso «Ayuda usada» y se recupera al recargar; la práctica de criterios sobrevive a la recarga; etiquetas de reparación, fases y dimensiones en español; el mapa explica por qué faltan prácticas mientras hay una en curso; «Esto está mal» confirma el reporte; el estado «Corrigiendo…» ya no se queda pegado mientras se guarda; los retos piden materiales coherentes con los pasos y marcan datos inverosímiles como insuficientes. No se volvió a probar con Gemini real (BLOCKED en el sandbox).

## Ronda QA 4 (`fix/qa-round-4`)
`node tests/qa_round4.test.js` y `python tests/qa_round4_backend.test.py` cubren la tercera prueba con Gemini real: el historial ya no asigna a un intento de criterios la pregunta vigente de la lección (el intento guarda su propia pregunta) y resume su evaluación por criterio; la pantalla «Resultado por criterio» y el historial no muestran códigos (`option_choice`, `SATISFIED`, `recognition`, `deterministic_option_key`); razones guardadas antes de la corrección («El intento mostró conceptual») se muestran traducidas; «Listo.» se apaga a los 3 s; una práctica terminada ya no aparece como «en curso»; si falla la microlección se muestra el motivo; «¿Hay un error?» va en su propia línea; los retos exigen papel y lápiz si hay que anotar, comparan los números explícitamente y aceptan una medición de un dígito; la observación de criterios se dirige a la persona en segunda persona. No se volvió a probar con Gemini real (BLOCKED en el sandbox).

## Informe de uso (`feat/usage-report`)
`node tests/usage_report.test.js` cubre `usageReport`: meta vacía o sin campos sin lanzar; retención por 5 franjas con porcentaje solo si n ≥ 3 y repasos con ayuda excluidos; modalidades con lo provisional marcado y las vacías omitidas; días activos, eventos de 7 días, repasos vencidos y contenidos reportados; la meta no se muta; el JSON no incluye respuestas escritas; la página `report` se restaura al recargar. Diseño en `docs/usage_report_v1.md`. No se probó con Gemini real: es solo lectura de datos locales.

## Preguntas reportadas (`feat/reported-items`)
`python tests/reported_items_backend.test.py` y `node tests/reported_items.test.js` cubren: «Esto está mal» en el diagnóstico excluye la pregunta en el servidor (`excluded_items`); una pregunta excluida no se puede responder (`ITEM_EXCLUDED`) pero un intento ya registrado se repite igual (la evidencia previa no se retira); reportar desde otra meta, con otro tipo o con un id desconocido no excluye nada; otro perfil no se ve afectado; el extracto reportado se añade a lo que el generador debe evitar; borrar el perfil borra las exclusiones; el botón solo aparece en el diagnóstico y la pregunta reportada sale de la cola sin contar como respuesta. Diseño en `docs/reported_items_v1.md`.

## Confirmación local (`feat/local-confirmation`)

`python tests/local_confirmation_backend.test.py` y `node tests/local_confirmation.test.js` cubren: la pregunta de confirmación nace con prefijo `conf-` y guarda su origen; origen o tema inválidos fallan sin llamar al modelo; un primer intento inválido se reintenta con el motivo («Corrección») y dos fallos no guardan nada; una observación de la auditoría descarta y reintenta; la calificación es local e idempotente y una pregunta de otra actividad no se responde por esta ruta; `startMixed(goal,'confirm',src)` exige origen y rechaza una segunda confirmación del mismo intento; el resultado crea `CONFIRMATION` (nunca `EVIDENCE`); reto CORRECT + confirmación CORRECT da transferencia `met`, reto PARCIAL da `partial`, sin reto de origen o solo el reto no cambia la capa; Beto o corrección confirmados suman comprensión y «No lo sé» no suma; un fallo adelanta el repaso. Diseño en `docs/local_confirmation_v1.md`.

## Fotos en los retos (`feat/challenge-photos`)

`python tests/challenge_photos_backend.test.py` y `node tests/challenge_photos.test.js` cubren: sin fotos la llamada al modelo no cambia (`images=None`); fotos válidas (JPEG, PNG, WebP) llegan al modelo y su base64 no aparece ni en el resultado ni en la base; más de 2, tipo no permitido, base64 inválido, firma incorrecta, vacía o > 1 MB se rechazan sin llamar al modelo; cambiar la foto con el mismo `attempt_id` es conflicto; `_gemini_call` y `_anthropic_call` ponen la imagen antes del texto (sin red); el cliente valida el payload, muestra el aviso de privacidad y no guarda las fotos en la meta ni en `localStorage`. Diseño en `docs/real_world_challenges_v1.md`.

## Ajustes de la ronda QA 5 (`fix/qa-round-5`)

`node tests/qa_round5.test.js` cubre: si Gemini no devuelve la pregunta del diagnóstico (respuesta vacía o error), la app reintenta una vez sola antes de mostrar el mensaje, con un máximo de dos llamadas; con una pregunta ya lista no llama al modelo; una pregunta usada o reportada no cuenta como disponible. También comprueba que las vistas de cobertura (lista del objetivo, «Ahora», cobertura del perfil, mapa de habilidades y sus registros) usan etiquetas en español para las dimensiones (`conceptual`, `interpretation`, `equation_manipulation`…) y no las claves técnicas. El historial de «Aprendizaje» es del perfil completo por diseño («Historial auditable del perfil seleccionado»), mientras que el Informe es de la meta activa: por eso sus contadores de ayuda pueden diferir. Los identificadores `attempt-…` se mantienen dentro del desplegable de auditoría «Registros de la habilidad».

## Ajustes de la ronda QA 6 (`fix/qa-round-6`)

Causa comprobada del fallo «No pude preparar una pregunta» tras «Esto está mal»: la acción posterior al reporte se ejecutaba dentro de la tarea «Enviando reporte…», que mantenía la app ocupada, y la tarea de pedir otra pregunta se descartaba sin llamar al servidor (por eso no había ninguna petición fallida). `reportButton` ahora ejecuta esa acción cuando la tarea de envío ya terminó, y solo si el envío tuvo éxito. `node tests/qa_round6.test.js` lo reproduce (falla si se restablece el orden anterior). El mensaje de rechazo de `/api/confirmation` ahora indica la familia y dimensión pedidas y las recibidas, sin añadir reintentos automáticos (la prueba `evidence_confirmation` sigue exigiendo una sola llamada).

## Ajustes de la ronda QA 7 (`fix/qa-round-7`)

- Diagnóstico: si la revisión de contenido descarta **todas** las preguntas de un lote, se regenera una vez con el motivo (mismo patrón que lecciones y retos); si se descarta solo una parte, no se reintenta. Máximo 4 llamadas (generar, auditar, generar, auditar). Lo cubren `tests/content_trust_backend.test.py`.
- Comprobación de evidencia: la prueba real mostró que el modelo escribía la dimensión en el campo de familia («pedí explanation / conceptual; recibí conceptual / conceptual»). El prompt ahora separa los dos campos explícitamente. El contrato y la regla de una sola llamada no cambian (`tests/evidence_confirmation.test.py`).
- «Aprendizaje» aclara que las modalidades nuevas se resumen en «Informe» (su historial viene de las respuestas guardadas en el servidor).

## Opciones sin pistas de longitud (`fix/choice-balance`)

La respuesta correcta se descarta si es claramente la opción más larga: al menos 12 caracteres y 25 % más larga que la opción incorrecta más larga (`CHOICE_LONGEST_GAP`, `CHOICE_LONGEST_RATIO`). Se suma a la regla anterior (el doble del promedio). Las opciones cortas, como cifras, nunca se descartan por longitud, y en Encuentra el error la opción fija «no hay error» no cuenta para la comparación. El prompt pide que cada opción incorrecta tenga la misma precisión, vocabulario y estructura que la correcta, que al menos una sea tan larga y específica como ella, y que la correcta no sea la única con cifras, unidades o matices. Como la regla es más estricta, el diagnóstico (también cuando falla el contrato, no solo la revisión), la práctica intercalada y la composición se regeneran una vez con el motivo del descarte, igual que lecciones, retos, Encuentra el error y confirmaciones; máximo dos generaciones. La lección por pasos conserva su respaldo (la explicación completa). Lo cubren `tests/choice_balance_backend.test.py`, `tests/prompt_quality.test.py`, `tests/qa_round2_backend.test.py` y `tests/prompt_bench.test.py` (los casos sintéticos «bien formados» se reequilibraron).

## Acceso en red privada (`feat/private-network-access`)

`python tests/private_network_access.test.py` comprueba que sin configurar nada el servidor queda igual (solo `127.0.0.1` y su origen), que `LEARNSCIENCE_HOST` y `LEARNSCIENCE_ORIGINS` añaden solo orígenes exactos, que los valores inválidos detienen el arranque, y con un servidor HTTP real que otro origen recibe 403 salvo que esté en la lista. Diseño en `docs/private_network_access_v1.md`.

## Telemetría de uso (`feat/usage-telemetry`)

`python tests/usage_telemetry.test.py` comprueba con respuestas simuladas que cada llamada al modelo deja una fila en `llm_calls` con tokens de entrada, salida y razonamiento (Gemini y Anthropic); que sin `usageMetadata` la fila queda con `NULL` y la llamada funciona; que un 429 o una salida incompleta se registran con `ok=0`; que un error al registrar nunca rompe la llamada; que el rechazo por límite o por falta de clave no se registra; que la tabla no guarda clave, prompt ni perfil; que tras reiniciar sobre la misma SQLite el contador diario parte de las filas guardadas y nunca baja; y que `/api/usage/summary` agrupa por ruta y acota los días. Diseño en `docs/usage_telemetry_v1.md`. No se probó con Gemini real ni en navegador: el bloque «Costo de IA» del informe es solo lectura y no se ejercitó en pantalla.

## Respuesta como dato (`fix/evaluate-data-delimiters`)

`python tests/evaluate_data_delimiters.test.py` captura el prompt que recibe el modelo en `evaluate`, `micro_start`, `micro_repair`, `repair_diagnosis` y `micro_zoom` y comprueba que una respuesta que intenta dar órdenes aparece solo entre `<<< >>>`, que un `>>>` o `<<<` escrito por la persona se elimina y no puede cerrar el cerco, y que «No sé» sigue devolviendo `UNKNOWN` sin llamar al modelo. No hay contrato nuevo de evidencia. No se probó con Gemini real: una instrucción dentro del cerco reduce, pero no elimina, el riesgo de que un modelo la obedezca.

## Novedad en la integración (`feat/integration-novelty`)

`python tests/integration_novelty.test.py` y `node tests/integration_novelty.test.js` comprueban que `_lesson_from_raw` declara novedad solo con `novelty_basis` de al menos 15 caracteres y un enunciado distinto de `check`, `guided` e `independent`; que sin base, con base corta o con el mismo enunciado no se añade ningún campo; que la base se acota; que el esquema y el prompt la piden solo en la integración; y, en JS, que una integración correcta sin ayuda con novedad cuenta como variante nueva independiente, que con ayuda no es independiente, que un rol guiado no obtiene transferencia y que una lección legacy conserva el contrato actual. Diseño en `docs/integration_novelty_v1.md`. No se probó con Gemini real: no sabemos aún con qué frecuencia el modelo declara una novedad verdadera.

## Repaso de temas saltados (`feat/placement-skip-review`)

`node tests/placement_skip_review.test.js` comprueba que al terminar el diagnóstico seis temas saltados reciben seis repasos con vencimientos repartidos entre 1 y 5 días y un evento `PLACEMENT_REVIEW_SCHEDULED` cada uno; que un tema con repaso previo no cambia; que sin temas saltados no se programa nada; y que programar no cambia `verified()`, la cobertura ni los eventos de evidencia. Diseño en `docs/placement_skip_review_v1.md`. No se probó en navegador ni con Gemini real.

## Caducidad del panel experto (`feat/expert-staleness`)

`node tests/expert_staleness.test.js` (con reloj simulado) comprueba que una capa cumplida hace 61 días pasa a `stale` y la etiqueta del tema baja, que a los 59 sigue `met`, que el repaso correcto a 10 días es parcial y a 30 cumplido, que un repaso sin ayuda reciente evita la caducidad de retención y uno con ayuda no, que sin eventos la capa es `none`, que los eventos sin fecha no caducan, que la discriminación también caduca y que el panel no escribe eventos. `tests/expert_panel.test.js` actualizó sus umbrales de retención (7 → 30 y 1 → 7 días). Diseño en `docs/expert_panel_v1.md`. No se probó en navegador.

## Confianza en el selector (`feat/selector-confidence`)

`node tests/selector_confidence.test.js` comprueba que un fallo con confianza 90 produce `REPAIR` con el motivo nuevo; que con confianza 30 la decisión no cambia; que un acierto posterior, una evaluación supersedida o un evento legacy sin `learner_signal_version` desactivan la regla; que un `UNKNOWN` posterior no la borra; que la reparación abierta conserva prioridad (`RESUME_REPAIR`); y que el selector no modifica sus entradas. Diseño en `docs/selector_confidence_v1.md`. No se probó en navegador.

## Producción corregida localmente (`feat/local-production`)

`python tests/local_production_backend.test.py` y `node tests/local_production.test.js` comprueban con modelo simulado la corrección numérica (tolerancia del 2 %, unidad normalizada, coma decimal, número correcto con unidad distinta = fallo `units`, sin valor = `UNKNOWN`) y de orden (dos pasos intercambiados = fallo; pasos publicados barajados); que la clave no sale en la respuesta pública; la idempotencia por `attempt_id` y el conflicto con otra respuesta; el rechazo de ítems de otra meta, otro perfil u otra versión; `applicable:false` y la auditoría fallida dos veces sin guardar nada; y, en JS, la disponibilidad, el respaldo de numérico a orden, el registro como `EVIDENCE` independiente por el camino central con `evaluator_trust:'deterministic'`, que el fallo cuenta y `UNKNOWN` no suma, que un tema sin la dimensión en su cobertura no acredita ninguna y un humo de la vista. Diseño en `docs/local_production_v1.md`. No se probó con Gemini real ni en navegador.

## Ejemplo que se desvanece (`feat/faded-examples`)

`python tests/faded_examples_backend.test.py` y `node tests/faded_examples.test.js` comprueban con modelo simulado que el paquete (resuelto + huecos) se valida y guarda con ids `fade-`, sin clave pública; que 2 o 6 pasos, 0 o 3 huecos, un hueco que no pasa el filtro de calidad, enunciados iguales, pasos vacíos y la auditoría fallida dos veces rechazan todo sin guardar nada; que un ítem `fade-` no se responde por otras rutas ni al revés; y, en JS, que en modo `consolidate`, `repair` o sin modo no se pide, que un fallo de la ruta o un paquete inválido deja la lección continuar sin aviso, que el ejemplo se puede saltar y que responder huecos registra `FADED_STEP` sin ningún `EVIDENCE`, ni cobertura ni repasos. Diseño en `docs/faded_examples_v1.md`. No se probó con Gemini real ni en navegador.

`node tests/open_answer_trust.test.js` comprueba que los aciertos calificados solo por el modelo exigen un ancla local (sin ancla no es suficiente; con ancla sí; una contradicción posterior la invalida), que los eventos anteriores y los deterministas cuentan como hoy, y que el marcador `TRUST` no es intento, acierto ni contradicción.

`node tests/daily_session.test.js` comprueba que el plan diario es determinista, que respeta reparación abierta y poca cuota, que un tema sin enseñanza no entra en práctica mixta ni de cálculo, que cambiar de fecha crea un plan nuevo conservando el anterior en eventos, y que construir o saltar el plan no cambia cobertura, `verified()` ni calendario.

`node tests/discrimination_daily.test.js` comprueba que un acierto de discriminación (`DISCRIMINATION`) no suma al conteo diario de aciertos, que sí lo hacen `EVIDENCE` de aprendizaje y `COMPOSITION`, que eventos anteriores al inicio de la sesión no cuentan, y que el panel del día no muestra discriminación como acierto de dominio.

## Perfil de experto por dominio

`python tests/expert_profile_backend.test.py` y `node tests/expert_profile.test.js` comprueban con modelo simulado que el perfil se rechaza con 3 o 9 competencias, nombres repetidos, `area_ids` vacío o ajeno, riesgo inválido y criterio fuera de 20–220 caracteres; que una competencia con un área sin abrir nunca es «Demostrada», que una capa caducada no cuenta, y que `EXTERNAL_VALIDATION` no cambia `verified()`, cobertura ni capas.

## Fuentes del aprendiz

`python tests/grounded_sources_backend.test.py` y `node tests/grounded_sources.test.js` comprueban con modelo simulado que una cita ausente del fragmento o de menos de 20 caracteres se descarta (y sin citas válidas el estado es `uncited`), que una fuente de otro perfil o meta nunca se recupera, que el texto de la fuente queda dentro de `<<< >>>` sin delimitadores propios, los límites de longitud y de 20 fuentes, el duplicado, la recuperación determinista, el borrado en cascada y que sin fuentes el prompt no cambia. En JS, las tres insignias y que ninguna operación escribe evidencia.

## QA ronda 8: etiquetas en español, selector seguro y tamaño de fuentes

`node tests/qa_round8.test.js` comprueba que todos los tipos de error del evaluador tienen etiqueta en español (sin «attention» visible). `selector_confidence.test.js` cubre ahora que un fallo seguro en un tema posterior al primer pendiente repara ese tema, y `grounded_sources.test.js` que una fuente corta no se rotula «1 mil caracteres».

## Enseñanza directa (`feat/direct-teaching`, fase 5 T1)

`python tests/direct_teaching_backend.test.py` y `node tests/direct_teaching.test.js` comprueban con modelo simulado que el paquete (ideas, pasos, ejemplo análogo y comprobación) se valida y guarda con ids `direct-`, sin clave pública; que 1 o 5 pasos, ideas vacías o de más de tres, pasos fuera de 20–450 caracteres, un ejemplo con el enunciado de la pregunta, un paso que contiene el criterio interno, una comprobación que no pasa el filtro de calidad o que repite la pregunta, y la auditoría fallida dos veces rechazan todo sin guardar nada (una sola falla reintenta con el motivo); que la pregunta y el criterio viajan entre `<<< >>>`; y que un ítem `direct-` no se responde por otras rutas ni al revés, ni desde otro perfil o meta. En JS: que el botón «No sé» existe en las fases de práctica y no en el diagnóstico ni la confirmación; que un «No sé» declarado crea `s.direct` y `DIRECT_TEACHING` con el `UNKNOWN` como único `EVIDENCE`; que un `UNKNOWN` con otro `error_type` conserva el comportamiento anterior; que la enseñanza avanza un paso por pantalla y `DIRECT_CHECK` no crea `EVIDENCE`; que, tras volver, el acierto a esa pregunta no es independiente (la línea base sin enseñanza sí lo es); que en `REVIEW` el calendario no cambia; que un segundo «No sé» ofrece la lección completa sin otra llamada; y que un fallo de la ruta o un paquete mal formado deja la sesión utilizable. Diseño en `docs/direct_teaching_v1.md`. No se probó con Gemini real ni en navegador.

## Salidas cuando la reparación no ayuda (`feat/stuck-exits`, fase 5 T2)

`node tests/stuck_exits.test.js` comprueba con modelo simulado que un diagnóstico de reparación terminado sin laguna confirmada (cierre `PARTIAL`) deja `s.stuck` con el intento padre y ofrece «Enséñamelo» sin crear `EVIDENCE` extra; que aceptar abre la enseñanza directa de esa pregunta con `source_attempt_id` del intento que abrió la reparación y registra `STUCK_OFFER` con `accepted:true` (y `false` con «Ahora no»); que una laguna confirmada, `closeRepairEpisode` directo o un abandono no ofrecen nada; que contestar la pregunta o elegir otro tema borra la oferta; y que «Abandonar reparación» desde el inicio de la meta deja el mismo estado (episodio, pila de contextos, sesión, eventos, evidencia y cobertura) que el «Abandonar episodio» existente, y no aparece sin episodio abierto. Diseño en `docs/stuck_exits_v1.md`. No se probó con Gemini real ni en navegador.

## Ejemplo con huecos tras la explicación completa (`feat/faded-after-explanation`, fase 5 T3)

`node tests/faded_examples.test.js` cubre ahora, además de lo anterior, que con la explicación completa y modo `initial` o `scaffold` «Ahora lo intento» pide el ejemplo antes de la comprobación (y que saltarlo o terminarlo lleva a ella sin volver a ofrecerlo); que en modo `consolidate`, `repair` o sin modo no se pide; que un ejemplo ya hecho, saltado o visto no se repite; y que un fallo de la ruta o un paquete inválido pasa a la comprobación sin aviso de error. Diseño en `docs/faded_examples_v1.md`. No se probó con Gemini real ni en navegador.

## Plan de estudios (`feat/study-plan`, fase 5 T4)

`node tests/study_plan.test.js` comprueba con estado sintético que `studyPlan(goal, at)` es determinista y no escribe nada; que un tema con prerrequisito sin completar queda `locked` con `missing` y pasa a `ready` al completarlo (o al continuar con pendientes, sin declarar dominio); que `next` coincide con `selectTutorAction` y, si este no devuelve tema, cae al primer `ready`; que un tema saltado por diagnóstico es `skipped` y nunca `done`; que un repaso vencido se marca (`review` o `review_due`); que una meta sin áreas es un solo grupo «Ruta» y los temas fuera de toda área abierta no se pierden; que `unlocks` nunca supera 3 ni incluye dependientes indirectos; que la vista muestra la recomendación, los estados en palabras y, al elegir un tema bloqueado, «Te conviene primero» con «Ir a» y «Aprender este de todos modos» sin `confirm()`; que este último solo añade `PLAN_OVERRIDE` (más la decisión del tutor) y deja cobertura, `verified()` y repasos intactos; y que el inicio de la meta resume el plan y enlaza a la página completa. Diseño en `docs/study_plan_v1.md`. No se probó en navegador.

## Sistema visual v2 (`feat/visual-theme-v2`, fase 5 T5)

`node tests/visual_theme.test.js` comprueba que los 14 tokens existen con los valores del plan en el tema claro y en el oscuro; que los pares de texto (`--ink`/`--bg`, `--ink`/`--surface`, `--muted`/`--surface`, `--on-go`/`--go`, `--bad`/`--bad-bg`, `--sun`/`--surface`, `--info`/`--surface`) cumplen contraste WCAG ≥ 4.5 en ambos; que `VISUAL_CSS` incluye `prefers-reduced-motion`, `:focus-visible`, altura táctil de 44 px y la regla de 640 px; que toda clase asignada con `className=` en `app.js` tiene estilo; que el estilo se instala una sola vez con id `ruta-visual-v2`; y que el selector de tema recuerda la elección, ignora valores inválidos, no se rompe si `localStorage` lanza y no modifica la meta. No valida el aspecto real en un navegador.

## Pantalla de lección (`feat/lesson-ui`, fase 5 T6)

`node tests/lesson_ui.test.js` comprueba que `lessonProgress` devuelve las cinco etapas en orden sin marcar `done` ninguna posterior a la actual y una sola etapa en los demás modos; que `verdictInfo` mapea `CORRECT`→`.good`, `PARTIAL`→`.bad` «Casi: falta una parte», `MISCONCEPTION`→`.bad` «No es correcto» y cualquier otro estado (incluido `UNKNOWN`) →`.unknown` «Sin evaluar», con el feedback íntegro; que la sesión muestra el progreso en texto, mueve «Cobertura», «Por qué se eligió» y «Adaptación» a «Por qué esta actividad» y conserva todos los textos y botones de antes; que tras responder solo «Continuar» es principal; y que el hito solo aparece tras un acierto con el tema verificado, dice «Completado con apoyo» si hubo ayuda, no aparece tras `PARTIAL`, `MISCONCEPTION`, `UNKNOWN` ni sin verificación, queda obsoleto con evidencia posterior y no escribe eventos al cerrarlo. No valida el aspecto real en un navegador.

## Inicio como camino (`feat/path-ui`, fase 5 T7)

`node tests/path_ui.test.js` comprueba que el inicio de la meta tiene exactamente un nodo `is-next`, el recomendado por `studyPlan`, con el único botón principal «Seguir: <tema>»; que un tema con prerrequisito sin completar es `is-locked`, uno verificado `is-done` y uno saltado `is-skipped` y nunca `is-done`; que las áreas sin abrir van al final atenuadas con «≈N temas»; que el orden es encabezado, camino, «Más práctica» plegado y cifras; que todos los botones del inicio anterior (lista medida con el código de T6) siguen en el árbol; que la línea se dibuja una sola vez por carga; y que pintar el inicio no escribe evidencia. No valida el aspecto real en un navegador.

## Racha y meta diaria (`feat/motivation`, fase 5 T8)

`node tests/motivation.test.js` comprueba qué cuenta como respuesta de estudio (aciertos y fallos sí; exposición, «No sé», auditoría, correcciones y eventos de registro no); la racha (3 respuestas por día, un hueco por cada 7 días, dos huecos cercanos la rompen, hoy sin estudiar no rompe, racha rota vuelve a 1, cruce de medianoche con fecha local, varias metas suman); la meta diaria 5/10/20 con valores inválidos rechazados y guardada solo en `store.motivation` sin tocar las metas; la pantalla (racha en la navegación, anillo, selector, hito una vez por día y sin escribir eventos, sin las palabras «dominio», «nivel» ni «experto»); y que plan y cobertura no cambian. No valida la sensación de uso en un teléfono.

## Navegación plegable en móvil (`fix/mobile-nav`)

`node tests/nav_menu.test.js` (DOM simulado) comprueba que todos los botones de navegación de antes (Perfiles, Metas, Aprendizaje, Preferencias, Plan, Ruta y mapa, Nivel experto, Fuentes, Informe, Tema: …) siguen en el árbol con su texto, ahora dentro de `.nav-links`; que existe «Menú» con `aria-expanded='false'` y `aria-controls`; que al pulsarlo pasa a `'true'` y el contenedor gana `is-open`; que cada botón de navegación lleva a su página (`aria-current`) y cierra el menú, incluso el de la página actual; que «Reintentar guardado» es hijo directo de la barra, fuera de `.nav-links`, para que siga visible en móvil; y que alternar el menú no modifica la meta, no añade eventos y no guarda nada.

`node tests/browser_smoke.test.js` arranca `tools/serve_controlled_demo.py` (SQLite en `os.tmpdir()`, puerto libre, proveedor controlado, sin Gemini) y abre el perfil «DEMO VISUAL SINTÉTICA» en Chromium real con Playwright. En 390×844 comprueba: sin errores de página ni de consola, sin desplazamiento horizontal, barra no fija, cerrada en una sola fila (≤ 80 px) y sin cubrir más del 15 % del alto tras `scrollTo(0,1400)` (también con el menú abierto), «Plan» oculto hasta pulsar «Menú» y cerrado de nuevo al navegar, todos los botones de `.nav-links` con el menú abierto de al menos 44 × 44 px, Enter sobre «Menú» que alterna y deja el foco en el botón, el menú que se cierra al navegar desde el contenido («Seguir: …») y exactamente un botón principal visible en el inicio. En 1280×900 comprueba «Plan» visible, «Menú» oculto y barra fija. Mata el servidor al terminar, también si falla. Si Playwright no está disponible, falla con un mensaje claro y no se omite.

`python tools/ensure_playwright.py` prepara la prueba de navegador: con `CI=true` (GitHub Actions) instala Playwright (versión fijada, 1.63.0) y Chromium; en local solo verifica que Playwright se resuelva. Así `run_ci.py` ejecuta localmente cada línea `run:` sin instalar nada. No validan iPhone/Safari real ni un teléfono físico.

## Escalera de enseñanza (`feat/teaching-ladder`)

`python tests/teaching_ladder_backend.test.py` y `node tests/teaching_ladder.test.js` comprueban con proveedor simulado y SQLite temporal que: el peldaño 2 de `/api/teach/direct` con `avoid` rechaza un paso cuyo cuerpo normalizado coincide (también en el segundo paso), reintenta una vez con el motivo y, si falla de nuevo, no guarda nada; que el peldaño 3 devuelve `{model_answer, why:[2..4]}` válido, usa el criterio interno, no guarda ítems y rechaza conteos o longitudes inválidos, y la auditoría fallida dos veces; que `rung` inválido, `avoid` que no es lista o con más de 6 elementos se rechazan sin llamar al modelo; que los campos ausentes dan exactamente el comportamiento del peldaño 1; y que «no entiendo», «no lo entiendo», «no sé cómo empezar», «no tengo idea», «no me acuerdo» y «no recuerdo» (con o sin acentos y con puntuación final) devuelven `UNKNOWN`/`lack_of_exposure` sin llamar al modelo mientras que frases parecidas dentro de una respuesta más larga sí se evalúan. En JS: la secuencia «No sé» x3 sube 1, 2, 3 sin repetir y el cuarto solo ofrece «Seguir con otro tema»; otra pregunta empieza en 1 y la escalera se reinicia en una visita nueva; una evaluación incierta no sube; `directFull` sube; un check fallado ofrece «Explícamelo de otra forma» con la idea errónea; el tope de intentos ofrece el peldaño 3 tras un fallo y no tras un acierto; el cierre `PARTIAL` desde `REPAIRING` y `PARENT_RETEST` deja la oferta con la opción extra; los pasos no resueltos muestran hasta dos botones; el fallo de la ruta no avanza, no guarda ni revela la referencia; la respuesta posterior a cada peldaño cuenta con ayuda y nunca es independiente; `REVIEW` no mueve el calendario; el peldaño 3a ofrece el prerrequisito y el 3b reprograma y regenera la lección solo al salir; el ejemplo con huecos existente se ofrece tras el peldaño 2; no se crea ningún `EVIDENCE` nuevo y un estado sin `s.ladder` se carga. Diseño en `docs/teaching_ladder_v1.md`. No se probó con Gemini real ni en navegador (solo `browser_smoke`, que no alcanza estos generadores).

Revisión de `feat/teaching-ladder`: además, el servidor rechaza sin llamar al modelo un peldaño 3 sin `reference` o cuyo enunciado coincide con un ítem de clave privada del perfil (y no bloquea por ítems de otro perfil), y comprueba que `misconception` llega entre `<<< >>>`, truncado a 300 caracteres y sin delimitadores inyectados en los peldaños 2 y 3. En JS: tras el 3b la pregunta se invalida al mostrarse la respuesta (no al salir), salir por navegación (`newVisit`) y volver con el mismo enunciado deja la respuesta con ayuda >=3, `hint_level_max` máximo e `is_independent:false` (también en `REVIEW`), `goal.ladder_shown` sobrevive a guardar, tiene tope y no afecta a metas antiguas, un reintento tras un peldaño 1 o 2 sigue con ayuda; «No lo entendí; vuelve al ejemplo», «No recuerdo» y el fallo de un repaso abren la escalera (con el calendario de `REVIEW` por las reglas vigentes); tras un 3a se permite el 3b solo si el prerrequisito ya no falta; «Ir a ese tema» no marca ayuda a la primera respuesta del prerrequisito; y un `s.direct` antiguo `repeat` o sin pregunta se descarta. Mutaciones comprobadas: quitar la defensa de `prepareRecord`, y no invalidar al mostrar el 3b, hacen fallar `teaching_ladder.test.js`. Los tests existentes no cambiaron en esta revisión.

`python tests/judge_model.test.py` y `node tests/judge_model.test.js` comprueban con `urlopen` simulado y SQLite temporal que: sin variables los tres roles usan `GEMINI_MODEL` (misma URL y `judge_model` igual al modelo base); `LEARNSCIENCE_JUDGE_MODEL` enruta `evaluate` y `micro_step` y `LEARNSCIENCE_AUDIT_MODEL` enruta `audit_content`, mientras la generación sigue con el modelo base y el rol no se filtra a llamadas posteriores; todas las funciones de juicio usan `judge_gemini`; un nombre de modelo inválido se rechaza sin llamar al proveedor (juez con error, auditoría falla abierta con constancia); un fallo del juez no reintenta con el modelo barato, no devuelve veredicto y en el criterio de explicación queda `NOT_EVALUATED` sin `judge_model` ni `CORRECT`; el fallo del auditor conserva la forma abierta y suma a `audit_failed_open`; la clave no se imprime; `/api/models` no expone secretos. `tools/sample_for_review.py` no modifica la base (hash y mtime), no mezcla perfiles, no inventa `judge_model` en datos anteriores y respeta `--n`. En JS: `prepareRecord` copia `judge_model` válido al evento, no lo inventa, no cambia independencia ni resultado, descarta valores inválidos y las líneas/avisos de pantalla cubren el caso «mismo modelo». Diseño en `docs/judge_model_v1.md`. No se probó con Gemini real ni en navegador.

Revisión de `feat/judge-model`: además, `prepareRecord` no copia `judge_model` a una corrección manual (`_source`/`_actor`), `validate_store` descarta `judge_model` inválido sin rechazar el evento, el servidor aborta al arrancar con variables de rol inválidas, un fallo del juez configurado en el criterio de explicación libera la reserva `PENDING` (nada guardado y el mismo `attempt_id` se puede reintentar; una evaluación `EVALUATED` no se libera), los envoltorios de rol restauran el rol previo (anidados y con excepción) y un test estático obliga a clasificar cada llamada a `gemini`/`judge_gemini`/`audit_gemini`. La herramienta de muestra ordena por más reciente (oferta activa de la escalera primero, `time_ns` normalizado), tolera bases antiguas y valores nulos, rechaza `--out` que sea la base o termine en `.sqlite3`/`.sqlite`/`.db` y rotula quién calificó cada intento. Mutaciones comprobadas: no restaurar el rol, no liberar la reserva y copiar `judge_model` en la corrección manual hacen fallar los tests.

`node tests/adaptive_schedule.test.js` comprueba (cliente, sin proveedor ni navegador) que sin historial suficiente (0 o 1 repaso válido, datos legacy sin campos nuevos) el intervalo coincide con la escalera `[1,3,7,14,30,60,90]`; que los aciertos independientes diferidos estiran el intervalo (más si llegó tarde, menos si el tema es difícil) y los fallos lo acortan sin volver siempre a 1 día; los límites duros (mínimo 1 día, máximo 180 o `schedule_config.max_days`); que la ayuda, `UNKNOWN`, el repaso inmediato, la auditoría, el acierto frágil, los intentos sin `attempt_id` y los duplicados no cambian nada y una corrección sustituye al evento original; el aislamiento por meta/perfil; el factor personal (1,0 con menos de 20 repasos vencidos, 0,6–1,6, los anticipados no cuentan); el determinismo (también con eventos en otro orden); que responder un repaso real vía `applyResult` fija la fecha y el motivo, que `UNKNOWN` no cambia nada y que un intento duplicado se rechaza; que el crédito jerárquico solo pospone la fecha de prerrequisitos directos de la misma meta (no cambia peldaño, historial, pregunta, cobertura ni crea `EVIDENCE`, deja `REVIEW_DEFERRED` con `creates_evidence:false`, es idempotente, acotado y no actúa con fallo, ayuda, acierto frágil, repaso inmediato, fuera de ventana ni con prerrequisitos de otra meta); que el tope diario no pierde repasos, prioriza por retraso relativo y por prerrequisitos de lo que se estudia, conserva el orden anterior cuando no hay desborde, descuenta lo respondido hoy, respeta `daily_cap` y no reescribe `due`, y que sesión de hoy y panel/informe lo muestran sin escribir nada. Mutaciones comprobadas: aceptar ayuda, aceptar `UNKNOWN`, contar duplicados, que el crédito cambie el peldaño del prerrequisito, que un fallo dé crédito, quitar el tope diario, quitar el mínimo de 20 repasos, quitar el máximo de días y que el fallo no baje el intervalo hacen fallar el test. Diseño en `docs/adaptive_schedule_v1.md`. No valida el ajuste con memoria real de personas ni el aspecto en navegador.

Revisión de `feat/adaptive-schedule`: además, `tests/adaptive_schedule.test.js` comprueba que una corrección manual de un repaso que deja de ser acierto válido revoca los aplazamientos (`REVIEW_DEFERRAL_REVOKED`, sin `node_id`, `creates_evidence:false`) y devuelve la fecha original, que el evento corregido conserva los campos temporales y sigue en el modelo como fallo y que la nota se borra; que el selector con tope toma el primer repaso ofrecible aunque los primeros de la cola tengan exposición reciente, que el selector, `buildDailyPlan` y `startBrief` abren el mismo primer repaso y que con el cupo agotado el selector automático no ofrece repaso pero «siete minutos» sí; que `deferrals`/`schedule_note` malformados se sanean al importar; que el motivo no se muestra desfasado tras `lapseReview`, `ladderReschedule` ni un cambio de fecha; que el cupo diario no cuenta dos veces correcciones ni auditoría; el envejecimiento en días absolutos; que un prerrequisito aplazado respondido en su fecha original se evalúa contra ella (`AFTER_DUE`, `due_at` original) y entra al factor personal; que 3 fallos + 8 aciertos limpios se recupera (`stretch ≥ 1`), solo pesan las últimas 12 entradas y el factor personal no pasa de 1,25; y que el informe no cuenta repasos de nodos inexistentes. `python tests/adaptive_schedule_backend.test.py` comprueba con SQLite temporal que el servidor descarta sin rechazar `deferrals` y `schedule_note` malformados (no lista, `[null]`, números inválidos), acota longitudes, conserva los válidos en la ida y vuelta y sigue rechazando referencias a nodos inexistentes. Mutaciones comprobadas: no revocar aplazamientos, no copiar los campos temporales, quitar el envejecimiento, evaluar contra el `due` aplazado y mostrar el motivo sin comprobar la fecha hacen fallar el test.

## Fórmulas y «Explora la relación» (`feat/rich-content`, `rich_content_v1`)

`node tests/rich_content.test.js` y `python tests/rich_content_backend.test.py` comprueban, con DOM simulado extendido (`createElementNS`, `createTextNode`; los demás tests no cambian), proveedor controlado y SQLite temporal, que: el convertidor de LaTeX acotado produce la estructura MathML exacta (fracciones, sub/superíndices, raíces, griegas, `\cdot \times \pm \le \ge \neq \approx \Delta \sum \int`, `\left…\right`, `\text{}`, `^\circ`) con `alttext` igual al LaTeX original y sin `aria-label`; que lo no soportado, mal balanceado, demasiado largo o sin `createElementNS` devuelve `null` y el texto se muestra idéntico; que `$` huérfano, precios (`$5 y $6`), `\$` y fórmulas inválidas mezcladas con válidas se tratan sin romper nada; que el texto sin `$` sale igual que con `E()`; que el texto del aprendiz (historial, respuestas) no se interpreta y ninguna llamada a `X(...)` usa campos del aprendiz; que `compact` es idéntico al de main (texto del aprendiz y JSON de memoria con `$` o precios se cortan en plano) y que `compact_rich`/`richClip` (mismos resultados en Python y JS) solo retroceden ante una fórmula abierta cercana y válida, nunca devuelven vacío y se usan solo en una lista cerrada de campos de contenido generado; que `echo $HOME/$USER`, `$x=$y;`, `grep ^a$|^b$`, `pre` y `backticks` no se interpretan, que `\frac12x`, `x^10` y `(x_1,2)` se convierten por token, que más de 24 fórmulas y los caracteres de control/formato dejan el texto literal; que el evaluador respeta precedencia (`-2^2`, `2^3^2`), lista blanca de funciones, rechaza `constructor`, `__proto__`, `window`, `this`, `a.b`, `x[0]`, llamadas a funciones no permitidas, multiplicación implícita, expresiones largas o muy anidadas, identificadores no declarados, y devuelve no finito (sin lanzar) en división por cero, con paridad Python/JS en `0^-1`, `(-1)^(1/0)`, `1/(0^-1)`, `min(1,0^-1)` y dígitos de ancho completo; que el evaluador de Python da los mismos resultados que el de JavaScript sobre los mismos casos (se ejecuta Node desde el test); que `exploreValidate`/`validate_explore` exigen 1–4 variables, nombres válidos y no reservados, todas usadas, `min<value<max` estricto, rangos finitos y salida finita y variable en una rejilla; que el validador rechaza `1/(x-1.3)` y `tan(x)` (muestreo por variable), pasos que no dividen el rango, valores fuera de la malla y enteros JSON gigantes, mide el tamaño igual en Python y JS, y la predicción local exige segmento monótono, sin cambio de signo y variable positiva (`1000+0.1*x`, no monótono y valor 0); que `make_explore` exige un perfil existente, aplica el tope diario por perfil, sigue esquema → validador → `audit_content` → un reintento con el motivo → error en español sin guardar nada, y responde «no aplica» sin reintentar; que el texto de la meta/tema/lección llega al modelo con `_as_data`; que los esquemas JSON no cambiaron y los diez generadores incluyen la nota del subconjunto; que `validate_store` valida cada bloque una sola vez (caché por hash) y, junto con `normalizeGoal`, descarta un `explore` malformado, enorme o con id largo sin rechazar el almacén, conservan los válidos y no persisten el árbol compilado; que la calificación numérica local da lo mismo con y sin `$` en enunciado y desarrollo, rechaza unidades con `$` o `\` y no interpreta `$60$` como número; y que la interfaz sigue predecir → explorar → comprobar: la respuesta correcta de la predicción la calcula el cliente, `EXPLORE_VIEWED` y `EXPLORE_PREDICTION` llevan `creates_evidence:false`, se registran una sola vez por bloque, y no crean `EVIDENCE`, ni cambian cobertura, `verified()`, última exposición ni la meta diaria (`studyAnswers`). Diseño en `docs/rich_content_v1.md`. No se probó con Gemini real ni en Safari.

## LaTeX sin `$` (`bare_latex_render_v1`)

`node tests/bare_latex_render.test.js` (sin navegador) comprueba que, en un texto sin `$` con un comando de la lista `LATEX_COMMAND_NAMES` de `app_legacy.py` (`\frac`, `\int`, `\sqrt`, `\sum`…), solo se convierte el tramo matemático con el mismo convertidor que `$...$` (`bare_latex_spans_v1`: el tramo empieza en el comando, o en operandos pegados sin espacio, y termina antes de una palabra de 2+ letras; `Explica por qué el número \frac{9}{4} es racional.` conserva sus espacios alrededor de `\frac{9}{4}`; `dx` es diferencial y no corta el tramo); que un texto sin comandos ni `$` devuelve `null` y se pinta igual que `E()`; que un tramo no convertible (llave sin cerrar, comando desconocido, fórmula más larga que el límite) queda literal sin impedir convertir los demás; que el texto con `$` no cambia respecto a `rich_content_v1`; que el enunciado del historial de aprendizaje y la evaluación del modelo se pintan con `X()` (no `E()`); y que el estado de una laguna se muestra en español (`gapStatusLabel`: confirmada, sospechada, descartada). Sigue sin haber `innerHTML`. No se probó con Gemini real ni en Safari.

`node tests/browser_smoke.test.js` añade, en Chromium real a 390×844 y sobre la lección preparada en la página (la semilla del demo no cambia), que una fórmula produce elementos `math` con tamaño real y namespace MathML (incluida una `<mfrac>` y una de bloque), que lo no soportado y un precio se ven tal cual, que no hay desplazamiento horizontal con fórmulas ni con la exploración, que los deslizadores miden ≥ 44 px, que la gráfica SVG cabe en pantalla y usa tokens del tema (el trazo cambia en el tema oscuro), que el teclado mueve el deslizador y que no hay errores de consola. No valida Safari ni iPhone reales.

Mutaciones comprobadas (`feat/rich-content`): aceptar identificadores no declarados (evaluador JS y Python), que `EXPLORE_PREDICTION` declare `creates_evidence:true`, que el historial del aprendiz pase por `X`, que `richClip`/`compact` no corten antes de una fórmula partida, que `validate_store` no sanee `explore`, que `EXPLORE_PREDICTION` cuente como respuesta de estudio, que un fallo de conversión devuelva un `<math>` vacío, que `compact` vuelva a cortar en una fórmula, que `_pow` no imite `Math.pow` o `NUMBER_RE` acepte dígitos Unicode, que se quite la guarda de lección sustituida, que `make_explore` no reintente con el motivo y que el validador no exija `min<value<max` hacen fallar los tests.

## Caso práctico y validación de un mentor (`feat/authentic-performance`, `authentic_performance_v1`)

`python tests/authentic_performance_backend.test.py` y `node tests/authentic_performance.test.js` comprueban, con proveedor controlado (juez y auditor simulados), SQLite temporal y funciones de `app.js` en Node con DOM simulado, que: el generador del caso sigue esquema, validador estricto, `audit_content`, un reintento con el motivo y error en español sin guardar nada; la rúbrica por etapa, la respuesta modelo y las etiquetas irrelevantes viven solo en servidor y no aparecen en ninguna respuesta, exportación ni almacén (se buscan cadenas centinela en todas las salidas); solo hay un caso activo por meta (índice único parcial); la calificación por etapa es idempotente, en orden y rechaza respuestas conflictivas; las citas del juez se verifican contra el texto del aprendiz y, si no coinciden, el criterio baja a «no evaluable»; un juez caído no deja veredicto y permite reintentar con el mismo `attempt_id`; el texto del aprendiz siempre va dentro de `_as_data`; ver la respuesta modelo cierra el caso; en el cliente una etapa solo genera evidencia sin ayuda y con veredicto válido (nunca con «No sé», `UNKNOWN`, ayuda ni dimensión alterada), nunca como transferencia, varias etapas del mismo caso cuentan como una sola observación y la calificación del modelo sin ancla local no llega a suficiente; el paquete para el mentor es HTML autocontenido con todo escapado, sin rúbrica ni respuesta modelo; el código de verificación (HMAC con secreto local) se liga al contenido guardado; y `MENTOR_ATTESTATION` no cambia cobertura, independencia, capas, racha ni calendario, el panel distingue «sin validar», «validado por mentor (declarado)», «con observaciones» y «vencido» (60 días, una fecha futura no alarga la vigencia), y la edición y anulación dejan rastro sin borrar. Diseño y límites en `docs/authentic_performance_v1.md`: la atestación no impide validarte a ti mismo. No se probó con Gemini real ni en navegador.

Revisión del supervisor (misma rama): las mismas dos pruebas cubren además el panel sin ancla local, el MAC de la atestación (falta, alterado, otra instalación, fechas futuras, `goal_id`, revisiones duplicadas o sobre anuladas), la evidencia de caso contrastada con el servidor (rechazo si no coincide; sin verificar si el caso no existe aquí), casos casi repetidos, la carrera de dos solicitudes, fugas del juez, citas copiadas del enunciado, la conciliación de todos los casos del historial y el informe de reto insuficiente.

## Alojamiento, inicio de sesión opcional y recordatorios (`feat/hosting-ready`, `hosting_ready_v1`)

`python tests/hosting_ready.test.py` (servidor HTTP real en un hilo, SQLite temporal, `urlopen` bloqueado: sin red) y `node tests/hosting_ready.test.js` (script real de la pantalla de login y `app.js` con DOM simulado) comprueban que: el servidor se niega a arrancar (proceso real, código 2) en `0.0.0.0`, `::` o una IP pública sin `LEARNSCIENCE_AUTH=required`, y con `required` sin contraseña o con un valor inválido, y que el arranque por defecto sigue sirviendo sin cookie ni Origin; el modo `off` es idéntico a antes (POST sin Origin 200, Origin ajeno 403, `/api/health` completo, CSP y cabeceras sin cambios, login 400); el hash es PBKDF2-SHA256 ≥ 600 000 iteraciones con sal aleatoria, la verificación es en tiempo constante y rechaza formatos rotos, una contraseña de 11 caracteres se rechaza, `--set-password` usa `getpass`, no acepta no coincidentes ni cortas y cierra todas las sesiones; el login correcto da cookie `HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000` (con `Secure` solo tras `LEARNSCIENCE_TRUST_PROXY=1` y `X-Forwarded-Proto: https`), en SQLite solo se guarda el hash del token, la caducidad es deslizante, logout y cambio de contraseña invalidan, el límite de intentos por IP crece, bloquea incluso con la contraseña correcta y se olvida; que **todas** las rutas de `ROUTES` y una lista de GET devuelven 401 sin sesión, las listas públicas son exactamente las revisadas, la pantalla de login no contiene nada del JS de la app y `/api/health` sin sesión es `{"ok":true}`; CSRF (Origin obligatorio y permitido con sesión); y para el calendario: iCalendar válido (solo CRLF, líneas ≤ 75 octetos plegadas sin partir UTF-8, texto escapado, `UID` estables y únicos, `DTSTAMP`, `VALARM`, `RRULE`), repasos agrupados por día desde `reviews[].due` guardados (vencidos en hoy, nodos inexistentes y fechas inválidas ignorados), centinelas del aprendiz y el `profile_id` ausentes, ocultar nombre, token ≥ 128 bits guardado como hash y nunca devuelto, 404 genérico para tokens inválidos, regenerar y desactivar revocan, aislamiento por perfil, borrado de perfil, límite de sondeo y el token enmascarado en el registro. También: hora flotante sin `Z`/`TZID` igual a ambos lados de un cambio de horario, conversión de fechas con el desfase del cliente, manifiesto, iconos PNG válidos (192, 512, 180) y SVG, metadatos de instalación, ausencia de service worker y CSP sin relajar. En Node: «Cerrar sesión» solo con auth activo (menú y perfiles), 401 con recarga, panel «Recordatorios» (payload con hora, días, zona y ocultar nombre; enlace `webcal://`; regenerar con confirmación; desactivar; el enlace no se vuelve a mostrar), el aviso al abrir (solo con repasos vencidos, sin estudio hoy, descartable, no escribe eventos) y estilos de las clases nuevas.

`node tests/browser_smoke.test.js` añade, en Chromium a 390×844 y sin configurar nada, que la app carga sin pantalla de login, `/api/auth/status` dice `off`, hay manifiesto, `apple-touch-icon` y los dos `theme-color`, no existe «Cerrar sesión» y el panel de recordatorios no desborda.

Mutaciones comprobadas: quitar la protección por defecto de una ruta, permitir POST sin Origin con auth activo, no revocar sesiones al cambiar la contraseña, poner `Secure` sin confiar en el proxy, no escapar el texto del `.ics`, no plegar líneas, incluir un dato del aprendiz en el `.ics`, aceptar un token revocado y aceptar `0.0.0.0` sin auth hacen fallar los tests.

Sin validar: un iPhone real (suscripción al calendario, «Añadir a pantalla de inicio», refresco periódico), el Calendario de iOS real con `webcal://` por HTTP, HTTPS real detrás de un proxy (cookie `Secure`, `X-Forwarded-*`), la imagen de Docker (no se construyó) y un servidor alojado de verdad. El flujo login → app → cerrar sesión se comprobó una vez a mano en Chromium contra el servidor real, no en CI. Diseño en `docs/hosting_ready_v1.md` y `docs/hosting_v1.md`.

Revisión del supervisor (misma rama): las mismas pruebas cubren además: el volumen global de fallos solo ralentiza (el dueño entra tras 25 fallos ajenos; sustituye al antiguo bloqueo global), el bloqueo duro por IP con LRU de 10 000, la reserva del intento antes de verificar (60 peticiones simultáneas: como mucho 5 verificaciones; límite de 2 PBKDF2 concurrentes y 429 con la reserva liberada), la cookie `ruta_device` (HMAC, atributos, contador propio, exención del bloqueo por IP, falsificada o rotada al cambiar la contraseña), el calendario (token válido siempre servido tras fallos propios y ajenos, `?query` ignorada), `X-Forwarded-*` ignorado de un par no confiable y creído de uno de confianza, el arranque sin auth (loopback y 100.64/10 sí; 192.168/10/172.16/fc00 solo con `LEARNSCIENCE_ALLOW_LAN_WITHOUT_AUTH=1`; `0.0.0.0` nunca), el aviso de proxy en modo `off`, el aviso de contraseña en claro, la cookie `__Host-ruta_session` con `Secure` (variable o origen `https://`), `SameSite=Lax`, caducidad absoluta de 90 días, `POST /api/logout/all`, `X-Frame-Options`/`frame-ancestors`, la validación de `Host` (positivos: enlazado, loopback, localhost, origen declarado; negativos: rebinding) y el ancla del `.ics` con servidor en UTC y cliente en America/Monterrey de noche. **`OwnerTailscaleScenario` fija el uso del dueño** (Host y Origin con la IP de Tailscale enlazada: página, API, creación de perfil, manifiesto, calendario; localhost; sitio ajeno y host ajeno bloqueados). En Node: solo `https://` en el panel con origen HTTPS y «Cerrar todas las sesiones» con confirmación.

Mutaciones de la revisión: volver a bloquear con el contador global, no reservar el intento antes de verificar, creer `X-Forwarded-For` de cualquier par, permitir 192.168.x sin auth sin la variable, no validar `Host`, quitar el tope absoluto de sesión, no servir siempre un token válido y no exigir `https://` en el prefijo `__Host-` hacen fallar los tests.

## Copia de seguridad diaria y prueba de calendario con reloj fijo (`feat/lote1-backup-tests`, `backup_v1`)

`python tests/backup.test.py` (SQLite temporal con espacios y acentos en la ruta, servidor HTTP real en un hilo, sin red ni proveedor) comprueba: copia verificada y consistente con un hilo escribiendo a la vez (pares de filas siempre completos), `integrity_check` fallido descarta la copia y conserva la anterior, detección real de una base corrupta, rotación a 14 sin tocar archivos ajenos (nombres parecidos, subcarpeta, archivo fuera de la carpeta), una vez por ejecución y solo con la última copia de más de 24 h, un fallo de copia nunca lanza y el servidor sigue respondiendo, hilo daemon, carpeta por defecto fuera del repo, permisos 0600 (solo Unix), no toma `LocalDatabaseServerLock`, `/api/backup/status` exige sesión y no filtra rutas ni nombres, y las copias no se sirven por HTTP ni entran en las exportaciones JSON. `node tests/hosting_ready.test.js` cubre el texto de la línea «Última copia».

`tests/hosting_ready.test.py::test_profile_isolation` ya no usa `datetime.date.today()`: inyecta el instante fijo `NOW_MS` en la creación de ajustes y en la construcción del calendario y compara con `20261116`.

Mutaciones comprobadas: quitar la verificación de integridad, aflojar el patrón de nombre de la rotación, conservar 13 en vez de 14, ignorar la regla de 24 h, crear la copia con 0644; cada una hizo fallar su prueba y se restauró. Cambiar la fecha esperada del calendario a otro día hace fallar la prueba de aislamiento.

Sin validar: Windows real (permisos heredados de la carpeta, rutas reales, base en uso por el servidor del PC del dueño), un servidor que lleve semanas sin reiniciarse, el disco lleno de verdad, y un navegador real para la línea de Preferencias.

## Producción en el diagnóstico (`feat/placement-production`, `placement_production_v1`)

`node tests/placement_production.test.js` comprueba la regla de estado (opción múltiple correcta + producción correcta => `held`; opción múltiple correcta + producción fallida, pendiente o no disponible => `fragile`; producción sola, también dos correctas, nunca `held` ni propaga y se rechaza), el arreglo aparte (`p.productions` frente a `p.answers`), la inferencia `heldInf` bloqueada, el evento (`evidence_role:'diagnostic'`, `is_independent:false`, `counts_as_learning_failure:false`, `contradicts_sufficiency:false`, `evaluator_trust:'model_single'`, `policy_version`), que `lastFailure` no se reinicia ni la producción cuenta como éxito independiente (con control: un fallo de aprendizaje real sí), duplicados, cuota agotada y juez caído a `fragile` sin romper el diagnóstico (una sola generación), lote único con tope de 3, la salida «seguir solo con opción múltiple» (sin dominio y con repaso programado) y la compatibilidad con diagnósticos anteriores. `python tests/placement_production.test.py` comprueba 1 generación + 1 auditoría por lote con tope de 3, cuota agotada y juez caído sin guardar nada, rúbrica ausente de la respuesta, de la exportación y de `profile_load`, feedback que copia la rúbrica sustituido, eco, respuesta corta y «no sé» sin llamar al juez, duplicado idempotente, una sola calificación por pregunta, otro perfil, inyección (respuesta entre `<<< >>>`, `>>>` eliminado) y rutas registradas. `tests/judge_model.test.py` clasifica `make_placement_production_items` (generación) y `answer_placement_production` (juez). Los tests existentes `placement.test.js` y `placement_skip_review.test.js` quitan el plan de producción tras `startPlacement` para seguir cubriendo el contrato de solo opción múltiple.

`tests/rich_content_backend.test.py` sube la lista cerrada de líneas con `compact_rich` de 27 a 29 (enunciado abierto y comentario del juez, decisión explícita).

Revisión del supervisor: nuevos tests de «seguir solo con opción múltiple» (caso d/a/b/c: sigue `fragile` y no propaga), lote `ready` con pregunta solo para `e`, evidencia previa sin producciones, reconsulta con el mismo `attempt_id`, tope y reserva en el servidor (incluidas dos hilos con `attempt_id` distintos que califican una sola vez), parafraseo de la rúbrica, auditoría abierta y motivo con Anthropic.

Mutaciones de la revisión (todas hicieron fallar su prueba y se restauraron): saltar deja `held` lo pendiente, lote `ready` que bloquea en el primer pendiente, producción como evidencia previa, sin reconsulta por tiempo de espera, sin tope de lote en el servidor, sin reserva antes del juez, sin liberar la reserva si el juez falla, sin comparar palabras, lote conservado con auditoría abierta y fallo del juez sin normalizar.

Mutaciones comprobadas (rompe, falla, restaura): permitir `held` con producción sola, guardar las producciones en `p.answers`, dejar que la producción reinicie `lastFailure`, filtrar la rúbrica en la respuesta pública, no bloquear la inferencia `heldInf`, no sustituir un comentario que copia la rúbrica, quitar el tope de 3 y permitir recalificar la misma pregunta con otro `attempt_id`.

Sin validar: Gemini real (calidad de las rúbricas y del juez, tasa de falsos negativos con respuestas legítimas), navegador (la pantalla se probó solo con un DOM simulado) y el efecto pedagógico de pedir la respuesta abierta.

## Dificultad adaptativa de la práctica (`feat/practice-difficulty`, `practice_difficulty_v1`)

`python tests/practice_difficulty.test.py` (SQLite temporal, proveedor controlado con contador de llamadas, sin red; las reglas de `app.js` se ejecutan con historias sintéticas mediante el puente `tests/practice_difficulty_runner.js`) y `node tests/practice_difficulty.test.js` comprueban: sin historial = `standard` y prompt idéntico al de antes; `/api/confirmation`, `make_production_item` y `make_lesson` aceptan `base`, `standard` y `challenge` y rechazan cualquier otro valor con error en español antes de llamar al modelo y sin guardar nada; que una práctica `base` no suma para `sufficient()` (ni sola ni mezclada) y que los eventos sin banda cuentan como antes; que un desafío sin suficiencia previa se registra como `standard` y su fallo sí contradice (también con `activityEvidence` a solas), y que un fallo en `base`, `standard` o sin banda reinicia `lastFailure`, quita la suficiencia y abre reparación; que con suficiencia un fallo en `challenge` no borra aciertos, no cambia `sufficient()`, no abre reparación ni el aviso por confianza alta, pero sí queda como dato para la banda; ayuda, `UNKNOWN`, duplicados y correcciones manuales no suben ni cuentan dos veces; la tabla de transiciones (muestra mínima 3, ventana 5, sube con ≥ 85 %, sale de `base` con ≥ 80 %, baja con ≤ 50 %, incluida la secuencia `FFSSSFSSS` que ya no se queda en `base`) y la histéresis de 2 evidencias (no oscila y no encadena dos cambios); que la profundidad de `lesson_adaptation` gana sobre la banda (`base` solo con `repair`/`scaffold`, `challenge` nunca en una lección); que cada petición sigue haciendo una sola llamada al proveedor y que ni el juez ni la auditoría se llaman de más (`practice_band` y `lesson_band` no llaman al modelo, por lo que `tests/judge_model.test.py` no cambia); que el cliente envía `base` en confirmación y producción y que el evento lo conserva con `difficulty_policy_version`; la línea «Nivel: …» con su motivo, como texto plano; y que `validate_store` tolera eventos sin banda, descarta bandas inválidas sin inventar ninguna, restaura un respaldo y no mezcla perfiles. Diseño en `docs/practice_difficulty_v1.md`.

Revisión del supervisor, también con prueba: una producción `base` correcta no crea ancla local; el panel experto no cuenta `base` como independencia y no se ofrece «Confirma con una pregunta rápida» tras un acierto `base`; los motivos «Subiste/Bajaste» solo con cambio efectivo dentro de la ventana; una lección en caché con banda caducada se regenera en `TEACH` (una vez, sin bucle, y no a mitad de la práctica); y `validate_store` retira la exención de contradicción cuando descarta una banda.

Mutaciones comprobadas (rompe, falla, restaura): que `base` cuente para `sufficient()`, que la ayuda suba la banda, que un fallo en `challenge` cambie `sufficient()`, quitar la histéresis, que una producción `base` cree ancla, que el panel cuente `base`, que la exención valga sin suficiencia previa, que la lección acepte la banda sin respetar `lesson_adaptation` y quitar la lista cerrada de valores.

Sin validar: Gemini real (si el modelo distingue de verdad una pregunta `base` de una `standard` o `challenge`, y la calidad de esas preguntas), navegador (la línea de nivel solo se probó con un DOM simulado) y el efecto pedagógico sobre la retención. Los umbrales (ventana 5, mínimo 3, 85 %/50 %, histéresis 2) son valores de ingeniería sin calibrar con datos reales.

## prerequisite_review_v1 (lote 4a, revisión de prerrequisitos desde errores)

`node tests/prerequisite_review.test.js` comprueba (cliente, sin red ni navegador): un solo fallo con `error_type='prerequisite'` no dispara y deja el salto de P intacto; dos fallos de aprendizaje en intentos distintos sí (evento `PREREQUISITE_REVIEW` sin `node_id`, `creates_evidence:false`, P deja de estar saltado y su repaso se adelanta, sin `EVIDENCE`, cobertura ni dominio en P y sin borrar `PLACEMENT_SKIP`); no cuentan los fallos de diagnóstico, `UNKNOWN`, otro `error_type`, duplicados ni los anteriores a un acierto independiente de X; la corrección manual que anula el disparador revoca (`PREREQUISITE_REVIEW_REVOKED`, sin `node_id`), devuelve el salto y la fecha del repaso, y una corrección fallo→fallo cuenta un solo intento; sin arista X→P no hay propuesta ni se crean aristas; otra meta, otro perfil y eventos de otro perfil no ven la propuesta; datos legacy sin `events`/`reviews` no fallan; en el plan P pasa a `ready`, X y su dependiente no quedan `locked` con evidencia propia, la frase llana no tiene números y el selector pone P antes que X solo cuando hay propuesta; el contador de llamadas al modelo queda en 0. `python tests/prerequisite_review.test.py` (SQLite temporal) repite los casos del disparador con la lógica real de `app.js` mediante `tests/prerequisite_review_runner.js`, comprueba cero llamadas al modelo (con `gemini` parcheado para fallar), que el servidor tolera y conserva los eventos sin `node_id`, que exportar y restaurar los conserva, que otro perfil no los ve y que los datos legacy sin propuesta se validan sin inventar nada.

Tests existentes cambiados: `tests/placement.test.js` (bloque «Skips are revoked…»): antes afirmaba que **un** fallo con `error_type='prerequisite'` en `c` reabría `b`; ahora afirma que un fallo ya no lo reabre y que dos intentos distintos sí, porque la regla única de `prerequisite_review_v1` sustituye a la de un fallo. El resto de tests existentes no cambió.

Mutaciones comprobadas (rompe, falla, restaura): que el disparador sea 1 fallo, que el evento lleve `node_id`, que la propuesta cree `EVIDENCE` en P, que X quede `locked` con evidencia propia, que la corrección no revoque y que se adivine P sin arista hacen fallar los tests. Diseño en `docs/prerequisite_review_v1.md`.

Corrección `feat/prerequisite-review-fix` (revisión de Opus): `tests/prerequisite_review.test.js` añade casos para un P a la vez en el orden del mapa (`[zeta, alfa, x]` con `x.prerequisites=['zeta','alfa']` ofrece solo `zeta`; `alfa` solo con fallos nuevos), revocar X1 sin deshacer el adelanto mientras X2 siga activa (`restored:false`; al revocar X2 se restaura), fallo en episodio de reparación que no cuenta (M9), acierto con ayuda que no reinicia el conteo (M11), P con dominio sin propuesta (M5), acierto independiente en banda `base` que no reinicia y en `standard` sí, y propuesta huérfana inerte (sin selector ni eventos nuevos). Mutaciones comprobadas (rompe, falla, restaura): quitar el filtro `repair_episode` en `prqFailures`, permitir acierto con ayuda, quitar `!verified` en `prqCandidates`, quitar el filtro de banda `base`, ordenar por `at`/`proposal_id`, restaurar siempre al revocar, quitar `prqOfferable` y revocar huérfanas.

Sin validar: Gemini real (si `error_type='prerequisite'` es fiable en el juez), navegador (solo se probó con DOM simulado), qué prerrequisito falla de verdad cuando X tiene varios.

## mobile_polish_v1 (lote 5, pulido para iPhone)

`node tests/mobile_polish.test.js` comprueba (cliente, DOM simulado, sin red ni navegador): el borrador de la respuesta abierta se guarda con la clave `ls-draft:<profile_id>:<activity_id>`, se restaura al volver, se conserva si el envío falla y se borra al enviar con éxito; un borrador de otro perfil no aparece ni se mezcla; un `localStorage` que lanza no rompe la página; el borrador no genera llamadas al servidor (contador de `fetch`), ni eventos, ni entra en la meta ni en la petición de evaluación. También hace comprobaciones textuales de `VISUAL_CSS` (cuatro `env(safe-area-inset-*)`, `min-height:44px;min-width:44px` y `font-size:16px` en el bloque de 600 px) y de `viewport-fit=cover` en `app_legacy.py`. Una prueba textual no prueba el aspecto real.

Mutaciones comprobadas (rompe, falla, restaura): quitar el borrado al enviar con éxito y quitar el perfil de la clave. Ambas hacen fallar el test (se probaron sobre copias de `app.js` con `LS_APP_JS`).

Sin validar: Safari/iPhone real (muesca, teclado, zoom al enfocar), Gemini real y otros anchos de teléfono. Ver `docs/mobile_polish_v1.md`.

## Informe de calibración del juez (`judge_calibration_v1`)

`python tests/judge_calibration.test.py` (SQLite temporal con eventos sintéticos, sin red ni proveedor) comprueba que `tools/judge_calibration.py`: calcula el acuerdo juez↔confirmación local y el desacuerdo, cuenta la corrección manual aparte (no como evaluación ni acuerdo), nunca cuenta `UNKNOWN` (del juez o de la confirmación) ni campos ausentes de datos anteriores como acuerdo, agrupa los eventos sin `judge_model` como «unknown (dato anterior)», marca «insuficiente» sin porcentaje toda celda con menos de 30 casos, no incluye texto de respuestas ni de preguntas ni el id de perfil en claro (solo hash corto), no modifica la base (hash antes y después) y rechaza `--out` igual a la base. Mutaciones comprobadas (rompe, falla, restaura): contar `UNKNOWN` como acuerdo, quitar la marca de insuficiente (`MIN_CELL=0`) e imprimir el id de perfil en claro hacen fallar el test. Diseño en `docs/judge_calibration_v1.md`. Sin validar: datos reales (pocos casos todavía) ni Gemini real.

## evidence_hardening_v1

- `node tests/evidence_hardening.test.js` (cliente, DOM simulado): el ancla no nace de una confirmación de opción múltiple; los marcadores legacy o sin origen PRODUCTION no cuentan; un ancla por orden exige 4 pasos; la exposición formativa no crea evidencia ni cambia el calendario; el hito cuenta solo aciertos independientes sin ayuda; el aviso de política es idempotente; un fallo de ancla enfría el tema.
- `python tests/evidence_hardening_backend.test.py` (sin proveedor: respuestas simuladas): la pregunta independiente que copia el enunciado del ejemplo queda como práctica; `purpose` inválido falla antes de llamar al modelo; la práctica de ancla fuerza banda standard, pide 4 pasos y publica `expected_unit` sin el valor.
- `python tests/evidence_hardening_store.test.py` (SQLite temporal): los eventos nuevos sobreviven guardar, cargar, exportar y restaurar; un marcador legacy se conserva sin versión. Es una guarda de regresión: pasa también antes del cambio.

Mutaciones comprobadas (rompe, falla, restaura): filtro de origen en `createTrustAnchor`, filtro de versión en `isHardAnchor`, mínimo de pasos, comparación con el enunciado del ejemplo, filtro de independencia del hito, exposición del reto y tipos legacy de `EXPOSURE_TYPES`.

Sin validar: aceptación con Gemini real (las pruebas usan respuestas controladas), navegador real y calibración de la paráfrasis. Ver `docs/evidence_hardening_v1.md`.

## delayed_mastery_v1 (L2a: dominio confirmado otro día)

- `node tests/delayed_mastery.test.js` (cliente, TZ `America/Mexico_City` fijada en el archivo; incluye `America/New_York` con DST): el dominio exige un acierto escrito local de otro día, 8 h después de la última enseñanza; el mismo día no confirma; la releitura no confirma; los negativos (banda base, ayuda, corregido, modelo sin ancla, clave de colocación, anterior a una contradicción, acierto con ayuda o corregido de otro día) no confirman y cada uno tiene su control positivo; el selector ofrece `CONTINUE` con propósito `wait` el mismo día y `CONFIRM` con propósito `delayed` al día siguiente; el cierre de INTEGRATE no escribe `CURRICULUM_CONTINUED`; `POLICY_NOTICE` no bloquea el selector; el reconocimiento es idempotente por versión.
- `node tests/evidence_l2_fixes.test.js` (cliente): C-a (la práctica normal no ancla; el propósito `anchor` sí), C-b (texto exacto de ancla no disponible), C-c (malformado no marca el tema; cuatro pasos para ordenar en el ancla; ambas no aplicables se registran una vez) y producción diferida.
- `python tests/delayed_mastery_store.test.py` (SQLite temporal): regresión; no se guarda `first_teaching_at`.
- `node tests/delayed_mastery_settled.test.js` (cliente): `settled` en áreas, prerrequisitos y botón de comprobación; helper único de `TEACHING_EXPOSURE`; timestamps futuros descartados; el aviso de política no tapa un tema que espera lo diferido (R1); solo numeric u ordering de 4 pasos confirma lo diferido (R2).

Pruebas existentes ajustadas a la regla nueva (ver el historial de `feat/delayed-mastery`): `adaptive_cycle`, `authentic_performance`, `evidence_hardening`, `evidence_map`, `evidence_policy`, `evidence_sufficiency`, `expert_panel`, `expert_staleness`, `lesson_ui`, `local_production`, `open_answer_trust`, `path_ui`, `practice_difficulty` (JS y puente Python), `prerequisite_review`, `study_plan`. Ninguna aserción de dominio se debilitó; donde el comportamiento nuevo es el correcto, la expectativa se cambió con un comentario.

Mutaciones comprobadas (se rompe, falla, se restaura, hash de `app.js` igual): sin mínimo de 8 h; fecha UTC; evidencia cruda; primera enseñanza en vez de la última; sin `awaitingDelayed` en `readyToAdvance`; sin filtro de versión en el reconocimiento; acierto de modelo que confirma; sin `purpose === 'anchor'` (C-a); bucle antiguo (C-c); sin `settled` en `nextAfterLesson`.

Sin validar: aceptación con Gemini real (las pruebas usan respuestas controladas), navegador real, rechazo de timestamps futuros (C6 parcial), saneo de timestamps en `normalizeGoal` y restauración (C6 parcial). Ver `docs/delayed_mastery_v1.md`.

## transfer_probe_v1 (L2b: sondeo de transferencia)

- `node tests/transfer_probe.test.js` (cliente, TZ `America/Mexico_City`): suficiencia (solo sondeos deterministas; `legacyTransfer` para el impacto), rol y evidencia sin ancla, fallo que solo enfría la transferencia, cuándo se ofrece (`TRANSFER_BUSY`, `TRANSFER_NOT_DUE`, `TRANSFER_TODAY`, `TRANSFER_COOLING`, `TRANSFER_LIMIT`), emisión y reutilización sin duplicar, banda `standard` en cliente, D5 con reintento único y «Seguir con la ruta» sin evidencia, aviso L3 tras L2 e idempotente, capa del panel y oferta visible.
- `python tests/transfer_probe_backend.test.py` (servidor, SQLite temporal, proveedor controlado): `purpose:'transfer'` rechazado por `/api/practice/produce`, `expected_unit` y cuatro pasos, ruta registrada, banda forzada, prompt aislado sin ejemplo ni preguntas previas, reintento sin texto previo, reutilización de sondeos sin responder, respuestas que liberan el tope, tope por tema desde `placement_items`, válvulas (enseñanza nueva y siete días), tope diario, candado en vuelo con dos solicitudes simultáneas, `TRANSFER_UNAVAILABLE`, distancia frente a la misma meta y frente a otra meta, y persistencia de los eventos en guardar, cargar, exportar y restaurar.
- `tests/judge_model.test.py`: registra `_transfer_attempts` como sitio de generación (no se tocó el juez).
- Pruebas existentes actualizadas por la nueva regla de transferencia: `evidence_sufficiency.test.js`, `expert_panel.test.js`, `expert_profile.test.js`. Ver `docs/transfer_probe_v1.md`.
- Sin validar: Gemini real, navegador real, y el efecto de «Seguir con la ruta» sobre el orden de la ruta.

## transfer_probe_v1: correcciones del supervisor (PR #67)

- `node tests/transfer_probe.test.js`, bloque 13: un fallo de sondeo no dispara `REPAIR` ni `PREREQUISITE` (tema propio y prerrequisito) y `chooseNext` no borra `goal.lessons`.
- Bloque 14: un acierto del sondeo de otro día confirma `delayedConfirmed` (numeric; ordering de 4 pasos); ordering de 3 pasos y el mismo día no confirman. Este bloque ya pasaba con la regla de confirmación existente; sirve de regresión.
- Bloque 15: el acuse L3 escribe un `CURRICULUM_CONTINUED` por tema afectado, sin duplicar, y el selector no vuelve a elegir ese tema (R1).
- Bloque 16: la línea de transferencia del tablero solo aparece si el sondeo es ofrecible, está topado o no hay práctica escrita posible.
- Mutaciones de estas correcciones: quitar la exclusión, acuse L3 sin continuación y línea en cada tema; cada una falla y se restaura.

## topic_closure_v1 (L3: «Ideas clave» del tema y autoexplicación)

- `node tests/topic_closure.test.js` (cliente, DOM simulado, sin navegador): fuentes grafo, lección y ninguna (tope de 7, cadenas con referencias desconocidas descartadas, prioridad de la lección actual, `$…$` sin partir); vecinos solo de la misma meta; una sola lectura `/api/graph/get`; tarjeta tras acierto en INTEGRATE, no tras REVIEW correcto; `PARTIAL`, `MISCONCEPTION` y `UNKNOWN` no abren el cierre; lectura fallida con respaldo por lección sin bucle; autoexplicación con un solo evento y sin cambios en cobertura, repasos, lecciones, sesión ni `lastExposure`; bloqueo al reabrir; `OPENED` solo al abrir; texto hostil pintado como texto y ausencia de `innerHTML` en el bloque; meta legacy sin botón.
- `python tests/topic_closure_backend.test.py` (SQLite temporal, sin proveedor): `node_id` devuelve solo el tema con `node_ids` y `lesson_refs`; orden determinista por `created_at` y `prop_id`; otro perfil o meta vacío; tema inexistente vacío; `validate_store` recorta a 600 y fuerza `creates_evidence=false`; `node_id` inexistente rechazado.
- Mutaciones comprobadas (se rompe, falla, se restaura, hash de los archivos igual): filtro por tema en cliente; `node_ids` ajenos; bloqueo al reabrir; `innerHTML`; `OPENED` al pintar; cierre tras no-acierto; texto a `/api/evaluate`; evento en `EXPOSURE_TYPES`; sin `ORDER BY`; sin filtro por `node_id` en servidor (dos variantes); sin forzar `creates_evidence`; texto sin recorte.
- Sin validar: navegador real y móvil, calidad del resumen con el modelo real, extracción sin auditoría `content_trust`, sondeo de transferencia pendiente (aproximado), y el botón del mapa solo por revisión de código. Ver `docs/topic_closure_v1.md`.

## worked_examples_v1 (L4a: inversión por pericia)

- `node tests/teaching_support.test.js` (cliente, DOM simulado, sin navegador): señales de lean (consolidate, colocación held, banda challenge, acierto independiente en la dimensión objetivo); acierto en otra dimensión no da lean; vetos (repair, scaffold, último intento «No sé» o `lack_of_exposure`, fallo posterior a la creación, revisión o unskip de prerrequisito, opt-in, pasos iniciados, lección legada sin `support`); decisión congelada con un solo `TEACHING_SUPPORT`; vista lean sin pasos ni ejemplos con huecos, con «Ahora lo intento» a la comprobación; «Prefiero ir paso a paso» con `learner_requested`; retorno a full tras un fallo o «No sé»; `STEPS_NOT_NEEDED` silencioso.
- `python tests/teaching_support_backend.test.py` (SQLite temporal, modelo simulado, sin proveedor): `consolidate` responde `STEPS_NOT_NEEDED` sin llamar al modelo; `learner_requested` lo permite; `target_dimension` llega a la adaptación; `validate_store` fuerza `creates_evidence=false` en `TEACHING_SUPPORT`.
- Mutaciones comprobadas (se rompe, falla, se restaura, hash igual): sin veto `UNKNOWN`; sin veto de fallo posterior; cualquier dimensión en la señal de acierto independiente; sin retorno a full; recalcular en cada render; sin veto de opt-in; sin veto de legado; `STEPS_NOT_NEEDED` tratado como error; sin puerta del servidor; `learner_requested` ignorado; `target_dimension` ausente de la adaptación; `TEACHING_SUPPORT` sin forzar `creates_evidence`.
- Ronda de correcciones del supervisor: «No lo entendí» y `directFull` desde COMPREHENSION/GUIDED sin congelar (full con pasos pedidos con `learner_requested`); regenerar conserva la ventana del fallo anterior; `STEPS_NOT_NEEDED` con veto se mantiene full sin aviso y sin nueva petición, sin veto pasa a lean con registro actualizado. Mutaciones: sin marcar full desde lección sin congelar, sin `first_created_at`, ventana desde `created_at` actual, STEPS_NOT_NEEDED fuerza lean con veto (la prueba corta el bucle en la sexta petición), STEPS_NOT_NEEDED sin registrar motivo. Todas fallan y se restauran.
- Sin validar: Gemini real (la puerta del servidor se prueba con modelo simulado), navegador real y móvil, y si la lección lean mejora el aprendizaje (requiere uso real). Ver `docs/worked_examples_v1.md`.

## worked_examples_v1 (L4b: ejemplo resuelto, porqués y escalera)

- `python tests/worked_examples_backend.test.py` (SQLite temporal, proveedor controlado, sin Gemini real): el público no lleva valores, claves ni pasos de gemelos; los contratos rechazados (número de gemelos, porqués fuera de 2–3, opción sin idea errónea, enunciado repetido, gemelo parecido a la lección) reintentan una vez y no guardan nada; `consolidate` responde `WORKED_NOT_NEEDED` sin modelo y `learner_requested` lo permite; la apertura es única por gemelo (otro peldaño devuelve la original; otro perfil, otra meta, índice fuera de rango y `IntegrityError` se tratan); calificación numérica (tolerancia, unidad, `UNKNOWN`), idempotencia y conflicto; `worked-local-v1`; orden de 4 pasos; el porqué abierto guarda antes de revelar y no llama al modelo; aislamiento frente a producción, huecos antiguos y `wex_role`; regla `shown` con frontera numérica; `validate_store` fuerza `creates_evidence=false` y recorta el texto; los prompts de `worked` entran en la distancia de transferencia.
- `node tests/worked_examples.test.js` (cliente, DOM simulado): lección nueva en `initial` pide `/api/lesson/worked` y no `/api/lesson/faded`; degradación a `worked=null` con una sola llamada; lecciones con `faded` siguen el flujo antiguo; `lean` sin pasos ni ejemplo abierto; `whyMode` (dos aciertos seguidos, «Dije otra cosa», duplicados); `WORKED_WHY` fuera de exposición, racha, evidencia y revisión; huecos worked fuera de la racha; escalera pura (sube, baja, mínimo, máximo, acierto parcial, `UNKNOWN` como fallo, `needs_teaching`, `solo_correct`, cierre `self_skip`); huecos sin EVIDENCE y primera respuesta por ítem; exposición formativa deduplicada; sin `innerHTML` en el bloque; `needs_teaching` vuelve a pasos; «Ya puedo solo» abre el problema solo.
- Reescrito sin debilitar: `tests/faded_examples.test.js` (las lecciones nuevas ya no piden `/api/lesson/faded`; sus garantías se conservan sobre lecciones con `faded`, y se añade la guarda de ruta). `tests/rich_content_backend.test.py`: la lista cerrada de líneas con `compact_rich` sube de 29 a 34 con 5 líneas nuevas (enunciados y pasos del ejemplo y del gemelo, y la pregunta numérica). `tests/judge_model.test.py`: `make_worked_set` se clasifica como generador. `tests/teaching_ladder.test.js` y `tests/rich_content.test.js` pasan sin cambios.
- Mutaciones comprobadas (se rompe, falla, se restaura, hash igual): quitar la puerta de consolidate en el servidor; `WORKED_WHY` en `EXPOSURE_TYPES`; `evaluator_version` con prefijo `local-production`; quitar el candado de apertura única (lectura previa y rescate de `IntegrityError`); filtrar el valor oculto en la vista pública; quitar la comprobación `wex_role` del porqué; quitar los textos de ejemplos de la distancia de transferencia; subir de peldaño con acierto parcial (detectada tras añadir su caso); usar `innerHTML` en el bloque; contar los huecos worked como racha.
- Revisión del coordinador: `workedStage` con `force` respeta `worked_skipped` y `worked_done` (prueba 14 de `worked_examples.test.js`: ejemplo terminado, saltado y dos fallos en peldaño 1, sin bucle); los `ask` de los huecos cuentan como texto visible frente a todos los valores ocultos del gemelo (caso de 333 en la pregunta de otro hueco); la UI revela un gemelo y registra una sola exposición formativa (prueba 8b); `answer_worked_item` usa `worked-local-v1` también en el hueco de opción múltiple; los pasos no-dict son `ValueError`; el bloque A de `faded_examples.test.js` recupera la exposición, la confianza y la cobertura. Mutaciones verificadas: guarda de `force`, ask frente a valores ocultos, exposición formativa, evaluator del hueco de opción múltiple, exposición de `fadedStage`, `markReviewExposure` de `applyFadedStep` y confianza nula.
- Sin validar: Gemini real, navegador real y móvil (390 px), y si la escalera mejora la retención con uso real. No hay prueba propia para: el sondeo de transferencia que coincide con un gemelo, la exposición diferida «mismo día no confirma» y MathML de `$..$` en enunciados worked.

## contrast_interleave_v1 (intercalado dirigido y contraste formativo)

- `node tests/contrast_interleave.test.js` (cliente, sin navegador): sin confundibles el orden es el de siempre; un tema confundible va antes que el repaso vencido; `CONTRAST_SHOWN` no cambia `lastExposure`, no está en `EXPOSURE_TYPES` ni `TEACHING_REF_TYPES` y `isStudyAnswer` lo ignora; sin par no se emite nada (ni opción sin enlace ni lista vacía); con par se emite un evento con `creates_evidence:false`, sin duplicar por intento; el orden de los ítems sigue el de los temas de la sesión.
- `python tests/contrast_interleave_backend.test.py` (SQLite temporal, proveedor controlado, sin Gemini real): sin enlace la pregunta conserva su forma pública; enlace inventado descarta solo esa pregunta y no guarda nada parcial; si ninguna queda válida no se guarda nada; enlace al propio tema rechazado; enlace a un tema de la meta fuera de la sesión y a una cadena del grafo guardado son válidos; `validate_store` fuerza `creates_evidence=false`; `confused_node_id` fuera de la meta se rechaza.
- Mutaciones comprobadas (se rompe, falla, se restaura, hash igual): quitar `CONTRAST_SHOWN` del tipo formativo, o sea, perder `creates_evidence=false` (falla `test_validate_store_forces_creates_evidence_false`); quitar el validador de enlaces, aceptando ids inventados (fallan los dos tests de enlace inventado).
- Alcance: solo práctica intercalada `discrimination`. No cambia evidencia, suficiencia, `independentSuccesses`, `writtenDeterministic`, juez ni calendario. Ver `docs/contrast_interleave_v1.md`.
- Sin validar: Gemini real (el modelo simulado no prueba que el modelo real elija enlaces útiles), navegador real y móvil, y si el orden dirigido mejora la retención con uso real.
- Inconsistencia previa, reportada y no corregida: `DISCRIMINATION` cuenta como acierto en el panel de pericia y en la práctica diaria (`app.js` líneas de `expertOutcome`, la capa `discrimination` y el progreso diario), aunque la política la trata como no evidencia.

## entry_level_v1 (nivel de partida, meta amplia y oferta prereqHint)

- `node tests/entry_level.test.js` (cliente, sin navegador ni red): formulario exige nivel válido y texto ≤300; `start_level` y `start_known` se guardan y se envían a `/api/map`, `/api/map/expand`, `/api/lesson`, `/api/lesson/steps` y `/api/micro/start`; `/api/evaluate` no cambia; meta antigua sin nivel no cambia; la tarjeta de división aparece, «Crear» prellena y «Seguir» la oculta; `prereqHint` dispara con 1 fallo `prerequisite` o con 2 «No sé» de intentos distintos, no con 1 «No sé» ni con el mismo `attempt_id`; no duplica la oferta de `prerequisite_review_v1`; descartar la oculta hasta un disparo posterior; `PREREQ_HINT_TAKEN` y `PREREQ_HINT_DISMISSED` no crean evidencia; ni el nivel ni la oferta cambian `placementStatuses`, cobertura ni evidencia.
- `python tests/entry_level_backend.test.py` (Gemini simulado que captura prompts, SQLite temporal): el nivel llega a los prompts de áreas y de expansión, a lección y a microtutoría; nivel inválido se ignora; meta de hasta 600 caracteres llega completa y se corta después; `split` válido se devuelve y uno inválido se descarta sin romper el mapa; `SYSTEM` contiene la regla de jerga; microtutoría recibe como máximo tres `recent_errors`; `validate_store` fuerza `creates_evidence=false` en los eventos de la oferta y rechaza un destino fuera del perfil.
- Decisión de alcance: `PREREQ_REVIEW_MIN_FAILURES` sigue en 2 y la «Regla única» de `c4c7fdd` no cambia. La oferta `prereqHint` es independiente y no toca `placementStatuses`.
- Sin validar: Gemini real, navegador real y móvil, y si el nivel de partida mejora el mapa con uso real.

## refactor_r2b: vaciado de app_legacy.py

Estado: `app_legacy.py` queda como fachada (≈6,7 KB, límite 20 KB en `tools/check_size.py`). El código de las áreas, el proveedor del modelo, `ROUTES`, `Handler` y la plantilla HTML viven en `learnscience/`. Módulos nuevos: `proveedor.py`, `servidor.py`, `casos.py` (casos largos, perfil experto y composición) y `retos.py` (`challenge_*`). `autentico.py` conserva su tamaño original porque el resto se separó en `casos.py` y `retos.py`.

Adaptaciones de pruebas. Solo cambia la fuente que se lee; las aserciones quedan iguales, salvo lo indicado en `judge_model`.

| Prueba | Antes | Después | Por qué |
|---|---|---|---|
| `judge_model.test.py` (AST de llamadas al modelo) | `app_legacy.py` | todos los archivos de `tests/_src.backend_files()`; además cuenta `modulo.gemini(...)` | Tras el movimiento el modelo se llama como atributo. Es el único cambio de lógica del test: el recuento de llamadas por función es el mismo. |
| `evaluate_data_delimiters.test.py` | texto de `app_legacy.py` antes de `HTML =` | `backend_source_without_template()` (corte por archivo) | `_as_data` ya no está en `app_legacy.py`; el corte por archivo no depende del orden. |
| `hosting_ready.test.py` (contraseña) | `app_legacy.py` | `backend_source()` | `set_password_command` sigue en la fachada; el resto del texto también cuenta. |
| `rich_content_backend.test.py` (lista cerrada de `compact_rich(`) | `app_legacy.py` | `backend_source()` | La lista de 34 líneas se conserva exacta. |
| `served_html_app_js.test.py` (sin ruta estática para app.js) | `app_legacy.py` | `backend_source()` | La prueba busca rutas en todo el backend. |
| `qa_round3_backend.test.py`, `qa_round4_backend.test.py` | `Path(app.__file__)` | `backend_source()` | `app.__file__` ya no contiene el código de las áreas. |
| `authentic_performance_backend.test.py` (ROUTES) | `app_legacy.py` | `learnscience/servidor.py` | `ROUTES` vive en `servidor.py`. |
| `qa_round1.test.js`, `qa_round3.test.js`, `mobile_polish.test.js` | `app_legacy.py` | `app_legacy.py` + `learnscience/*.py` | Mismo motivo: las frases buscadas (margen de tokens, CSS y viewport de la plantilla) están en los módulos. |

Pruebas de mutación. Cada prueba adaptada falla cuando se introduce lo que prohíbe, o cuando se quita lo que exige, en un lugar real del paquete. Después se restaura el archivo con git.

| Prueba | Mutación | Resultado |
|---|---|---|
| `judge_model` | `def _mut_probe(x): return gemini(x, {})` en `core.py` | FAIL (clasificación de llamadas) |
| `rich_content_backend` | `_MUT_RICH = lambda reasoning: compact_rich(reasoning)` en `core.py` | FAIL (35 != 34) |
| `evaluate_data_delimiters` | `_MUT_DELIM = "'<<<'+"` en `core.py` | FAIL (2 != 1) |
| `hosting_ready` | `os.getenv('LEARNSCIENCE_PASSWORD')` en `core.py` | FAIL |
| `served_html_app_js` | `'/app.js'` en `core.py` | FAIL |
| `qa_round4_backend` | «segunda persona (tú)» → «(usted)» en `criterio.py` | FAIL |
| `qa_round3_backend` | «físicamente inverosímiles» → «físicamente posibles» en `retos.py` | FAIL |
| `qa_round1.test.js` | `min(16384,max_tokens*GEMINI_OUTPUT_MARGIN)` → `min(16384,max_tokens)` en `proveedor.py` | FAIL |
| `qa_round3.test.js` | `item-prompt{white-space:pre-line}` → `normal` en `servidor.py` | FAIL |
| `mobile_polish.test.js` | `viewport-fit=cover` → `auto` en `servidor.py` | FAIL |
| `authentic_performance_backend` | `_service_probe = 1` antes de `ROUTES=` en `servidor.py` | FAIL |

Comparación AST normalizada (`c535b46` contra `HEAD`, prefijos `modulo.` retirados). Ningún nombre de nivel módulo falta. Las diferencias son intencionales: `APP_JS_PATH` (raíz del repo), `_FX_MODS` (lista de módulos), `gemini` (consulta `core.facade_patch`) y tres funciones nuevas de `core` (`register_facade`, `facade_patch`, `_FACADE_NAMESPACES`). `MICRO_SCHEMA` y `REPAIR_SCHEMA` aparecen dos veces en `reparacion.py` desde antes de r2b; no se tocaron.

Parches sobre la fachada. `app_legacy.gemini = fake` llega a `make_lesson`, `make_map`, `make_hint`, `review_question`, `micro_start`, `make_faded_example` y `evaluate` (judge). Una instancia cargada con importlib bajo otro nombre (como `reachable_dimensions`) también recibe el parche. Las demás llamadas al modelo (44 en total) se comprobaron estáticamente: todas se buscan en tiempo de llamada como `proveedor.<nombre>`, o dentro de `proveedor.py`.

Prueba de humo. `main` (c535b46) y la rama arrancan en puertos libres con BD temporal. `/` (576 509 bytes) y `/api/health` son idénticos byte a byte; la primera línea del arranque también coincide. Ambos procesos se cierran al terminar.

Límites de tamaño (`tools/check_size.py`). `app_legacy.py` pasa de 242 459 a 20 480 bytes. Se añaden `proveedor.py`, `servidor.py`, `casos.py` y `retos.py` con el mínimo de 40 KB. Los límites de las áreas no cambian.

Lo que no se movió. Los `if __name__` y las funciones `self_test` y `set_password_command` quedan en la fachada a propósito. Los parches de instancias cargadas aparte dependen del registro en `core` (`register_facade`): es el único cambio de lógica en código de producción, y fuera de pruebas no altera nada.

Revisión del supervisor (r2b, segunda ronda). `proveedor.gemini(*args, **kwargs)` reenvía a un parche exactamente la llamada original; `core.facade_patch` busca de la copia más reciente a la más antigua. `tests/facade_patch_signature.test.py` cubre ambos casos (falla antes del arreglo con TypeError, y el orden inverso se mutó a directo y falló). `authentic_performance_backend` ahora busca `_service` en todo el backend (mutación: `Z='_service'` en casos.py → FAIL). Los espacios de nombres son diccionarios, que no admiten weakref: el registro es una lista fuerte, con búsqueda inversa.

## domain_profiles_v1 (tipo de tema por meta)

Contrato: `docs/domain_profiles_v1.md`. Base: informe «Aprendizaje eficiente por dominio», D1.

- `node tests/domain_profiles.test.js` (cliente, sin navegador ni red): lista cerrada de ocho perfiles; el perfil del mapa se guarda y una entrada inválida cae a `general`; `DOMAIN_PROFILE_SET` se registra con `creates_evidence:false` y no cambia cobertura, evidencia, placement, lecciones ni sesión; un valor fuera de la lista se rechaza; el perfil solo se envía a las rutas de enseñanza y práctica de metas con perfil guardado (una meta antigua no cambia); el aviso «La app no puede comprobar» aparece para `motor`, `language` y `conceptual`.
- `python tests/domain_profiles_backend.test.py` (Gemini simulado que captura prompts, SQLite temporal, sin red): el mapa devuelve `domain_profile` y `domain_secondary` validados (inválido, ausente o con texto extra → `general`); cada perfil llega con su pauta a lección, pasos, microtutoría, ejemplo resuelto, discriminación, producción y expansión de áreas; `general` no añade nada; el texto del aprendiz no activa ni cambia una pauta.
- Alcance D1: solo pautas de prompt y etiqueta. No cambia evidencia, suficiencia, cobertura, `placementStatuses`, `teachingSupport` ni calendario. Los verificadores por dominio (D2–D5) no están incluidos.

## case_log_v1 (bitácora de casos reales y debrief)

Contrato: `docs/case_log_v1.md`. Base: informe «Aprendizaje eficiente por dominio», D2a.

- `node tests/case_log.test.js` (cliente, sin red: `fetch` se sustituye por respuestas fijas): obligatorios y longitudes; temas relacionados con ids inválidos descartados; añadir, editar y borrar (borrar exige confirmación) no mueven cobertura, `placementStatuses`, evidencia, lecciones, sesión, calendario de temas ni eventos que no sean `CASE_*`; límite de 60; repaso a los 3, 10 y 30 días, máximo uno por día, «No» reprograma a +3 días y se retira tras tres repasos; sin causa raíz no hay repaso; el repaso entra en la sesión diaria y `dailyRun` abre su pantalla; el debrief valida 2 o 3 preguntas, respuestas de máximo 600 y 2 a 4 lecciones de máximo 160; las peticiones llevan el caso como dato y el perfil; las pantallas se pintan sin error.
- `python tests/case_log_backend.test.py` (Gemini simulado, SQLite temporal, sin red): debrief válido; validador (una pregunta, cuatro, repetidas, vacías, más de 200, con la causa raíz); el texto del caso va entre `<<<` y `>>>`, un delimitador dentro del texto no cierra la valla, una instrucción inyectada no cambia el esquema ni salta el validador; el prompt del cierre prohíbe inventar datos de la planta y exige «posible»; falla del modelo → error en español que indica que el caso queda guardado; perfil o meta ajenos → rechazo sin llamar al modelo; `validate_store` limita 60, recorta longitudes, descarta `node_ids` inválidos y fuerza `creates_evidence: false`; la exportación incluye `case_log`.
- `tests/judge_model.test.py` registra `case_debrief` y `case_close` como sitios de llamada de generación.
- Archivo: al llegar a 60 activos se archiva un lote; los archivados no cuentan para el límite ni entran en repaso, y se restauran si hay hueco (cliente). El servidor recorta archivados antiguos por encima de 200 y deja `CASE_TRIMMED`.
- Mutaciones verificadas (cada una hace fallar su prueba): que un caso cree `EVIDENCE` (cliente); quitar el delimitador del texto del aprendiz (servidor); permitir dos repasos el mismo día (cliente); aceptar una sola pregunta de debrief (servidor).
- Mutación adicional: quitar el delimitador de las respuestas del cierre (servidor) hace fallar la prueba.
- Sin verificar: modelo real (Gemini) y debrief con respuestas reales; el flujo de pantalla completo en navegador (solo la prueba de humo de navegación existente).

## system_model_v1 (modelo causal del sistema y «¿qué pasa si…?», D2b)

Contrato: `docs/system_model_v1.md`. Base: informe «Aprendizaje eficiente por dominio», D2b.

- `node tests/system_model.test.js` (cliente, sin red: modelo sintético de un horno de curado): claves por producto de signos con cadenas de 1, 2 y 3 relaciones, con un signo intermedio negativo; «depende» con cadenas de signos opuestos; relaciones marcadas fuera de cadenas y preguntas; nota de la marca obligatoria y de máximo 200; una predicción no crea `EVIDENCE` ni cambia cobertura, lecciones, sesión, repasos o aprendiz; máximo 8 preguntas por sesión; diagnóstico con cuatro variables y una del modo de falla; vista por tipo; regenerar descarta marcas.
- `python tests/system_model_backend.test.py` (Gemini simulado, SQLite temporal, sin red): validador de variables (6 a 14, ids únicos, al menos dos de resultado o calidad), relaciones (6 a 24, sin autorrelaciones, sin duplicados, signo válido, extremos existentes) y modos de falla (0 a 6, variables existentes); el texto del aprendiz va entre `<<<` y `>>>`; respuesta inválida del modelo se rechaza con mensaje y sin guardar; perfil o meta ajenos se rechazan sin llamar al modelo; `validate_store` descarta modelos malformados y marcas huérfanas, y fuerza `creates_evidence: false` en los eventos `SYSTEM_*`.
- `tests/judge_model.test.py` registra `make_system_model` como sitio de generación.
- Mutaciones verificadas (cada una hace fallar su prueba): ignorar el signo intermedio de una cadena (cliente); usar relaciones marcadas (cliente); que una predicción cree `EVIDENCE` (cliente); aceptar autorrelaciones (servidor); no forzar `creates_evidence: false` al guardar (servidor); destino que no es resultado o calidad (cliente); relaciones inciertas en cadenas (cliente); permitir duplicar una pregunta el mismo día (cliente); signo no textual que rompe el guardado (servidor); perfil tomado del cliente (servidor).
- Sin verificar: modelo real (Gemini) y generación con respuestas reales; el diagrama de nodos y flechas en pantallas anchas (fuera de esta versión); el flujo completo en navegador.

## Cobertura LaTeX v2 (`latex_coverage_v2`)

`node tests/latex_coverage.test.js` (sin navegador) pasa una batería de 102 expresiones comunes (límites, acentos, `\sqrt[n]`, `\binom`, `\left…\right` con cualquier delimitador, matrices, `cases`, `aligned`, `array`, fuentes, símbolos nuevos, `\%`, espacios y estilos) en tres formas: con `$`, con `$$` y dentro de una oración sin `$`. Ninguna salida puede contener «\» ni «$». Comprueba además que `\lim` en display usa `munder` y en línea `msub`, que los acentos anidados producen `mover`, que `\binom` lleva `mfrac` con `linethickness=0`, que `\mathbb{R}` usa ℝ, que una matriz de 2×2 tiene dos filas y una de 3×3 nueve celdas, que una matriz de 11 filas o un entorno desconocido siguen rechazándose, que `\foo{x}` se dibuja como «foo» sin barra y que un tramo con llaves desbalanceadas se degrada sin `$` ni barra.

`python tests/latex_coverage_backend.test.py` comprueba que cada comando nuevo cuya inicial JSON convierte en control (`t`, `n`, `r`) se repara tras `json.loads`. `tests/latex_escapes.test.py` exige que `LATEX_COMMAND_NAMES` en `learnscience/core.py` coincida exactamente con los comandos que `app.js` acepta (ahora incluye las tablas `TEX_OPLIM`, `TEX_ACCENTS`, `TEX_FONTS`, `TEX_IGNORED`, `TEX_ENV_CMDS`, `TEX_DELIM_CMDS` y `TEX_OPNAME`).

Límites: fórmula ≤ 240 caracteres, ≤ 400 tokens, ≤ 600 nodos, profundidad 8, matrices y entornos ≤ 10×10. Un comando desconocido ya no rechaza la fórmula: se dibuja como texto recto (`mtext`) sin barra. Un tramo que no convierte se muestra sin `$` ni barra de comando, nunca crudo.

Superíndices sin base (`30^\circ C`, `25 ^\circ C`) se pintan como `30°C` sin «^» suelto (la base vacía se acepta solo como `^`/`_` tras un espacio o al inicio del tramo). `repair_latex_escapes` repara una racha de UNA letra (`\n`+`e`, `\n`+`u`, `\t`+`o`) solo si el valor es matemática (contiene `$` o un comando de 2+ letras): en prosa, un salto real seguido de «e», «u» u «o» NO se convierte en `\ne`, `\nu`, `\to`. Limitación conocida: un `\nu` suelto en prosa sin `$` tampoco se repara.

Mutaciones comprobadas: volver a rechazar la fórmula entera ante un comando desconocido (`\foo{x} produce MathML` falla) y quitar `\lim` de la detección sin `$` (falla la batería). Lo que no se valida: Gemini real, Safari y iPhone, y el resultado visual de cada símbolo en Chromium más allá de `browser_smoke`.

## language_practice_v1 (idiomas)

- `node tests/language_practice.test.js` y `python tests/language_practice_backend.test.py` (CI: «Run language practice tests»).
- Cubre: calificación determinista y «casi» por acento, alternativas, Leitner, dominio (2 días, ≥7 días), límite de 3000 palabras,
  dictado palabra por palabra, actividad oculta sin voz, paso 1 de retroalimentación sin forma correcta, paso 2 solo para lo no
  resuelto, validadores de lote y de errores (fragmento no literal descartado), perfil ajeno rechazado antes del modelo, y que
  ningún evento LANG_* cambie cobertura ni evidencia.
- Mutaciones (cada una debe hacer fallar una prueba): aceptar «casi» como acierto; revelar la forma correcta en el paso 1; aceptar
  un fragmento que no es literal.
- Revisión: borrador restaurado tras render, paso 1 con subrayado sin forma correcta y paso 2 solo para lo no resuelto (DOM simulado), voces tardías, atributos de campo, dictado por alineación.

## motor_practice_v1 (práctica de habilidades manuales, D5)

Contrato: `docs/motor_practice_v1.md`. Base: informe por dominio, habilidades motoras.

- `node tests/motor_practice.test.js` (cliente, sin red): validador de ejercicios (métrica, meta, lista de 3 a 6 puntos sin repetidos, señales de error y nota de seguridad obligatoria en temas de riesgo); dirección de la métrica; la autoevaluación es obligatoria antes de guardar una sesión y el resumen solo aparece cada 3 sesiones, después de guardarla; progresión sin modelo (bloque a variable, subir meta, volver a bloque); prueba en frío solo tras dos días naturales y «retenido (autodeclarado)» según la última prueba; recordatorio a 30 días, como máximo uno por día local; la foto deja solo la huella sha256; el registro se recorta a 1000; ninguna operación cambia cobertura, lecciones, sesión ni revisiones, ni crea `EVIDENCE`.
- `python tests/motor_practice_backend.test.py` (Gemini simulado, SQLite temporal, sin red): validador del plan (métrica, meta positiva o «si» en sí o no, de 1 a 4 ejercicios, lista de 3 a 6, señales de error acotadas, nota de seguridad obligatoria en riesgo); progresión fija en el servidor; el tema va entre `<<<` y `>>>` y una instrucción inyectada no salta el validador; respuesta inválida se rechaza sin guardar; perfil o meta ajenos y nodo inexistente se rechazan antes de llamar al modelo; la foto exige al menos una imagen válida, devuelve solo la huella y la foto no queda en el almacén; `validate_store` descarta planes y entradas malformados, recorta el registro a 1000 y fuerza `creates_evidence: false` en los eventos `MOTOR_*`.
- `tests/judge_model.test.py` registra `make_motor_plan` y `make_motor_photo_comment` como sitios de generación.
- Mutaciones verificadas (cada una hace fallar su prueba): prueba en frío el mismo día (cliente); sesión sin autoevaluación (cliente); sesión que crea `EVIDENCE` (cliente); resumen cada 2 sesiones (cliente); foto con bytes en el evento (cliente); recordatorio sin límite diario (cliente); lista de 2 puntos admitida (servidor); riesgo sin nota obligatoria (servidor); evento `MOTOR_*` sin forzar `creates_evidence` (servidor).
- Revisión del supervisor (cambios aplicados): el recordatorio es de solo lectura al pintar (dos pintados seguidos no cambian el estado ni registran evento; la acción lo registra una vez); la prueba en frío usa días naturales locales (23:00 día 1 → 08:00 día 3 permite; 00:30 y 23:30 del mismo día niegan; 48 h exactas con dos días locales permite), y la mutación a milisegundos falla; el ejercicio de riesgo no muestra ninguna acción sin reconocer la nota; la gráfica se escala y lleva ejes; el panel separa práctica registrada, retención autodeclarada y dominio verificado; una edición conserva el riesgo; el servidor descarta un riesgo sin nota.
- Mutaciones de la revisión (cada una hace fallar su prueba): pintar registra el recordatorio; prueba en frío en milisegundos; acciones visibles sin reconocer la nota; gráfica sin escalado; edición que quita el riesgo; servidor que admite riesgo sin nota.
- Paridad: la lista de palabras de riesgo de `learnscience/motor.py` y de `web/97-motor.js` da el mismo resultado sobre una muestra de textos.
- Sin verificar: modelo real (Gemini) para planes y comentarios de foto; flujo completo en navegador de la pantalla de práctica (solo la prueba de humo existente, que comprueba que el botón de entrada es secundario); audio (fuera de v1).

## audit_fixes_v1 (correcciones de la auditoría final)

Contrato: `docs/rich_content_v1.md` (nota de versión `audit_fixes_v1`) y `docs/motor_practice_v1.md` (lista de riesgo).

- `node tests/latex_coverage.test.js`, sección 7: puerta de `$...$` (símbolos y dinero), `\mathrm` con comandos, `\( \)`, modo sin `$`, espacio tras `$`, comandos nuevos, `\SI`, `\ce`, alttext sin barras.
- `node tests/rich_content.test.js` y `node tests/bare_latex_render.test.js`: contratos que cambian a propósito. El alttext pasa a `frac a b` (antes `\frac{a}{b}`). Una letra suelta seguida de palabra es texto (`2\cdot x es` → `x es` como texto).
- `python tests/audit_fixes_v1.test.py` (sin red): pista con `richInto` y `RICH_NOTE`, campos del modelo por `X()`, borradores (idiomas, bitácora, motor), etiquetas en español de las relaciones entre metas, tablero (motor condicional, «Más herramientas»), paridad Python/JS de la lista de riesgo de motor y «pintura en polvo» exige nota, README con PowerShell, JSON no válido en español, `start_known` como dato.
- Mutaciones comprobadas (cada una hace fallar su prueba): volver a `E()` la pista (`audit_fixes_v1`); quitar la normalización de `\( \)` (`latex_coverage`); rechazar `\mathrm` con comandos dentro (`latex_coverage`).
- No cubierto: `RESTORABLE_PAGES` no se amplió (bitácora, modelo, idiomas y motor exponen datos personales al recargar; solo se añadieron borradores).

Pruebas antiguas que no estaban listadas en este documento (sí están en `ci.yml`):

- `tests/adaptive_cycle.test.py`, `tests/accept_joint_candidate.test.py`, `tests/controlled_demo.test.py`, `tests/criterion_contract_immutability.test.py`, `tests/tutor_integrity.test.py`, `tests/repair_visual_demo.test.py`, `tests/visual_demo_seed.test.py`.
- `tests/criterion_checkpoint.test.js`, `tests/evidence_map.test.js`, `tests/goal_relations.test.js`, `tests/goal_relations_persistence.test.py`.

## code_practice_v1 (práctica de programación verificada, D3)

Contrato: `docs/code_practice_v1.md`. Base: informe por dominio, programación.

- `node tests/code_delayed.test.js` (cliente, zona horaria fija): la evidencia de código confirma lo diferido solo con code-tests-v1, ≥4 casos, otro día con 8 h y sin ayuda; dos ítems distintos cuentan como dos éxitos.
- `node tests/code_practice.test.js` (cliente, sin red ni navegador): comparación de salida; orden de Parsons con sangría válida; sangría del editor; evidencia solo para escritura elegible (`code-tests-v1`, `production_kind` `code_tests`); sin `innerHTML`; aviso de activación.
- `python tests/code_practice_sandbox.test.py` (sin red): ejecución apagada por defecto; cada construcción prohibida se rechaza con mensaje; tiempo límite real; salida recortada; entorno del hijo vacío.
- `python tests/code_practice_backend.test.py` (Gemini simulado, SQLite temporal, sin red): la clave de predecir es la salida real; código inválido no se guarda; Parsons descarta casos que no coinciden; cualquier orden que pase cuenta; casos ocultos no salen; evidencia solo en la primera respuesta, sin ayuda y con todos los casos; idempotencia; aislamiento por perfil.
- `python tests/code_practice_mutations.test.py` (copia del repo, sin red): aplica trece defectos (permitir import, quitar el tiempo límite, usar la salida del modelo como clave, contar ayuda, revelar ocultos, contar reintentos, ignorar el apagado, quitar el límite de memoria, pasar el entorno del padre, quitar la prueba de determinismo, igualdad sin tipo, confirmar con otro evaluador, …) y exige que la suite falle en cada uno. Tarda unos 2 min.
- Sin verificar: Gemini real; pantalla en navegador; Windows real (el Job Object se prueba con la API simulada, sin ejecutar en Windows); pistas (no existen en v1).

## browser_flow_v1 (recorrido completo en navegador, lote 1a)

Prueba: `node tests/browser_flow.test.js` (Playwright con Chrome, 390×844). Servidor real con proveedor simulado: `tools/serve_flow_demo.py` (sin Gemini ni proveedor de pago; SQLite temporal fuera del repo; orden de opciones con semilla fija). Incluye un segundo arranque con el reloj adelantado un día para los repasos. Límite de la prueba: 3 minutos.

Controles del simulador (solo para la prueba): `GET /__control?delay=/api/lesson:5000&fail=/api/lesson:1` retrasa o hace fallar la primera llamada al proveedor de cada petición; `GET /__control?reset=1` lo limpia. Las peticiones HTTP a `/api/lesson` se cuentan en el navegador, no las llamadas al proveedor: una microlección hace generación y auditoría (dos llamadas al proveedor por petición).

Salida antes del arreglo (`web/` y `app.js` del commit base `b587264`, misma prueba):

```
browser_flow_v1 FALLO: no apareció «Paso 1 de la lección por pasos o Empezar por» en 25000 ms. Botones visibles: Menú | Continuar con pendientes | Esto está mal | Ahora lo intento | Probar la lección por pasos otra vez
Llamadas al modelo simulado: {"/api/goal/expert-profile":2,"/api/lesson":3,"/api/map":2,"/api/map/expand":1,"/api/placement/items":4,"/api/placement/production/answer":3,"/api/placement/production/items":2}
```

Salida después del arreglo:

```
browser_flow_v1: OK
```

Estabilidad: 15 ejecuciones seguidas, 15 OK (cada una 42 llamadas simuladas y unos 12 s). Una ejecución previa falló en «fin del tema»: la vuelta de respuestas salía al ver la caja de respuesta deshabilitada mientras el servidor calificaba; el bucle ahora espera a un estado estable (caja habilitada, resultado o fin del tema).

Medidas (una de las 15 ejecuciones correctas):

| etapa | toques | alto/844 | botones | llamadas | rutas | ms |
|---|---|---|---|---|---|---|
| perfil nuevo | 1 | 2.1× | 4 | 0 | - | 172 |
| crear meta | 1 | 1.3× | 3 | 4 | goal/expert-profile 2, map 2 | 114 |
| diagnóstico | 25 | 1.3× | 2 | 10 | map/expand 1, placement/items 4, placement/production/answer 3, placement/production/items 2 | 1717 |
| primera lección | 7 | 1.8× | 5 | 5 | lesson 3, lesson/steps 2 | 5697 |
| pasos | 22 | 1.5× | 3 | 1 | lesson/step/repair 1 | 1075 |
| fallo y reparación | 24 | 2.0× | 6 | 10 | context/create 2, context/step 6, evaluate 1, graph/extract 1 | 1461 |
| acierto y fin del tema | 21 | 2.0× | 4 | 10 | confirmation 3, evaluate 7 | 1481 |
| día siguiente: repasos | 6 | 2.4× | 7 | 2 | evaluate 1, review 1 | 498 |

Qué comprueba la etapa «primera lección»: con `/api/lesson` retrasado 5 s, «Menú» abre, «Aprendizaje» se abre y se navega, y la meta responde; con el primer intento fallando, el aviso del proveedor aparece en el estado de la página, `/api/lesson` se pidió una sola vez hasta ese punto, y el reintento abre la lección en «Paso 1».

Qué comprueba «día siguiente»: el repaso se responde en la interfaz y se espera un resultado y una llamada a `/api/evaluate`.

Cambios de código asociados:

- `web/07-explorar-expresiones.js`: `task()` devuelve `false` si la acción se descarta por estar ocupado. Una vista que recibe `false` llama a `markViewPending` y, al terminar la acción en curso, `repaintDiscarded` repinta solo si seguimos en el mismo perfil, página, meta y tema, y no hay un aviso de error.
- `web/90-cierre-hosting.js`: `render()` vuelve a pintar siempre (sin aplazamiento global).
- Llamadores que tomaban el descarte por fallo del contenido y ahora lo distinguen: `fadedStage` y `workedStage` (`web/30`; antes ponían `l.faded`/`l.worked` a `null`), explicación directa (`web/40`; antes la marcaba `failed`), otra explicación de un paso (`web/40`), práctica y reto (`web/55`), caso práctico (`web/65`), comprobación de confirmación (`web/79`), microlección y lección por pasos (`web/85`), pregunta de diagnóstico (`web/20`, `ensurePlacementItem`, que devuelve `'busy'`) y pregunta abierta del diagnóstico (`web/20`, `ensurePlacementProduction`, que antes saltaba la pregunta sin aviso).
- `tests/reachable_dimensions_runner.js`: la sesión pide `/api/lesson/steps` tras generar la microlección. La aserción de peticiones es un cambio de comportamiento deliberado.

Mutaciones comprobadas (cada una hace fallar la prueba):

- Volver a aplazar `render()` mientras hay una tarea: falla al crear el perfil (la vista no se repinta).
- Repintar siempre al terminar una tarea, sin `viewPending` ni comprobación de error: falla porque el aviso del proveedor se borra.

Sin validar:

- Gemini real: todo lo anterior usa proveedor simulado.
- Safari, iPhone y teléfono real: solo Chrome de escritorio con viewport 390×844.
- Los descartes de `fadedStage`, `workedStage`, explicación directa, práctica, reto, caso y confirmación no tienen prueba de navegador propia; solo los cubre la revisión de código.
- Fallo de paso con PARTIAL o MISCONCEPTION: en esta versión ambos abren reparación; el recorrido lo cubre así y no se cambió en el lote 1a.

## lote 1b (Hoy, Mi camino, Más y pantalla de estudio)

Medidas en `tests/browser_flow.test.js` con Chrome real y proveedor simulado, viewport 390×844 (`SHOTS_DIR=/home/claude/lotes/shots_1b`):
toques, alto de la página en múltiplos de 844 px, botones visibles y llamadas al simulador por etapa. Comparación con la tabla del lote 1a (misma prueba de navegador; los milisegundos varían entre ejecuciones y no se comparan):

| etapa | toques 1a → 1b | alto/844 1a → 1b | botones 1a → 1b | llamadas 1a → 1b |
|---|---|---|---|---|
| perfil nuevo | 1 → 1 | 2.1× → 2.1× | 4 → 4 | 0 → 0 |
| crear meta | 1 → 1 | 1.3× → 1.3× | 3 → 3 | 4 → 4 |
| diagnóstico | 25 → 25 | 1.3× → 1.3× | 2 → 2 | 10 → 10 |
| primera lección | 7 → 11 | 1.8× → 1.2× | 5 → 6 | 5 → 5 |
| pasos | 22 → 22 | 1.5× → 1.0× | 3 → 4 | 1 → 1 |
| fallo y reparación | 24 → 24 | 2.0× → 1.1× | 6 → 6 | 10 → 10 |
| acierto y fin del tema | 21 → 21 | 2.0× → 1.4× | 4 → 5 | 10 → 10 |
| día siguiente: repasos | 6 → 5 | 2.4× → 1.6× | 7 → 8 | 2 → 2 |
| mi camino y más | (no existía) → 6 | — → 3.0× | — → 21 | — → 0 |

Lectura: la altura de cada pantalla baja salvo en «Mi camino y más», que ahora reúne en una página lo que antes estaba en Hoy. «Primera lección» sube de 7 a 11 toques y los botones de «Pasos» y «Acierto» suben en uno; no se investigó la causa en este lote, queda registrado como coste pendiente.
Capturas: `/home/claude/lotes/shots_1b/` (viewport, 390×844) y `oscuro/` (modo oscuro). Revisadas: cortes de texto, solapes, botones fuera de pantalla y contraste.

Comportamientos nuevos y su prueba:
- Hoy: una pantalla, una acción principal, resumen del camino (`browser_flow`, `path_ui`).
- Pantalla de estudio sin barra; «⋯» con las salidas («Salir a Hoy», «Dejar este tema por ahora», «Esto está mal») y «Piensa en voz alta» en `<details>` (`browser_flow`).
- Veredicto por opción con color y símbolo (✓ / ✗), tras responder (`browser_flow`).
- Espera al modelo: el texto escrito y la respuesta se conservan; el botón queda desactivado (`browser_flow`, `answerWhileWaiting`).
- `isStudyAnswer` (racha y meta diaria): cuenta diagnóstico, pasos, comprobaciones y ejemplos worked, una vez por ítem; «No sé», lecturas y evidencia de auditoría no cuentan (`study_effort.test.js`). Sin uso en evidencia: solo `web/87` (racha, meta) y `reminderNoticeInfo` en `web/90`.
- «Desde cero» + «Empezar desde el principio»: el primer tema enseña sin pregunta abierta y sin evidencia (`desde_cero_start.test.js`).
- «Empezar a aprender ya» desde la 4.ª pregunta del diagnóstico; el máximo no baja (`browser_flow`).
- Bitácora: «Esto envía el texto de tu caso a Gemini (Google).» junto a «Profundizar con el tutor» (`case_log.test.js`).
- Palabras internas: «Demora no verificable», «memoria durable», «problema padre», «Práctica mixta» y «Continuar con pendientes» cambian por frases llanas (`durable_memory_frontend`, `microtutoring_repair_episode`, `daily_session`, `lesson_ui`).
- Petición de área que falla: espera de 10 minutos; «Abrir ahora» la repite al momento (`area_retry_throttle.test.js`).
- Cuota: una llamada que falla por red, tiempo o error del proveedor no descuenta cuota; una respuesta recibida sí, aunque se rechace (`quota_refund_backend.test.py`).

Pruebas existentes que cambiaron, y por qué (ninguna aserción de evidencia ni de seguridad se debilitó):
- `tests/nav_menu.test.js`: la barra tiene tres pestañas. Lo que antes estaba en la barra se comprueba ahora como alcanzable desde Hoy, Mi camino o Más. Empieza en Más porque la pantalla de estudio no muestra la barra.
- `tests/browser_smoke.test.js`: «Plan» pasa a «Mi camino»; «Preferencias» se abre desde «Más»; el botón de Hoy tiene otro texto; tras elegir el contenido, la barra puede no existir (pantalla de estudio).
- `tests/browser_flow.test.js`: los textos de Hoy y las medidas nuevas; `COLOR_SCHEME` opcional para la revisión en modo oscuro.
- `tests/worked_examples.test.js`: un hueco worked cuenta para racha (antes no). Es el cambio de `isStudyAnswer` pedido por el lote.
- `tests/motivation.test.js`: el anillo diario sale de Hoy; la constancia se comprueba en Mi camino.
- `tests/path_ui.test.js`: el camino con nodos vive en Mi camino; Hoy tiene una sola acción principal.
- `tests/study_plan.test.js`: el resumen del plan está en Hoy («Camino · X de Y») y la página completa en Mi camino.
- `tests/lesson_ui.test.js`: «Continuar con pendientes» pasa a «Dejar este tema por ahora» (en el menú «⋯»).
- `tests/rich_content.test.js`: la explicación del diagnóstico pasa por `verdictPanel` (un único punto de texto).
- `tests/placement.test.js`: el selector de confianza y el campo de razonamiento van dentro de «Piensa en voz alta»; la comprobación busca en el árbol.
- `tests/stuck_exits.test.js`: «Abandonar reparación» se ofrece en Mi camino, no en Hoy.
- `tests/domain_profiles.test.js`, `tests/audit_fixes_v1.test.py`, `tests/hosting_ready.test.js`, `tests/usage_report.test.js`, `tests/durable_memory_frontend.test.js`, `tests/microtutoring_repair_episode.test.js`, `tests/qa_round4.test.js`: literales y lugares de las pantallas (Más, Mi camino) y textos nuevos. En `tests/audit_fixes_v1.test.py` las herramientas de Más ya no se pliegan según el perfil.

Límites conocidos: los términos internos de la reparación («laguna», «episodio») siguen en textos del flujo de reparación; no se tocaron en este lote. El límite de 30 llamadas de fábrica no cambió (no estaba en la lista del lote).

## lote 1b2 (correcciones R1–R8 y D1–D9 del lote 1b)

Capturas a 390×844 con el proveedor simulado: `SHOTS_DIR=/home/claude/lotes/shots_1b2` (claro) y `SHOTS_DIR=/home/claude/lotes/shots_1b2/oscuro COLOR_SCHEME=dark` (oscuro). Lista: perfil nuevo, Hoy primer día, Hoy día siguiente, Mi camino, Más, pregunta del diagnóstico, paso antes de responder, acertado, fallado, respuesta escrita acertada, reparación, práctica mezclada, cálculo y espera al modelo (`0_perfil_nuevo`, `1_hoy_primer_dia`, `2_hoy_dia_siguiente`, `3_mi_camino`, `4b_mas`, `0b_diagnostico_pregunta`, `4_opcion_antes_de_responder`, `6_opcion_acertada`, `5_opcion_fallada`, `7_escrita_acertada`, `10_reparacion`, `11_practica_mezclada`, `14_calculo`, `8_espera_modelo`; además `13_beto` y `12_cazar_error`).
Revisión visual hecha sobre esas capturas: el «⋯» de estudio pasó a flotar en la esquina (antes dejaba una franja vacía y en otra versión tapaba el texto de la etapa); se quitó el espacio sobrante del encabezado; y la pestaña activa de «Metas» ya no queda marcada como «Más».
Aviso honesto: la franja amarilla «DEMOSTRACIÓN DEL RECORRIDO» pertenece al servidor de demostración y cuenta en la altura medida.

Comportamientos nuevos y su prueba:
- R1: el informe de un problema de una lección se guarda desde el menú «⋯» (`reportarDesdeMenu`, `browser_flow.test.js`).
- R3: los textos de reparación no dicen «episodio» ni «laguna»; la pantalla de reparación empieza arriba (`sinJerga`, `scrollY 0`); el botón de salida se llama «Dejar este refuerzo» (`stuck_exits.test.js`, `microtutoring_repair_episode.test.js`).
- R4: Hoy no se queda atascado por un bloque del plan diario que no puede ejecutarse; se salta y sigue con el siguiente. Una práctica abierta sí se continúa (`daily_blocked_skip.test.js`).
- R4 (otra meta): mientras otra meta tiene una reparación abierta, Hoy de esta meta no ofrece empezar ni «Tengo prisa», y explica dónde está la reparación (`hoy_blocked_other.test.js`).
- R5: Más ofrece «Practicar opción + explicación»; Mi camino ofrece «Retomar habilidad» y «Comprobar evidencia»; el anillo de constancia refleja las respuestas de hoy (`--p` = respuestas de hoy / meta); Hoy ofrece «Tengo prisa». Ver las mutaciones abajo.
- R6: un borrador escrito en una pregunta se conserva al cambiar de pantalla (`borradorConservado`).
- R7: una llamada que falla por red, tiempo, error de conexión o respuesta truncada (`OSError`, `http.client.HTTPException`) devuelve la cuota. Los fallos tienen su propio tope diario, `FAILED_LIMIT = 3 × DAILY_CALL_LIMIT`; al llegar, el mensaje dice «Demasiados intentos fallidos hoy con el proveedor» y no se llama al proveedor (`quota_refund_backend.test.py`).
- R8: la pregunta de seguridad («¿Qué tan seguro estás?») va plegada en «Piensa en voz alta»; solo se ve su resumen y no las opciones del desplegable (`browser_flow.test.js`, etapa «pasos»).
- D9: ningún botón visible de Hoy se sale del ancho ni se corta por dentro, en el día 1 y en el día 2 (`hoyMetrics.cortados`).
- D5: la línea de etapa es «tema · Aprender · paso k de N» (sin «Actividad principal», «Ahora:» ni «Paso k de N» suelto).

Pruebas existentes que cambiaron, y por qué (ninguna aserción de evidencia ni de seguridad se debilitó):
- `tests/stuck_exits.test.js`: «Abandonar episodio» pasa a «Dejar este refuerzo» (R3: el mismo botón, con el nombre llano).
- `tests/microtutoring_repair_episode.test.js`: «misma laguna» pasa a «misma idea» o «ya está abierta» (R3).
- `tests/lesson_ui.test.js`: la etapa va en el título como «Espesor · Comprobar» (D5, no «Etapa 2 de 5: Comprobar»); «Ahora: Espesor» se quita (D5, línea eliminada); «Etapa 1 de 5: Aprender» pasa a «Espesor · Aprender» (D5). Además se elimina un `console.error` silenciado que ocultaba el fallo real.
- `tests/nav_menu.test.js`: reescrito para la barra inferior de tres pestañas (Hoy, Mi camino, Más), sin botón «Menú». Las funciones que antes estaban en la barra se comprueban alcanzables desde las páginas.
- `tests/browser_smoke.test.js`: «Menú» y el plegado de la barra se sustituyen por la barra inferior fija (≥ 44 px por pestaña, sin desbordes, sin tapar más del 12 % del viewport). En la pantalla de estudio no hay pestañas.
- `tests/browser_flow.test.js`: el anillo deja de comprobar solo «0 o > 0»; ahora comprueba que `--p` coincide con respuestas de hoy / meta, y tras responder el día 1 muestra progreso. El envío de texto libre (Beto) espera a que la caja se vacíe antes de seguir, porque la caja se vuelve a pintar al procesar el turno (antes había un fallo intermitente por clic sobre un nodo reemplazado).

Nuevos tests: `tests/hoy_blocked_other.test.js` y `tests/daily_blocked_skip.test.js` (en `.github/workflows/ci.yml`).

Mutaciones (5 cambios deliberados, cada uno debe hacer fallar una prueba; el código se restauró después):

| mutación | prueba que falla |
|---|---|
| M1: quitar «Practicar opción + explicación» de Más | `browser_flow` («Más no ofrece…») |
| M2: quitar «Retomar habilidad» y «Comprobar evidencia» de Mi camino | `browser_flow` («Mi camino no ofrece «Retomar habilidad»») |
| M3: anillo con `--p = 0` | `browser_flow` («el anillo no refleja … (--p=0)») |
| M4: permitir empezar en Hoy con otra meta bloqueada | `hoy_blocked_other.test.js` (no la detecta `browser_flow`, que tiene una sola meta) |
| M5: quitar «Tengo prisa» | `browser_flow` («Hoy debe ofrecer «Tengo prisa»») |

Medidas (`browser_flow`, 390×844, proveedor simulado; los milisegundos varían entre ejecuciones):

| etapa | toques | alto/844 | botones | llamadas |
|---|---|---|---|---|
| perfil nuevo | 1 | 1.0× | 3 | 0 |
| crear meta | 1 | 1.0× | 5 | 4 |
| diagnóstico | 27 | 1.0× | 4 | 10 |
| primera lección | 9 | 1.0× | 6 | 5 |
| pasos | 27 | 1.0× | 4 | 1 |
| fallo y reparación | 24 | 1.0× | 6 | 10 |
| acierto y fin del tema | 21 | 1.3× | 5 | 10 |
| día siguiente: repasos | 5 | 1.2× | 6 | 2 |
| mi camino y más | 4 | 2.9× | 25 | 0 |
| práctica mezclada | 15 | 1.0× | 7 | 1 |
| cazar el error | 6 | 1.0× | 7 | 2 |
| Beto | 5 | 1.0× | 7 | 3 |
| cálculo | 5 | 1.0× | 7 | 2 |

Pendiente, sin cerrar en este lote: el coste de toques de «primera lección» (queda registrado en la sección anterior) y la comprobación de que R4 falla con el código anterior (no se hizo).

## Lote 2: pulido (feat/lote2)

- Tarjeta de estudio: `.study-panel` ya no pone `padding-top:0`; el título tiene el margen de las demás tarjetas (`margenTarjeta` en `tests/browser_flow.test.js`).
- Reparación: la tarjeta muestra «Reforcemos esto antes de seguir» y la pregunta; el contexto (`Ahora te conviene`, `Por qué:`, `Reparación en curso`, `La pregunta que falló`) va en «⋯ → Por qué esta actividad».
- Mi camino: el motivo de repaso sale una vez y en llano («Toca repasarlo: la última vez fue hace N días»); `planTopicBody` ya no repite el motivo.
- Prácticas y Beto/cálculo: el texto gris explicativo es de una línea (`studyIntro`); la cabecera de estudio se recorta en una línea con puntos suspensivos.
- «IA»: la marca no depende de que exista `grounding`, y sobrevive a la reescritura de la etapa (`lessonProgressView` la separa del texto).
- Literal cambiado: «Compartir mi intento» → «Responder» en `web/87-motivacion.js`. Se actualizó el literal en `tests/browser_flow.test.js`, `tests/lesson_ui.test.js` y `docs/lesson_ui_v1.md`. No se debilitó ninguna aserción.
- Primera lección: el recorrido cuenta 3 toques del usuario (abrir, reintentar tras el fallo simulado, empezar). Las pulsaciones que comprueban que la app responde durante la espera pasan por `sonda()` y no se cuentan. Antes se contaban 9 toques; el cambio es de medición, no de interfaz.

## Lote 2: reparación corta (feat/lote2)

- `node tests/short_repair.test.js` (`short_repair_v1`, cliente en Node): el primer fallo de una idea en la visita abre la enseñanza directa (`trigger: first_error`) y no `/api/context/create`; el segundo ofrece «Trabajarlo a fondo (unos 5 minutos)» o «Seguir y volver otro día»; un fallo de prerrequisito no entra en el atajo; lo que sigue a un fallo tiene `help_used>=1` e `is_independent=false`; una oferta sin respuesta no crea evidencia; un acierto limpia el contador; reparación, enseñanza directa y confirmación no gastan el límite (`countsTowardBudget`).
- Mutaciones probadas sobre `web/40` y `web/87`: quitar la ayuda al iniciar (falla), quitar la guardia de `isLearningFailure` (falla), contar también la reparación en el límite (falla). Tras cada una se restauró y el test volvió a pasar.
- `tests/browser_flow.test.js`: la etapa «fallo y reparación» se parte en «primer fallo (enseñanza directa)» y «segundo fallo y reparación completa». En el primer fallo: 0 llamadas a `/api/context/create`, 2 a `/api/teach/direct` (generación y auditoría del paquete), 1 evaluación.
- Simulador (`tools/serve_flow_demo.py`): nuevo `_direct_package()` para `ejemplos.DIRECT_SCHEMA`.
- Pendiente: tras la explicación y su comprobación, el flujo vuelve a la misma pregunta de la fase. La regla de «no repetir igual» no está implementada.

## Lote 2: cierre de visita, cierre de sesión y día cumplido (feat/lote2)

- `node tests/visit_closure.test.js`: al llegar al límite de la visita con aciertos desde `visit_at`, se fija `visit_close` («Por hoy llegamos al límite de esta visita», «Seguir con otro tema») sin `CURRICULUM_CONTINUED` y sin evidencia nueva; sin aciertos no hay cierre; `milestonePanel` muestra «Repaso hecho», «Tema completado» o «Completado con apoyo».
- `node tests/session_close.test.js`: `closeCanDo` solo toma aciertos de hoy (máximo 3); `closeProof` dice «Lo resolviste sin ayuda una vez; falta confirmarlo otro día.» o la versión con apoyo; `closeTomorrow` prefiere la pregunta de repaso y, si no hay, la comprobación del siguiente nodo; el cierre es de solo lectura (los eventos no cambian); aplazar 6 días es válido, 8 no.
- `node tests/day_closed.test.js`: la racha cuenta días con cierre registrado (`store.motivation.closed_days`); tres días de tres respuestas no cambian al cerrar; cerrar dos veces no duplica; una sola respuesta no cuenta.
- Racha: los días ya ganados no cambian; cerrar la sesión suma el día, y un cierre sin respuestas no crea evidencia.
- CI: los tres tests están en `.github/workflows/ci.yml`.
- Pendiente de este grupo: sin prueba de navegador para la tarjeta de cierre ni para la vista de límite de visita; sin capturas de esas pantallas; sin mutaciones sobre `web/86-cierre-sesion.js`.
- Pendiente del grupo 4: `buildDailyPlan` (dos repasos y mixto/producción en días alternos) y mover la meta de 5/10/20 a Preferencias; el aviso «lo recordaste 9 días después».
- Pendiente del grupo 5 («Tengo prisa» con reserva): no empezado.

## Lote 2b (feat/lote2): completar lo parcial

### Punto 1 — continuar tras la explicación corta (hecho)

- Navegador (`tests/browser_flow.test.js`, Chrome real, 390×844): tras la explicación del primer fallo y su comprobación, la sesión muestra la etapa guiada y no la pregunta fallada. Un fallo en esa etapa abre su explicación corta (primer fallo de la fase) y sigue con la independiente, sin «Trabajarlo a fondo».
- Captura: `shots_2/17_tras_explicacion_siguiente_etapa.png`.
- Nodo (`tests/short_repair.test.js`, sección 7): sin evidencia nueva, cobertura igual, `is_independent=false` tras la explicación, `help_used>=1`; en `INTEGRATE` sin etapa siguiente la sesión vuelve al tablero con repaso programado.
- Tests cambiados y por qué: en `browser_flow` el paso «segundo fallo y reparación completa» pasó a «fallo en la etapa guiada y siguiente etapa». Con la regla nueva, dos fallos de la misma fase no ocurren de forma natural en el recorrido, así que la oferta «Trabajarlo a fondo» y la reparación completa dejaron de verse en el navegador. Siguen cubiertas en nodo por `tests/short_repair.test.js` (oferta con `offer:true`), pero **esa cobertura en navegador se perdió y debe recuperarse** con un recorrido propio.

### Puntos 2–7 — no hechos en este lote

Buscar en la sesión: `buildDailyPlan` de unos 5 minutos, cierre de sesión obligatorio al completar el plan, «Lo recordaste N días después», meta 5/10/20 fuera de Hoy, recorrido de navegador completo del punto 6 y capturas del punto 7.

## Lote 2b2 A: un solo destino del día

- `dailyTurn` (web/85) decide al terminar una actividad: si el bloque en curso quedó hecho, `dailyNext` pasa al siguiente bloque o a `session_close`; si sigue pendiente, la actividad continúa como antes.
- Llamadas: repaso correcto, práctica mezclada y de cálculo al terminar, cierre de tema («Seguir»), «Continuar» tras las tres comprobaciones, «Seguir y volver otro día», «Seguir con otro tema» y el límite de intentos por tema.
- `tests/daily_next.test.js` fija la regla pura (bloque hecho → cierre; bloque pendiente → sigue; bloque no ejecutable → se salta). Mutación comprobada: forzar la vuelta a la actividad hace fallar la prueba.
- Nota: el primer día del recorrido de navegador no crea sesión de hoy (entra por el diagnóstico), así que su cierre de tema vuelve a Hoy. La comprobación de navegador del cierre se hace en el segundo día, desde «Empezar · unos 5 minutos».

## Lote 2b2 B: plan de unos 5 minutos

- `buildDailyPlan` (web/85): hasta 2 repasos; el hueco de práctica solo con ≤1 repaso y en días pares (o el repaso de caso); siempre el avance. `goal.daily.extra_due` cuenta los repasos que sobran.
- Cambio de literales en `tests/daily_session.test.js`: con dos repasos vencidos el plan pasa de `[review, review, mixed, produce, learn]` a `[review, review, learn]` (regla nueva de B, no un debilitamiento). Los casos de práctica usan ahora un repaso y un día par, y las secuencias de `endMixed`/`endProduction` usan un plan manual.
- El bloque de aprendizaje ya no termina con una respuesta: `learn_end` (`steps`, `closed`, `left`) o tres respuestas de aprendizaje del tema.
- `tests/daily_session.test.js` y `tests/daily_next.test.js` cubren la regla. En `browser_flow` (día siguiente) la sesión se conduce hasta «Sesión de hoy: cerrada». Mutación comprobada: quitar la señal de «Dejar este tema» hace fallar el recorrido.
- «Seguir otros 5 minutos» (`dailyMore`) crea la ronda 2 del día; cubierto en `tests/daily_session.test.js`.

## Lote 2b2 C: cierre de sesión (`session_close_v1`)

- `docs/session_close_v1.md` describe el contenido del cierre. `sessionCloseCard` (web/86) muestra lo que ya puedes hacer con su prueba (sin ayuda / con apoyo), el recuerdo de N días, «Mañana» sin la pregunta del repaso, la hora y «Seguir otros 5 minutos».
- `tests/session_close.test.js` fija las reglas puras. `tests/discrimination_daily.test.js`: el literal «Aciertos: 0.» de Hoy se cambió por «Listo por hoy» porque la especificación quita el recuento de Hoy; la aserción negativa (no mostrar un acierto de discriminación como dominio) se mantiene.
- `tests/browser_flow.test.js` (día siguiente): cierre, hora elegida y «Listo por hoy ✓» en Hoy.

## Lote 2b2 D: segundo fallo de la misma idea

- `startShortRepair` (web/40) cuenta los fallos por tema durante la visita (clave `short_fails[tema]`), en cualquier etapa COMPREHENSION/GUIDED/INDEPENDENT/INTEGRATE. Un acierto de la misma idea reinicia el contador. El primer fallo sigue abriendo la enseñanza directa; el segundo ofrece «Trabajarlo a fondo (unos 5 minutos)» o «Seguir y volver otro día».
- `tests/short_repair.test.js`: las claves pasan de «tema|fase» a «tema»; caso nuevo con un segundo fallo en otra etapa.
- `tests/browser_flow.test.js`: la etapa guiada ahora es el segundo fallo y comprueba la oferta (y que no abre otra explicación). Se elige «Trabajarlo a fondo» y se atiende la reparación completa con «Evaluar esta etapa». La aserción anterior («un primer fallo de la fase no ofrece dos opciones») se sustituye por esta; el primer fallo sigue comprobándose en su propia etapa. Con la clave antigua por fase, la oferta no aparece y la prueba falla.

## Lote 2b2 E: meta de respuestas opcional

- La meta 5/10/20 sale de Mi camino (ya no hay anillo «Tu constancia») y de Hoy. Vive en Preferencias, bloque «Meta de respuestas (opcional)» (`dailyTargetBlock`, web/87).
- `dailyTargetOn`: apagada para perfiles nuevos; `target_on` explícito manda; una meta guardada distinta del valor por defecto (10) sigue encendida (quien ya la cambió). Sin meta encendida no hay panel «Meta de hoy cumplida».
- `tests/daily_target.test.js` fija la regla; mutación comprobada.
- `tests/browser_flow.test.js`: las aserciones de anillo de R5 en Mi camino («Día 1» y «mi camino y más») cambian a «no debe aparecer» por la especificación E; se añade la comprobación de Preferencias.

## Lote 2b3 (1-3): primer día, bloque de aprendizaje y salidas de Hoy

- Puntos 2 y 3 de 2b3: el bloque de aprendizaje termina por sus señales guardadas (`learn_end`, tres respuestas de aprendizaje) y el «Siguiente» de la misma respuesta lleva a `dailyNext` porque `session()` evalúa el bloque al pintar. Las salidas de Hoy pasan por `dailyTurn`: «Seguir con otro tema» (`directOther`), «Seguir y volver otro día» de la enseñanza directa y el DIAGNOSTIC correcto dentro de la sesión. Mi camino (elegir a mano) sigue igual.
- `tests/daily_turn_callers.test.js` fija esas llamadas leyendo `web/`. Es una prueba de texto: el DOM simulado no recorre estos caminos. No se ha comprobado por mutación.
- Lo que no está cubierto aquí: los recorridos de navegador de 2b3 punto 5 (plan con 0, 1 y 4 repasos, «Seguir otros 5 minutos» en cada caso, «Ahora no» sin insistir 7 días, «Repaso hecho» en tema saltado). Quedan para el lote 2b5.

## Lote 2b4: cierre que dice la verdad y restos

- 1 (web/86). Los aciertos del diagnóstico (`evidence_role: diagnostic`, p. ej. `placement_multiple_choice`, que no son independientes por contrato) no son logros ni «con apoyo». «Ubicó N temas» excluye los temas ya mostrados y usa el texto acordado en su propio párrafo. Cada grupo lleva su prueba. «Mañana: repasamos X» solo si el repaso vence antes de que acabe mañana. El título es «Listo por hoy ✓» con alguna respuesta de estudio hoy (misma regla que la racha) y «Sesión terminada» si no. Horas en una fila secundaria; «Ahora no» como enlace; «Terminar» es el único principal.
  - Literales cambiados en `tests/browser_flow.test.js`: «Sesión de hoy: cerrada» → «Listo por hoy ✓»; «Hasta mañana» → «Terminar». Motivo: el título y el botón del cierre cambian por la especificación 1e y 1f.
  - Nuevas aserciones en `tests/session_close.test.js` (diagnóstico sin logro, «ubicó» singular, grupos con su prueba, «Sesión terminada», mañana sin repaso de pasado mañana). Antes de la corrección la primera falló con «Controlar el espesor de la capa» como logro.
- 2 (web/87). `temporalText(review, {placed})`: sin origen ni exposición y con `PLACEMENT_REVIEW_SCHEDULED` del tema, el texto dice «Lo ubicó el diagnóstico; ahora comprobamos si lo recuerdas.». `tests/placement_review_text.test.js` comprueba que no cambian `origin_at`, `last_exposure_at` ni la revisión.
- 3. `tests/motivation.test.js` enciende la meta con `target_on:true` donde comprueba el avance (en Preferencias, no en Mi camino) y añade el caso apagado. El hito «Meta de hoy cumplida» solo se registra con la meta encendida (`motivationTick`).
  - Literales cambiados: «4 de 5 respuestas hoy» en Mi camino → «Hoy llevas 4 de 5 respuestas» en Preferencias. Motivo: 2b2 E sacó la meta de Mi camino; la prueba seguía buscándola allí.
- 5 (capturas). `20_cierre_primer_dia` (día 1, sin logros, con «ubicó» y «Mañana»), `21_cierre_con_aciertos` (día siguiente, con un logro sin ayuda; el recorrido exige «sin ayuda»). `22_cierre_sin_aciertos`: pendiente, no se produjo en el recorrido.
- Medidas: el cierre de 390×844 mide 1.0× con un logro. Con tres logros no se midió.

## Lote 2b5 1: intentar antes de cerrar

- Terminar los pasos ya no cierra el bloque de aprendizaje (`dailyStepsDone` guarda `steps_done_at`). El bloque termina con la primera respuesta calificada posterior a los pasos; UNKNOWN no cuenta (`dailyLearnAnswers`). Sin pasos en el bloque siguen valiendo las tres respuestas.
- Prueba en rojo antes del cambio: en `tests/browser_flow.test.js`, la etapa «cierre del primer día» falló con «no apareció «pregunta visible tras «Ahora lo intento»»» porque el cierre salía sin pregunta.
- Literales y pruebas cambiados, con motivo:
  - `tests/browser_flow.test.js`: la respuesta correcta se confirma con «Continuar», que es la etiqueta real de la app (`renderQuestion`); la especificación decía «Siguiente».
  - `tests/browser_flow.test.js`: la ronda 2 empieza en la pregunta guiada porque la comprensión ya se acertó en el primer día; «primer fallo» y «segundo fallo» se reordenan en consecuencia (guiada y después «Explica por qué la humedad»).
  - `tests/daily_session.test.js`: el caso «lección por pasos terminada cierra el bloque» se sustituye por el contrato nuevo (pasos sin cierre; UNKNOWN no cuenta; la primera respuesta calificada cierra).
- `tools/serve_flow_demo.py`: el peldaño 2 de la enseñanza directa devuelve otro ángulo cuando el prompt pide «PELDAÑO 2». Antes devolvía los mismos pasos y el validador (con razón) rechazaba la repetición con un 400.

## Lote 2b6 (cierre, toque perdido, simulador por tema y recorridos de días)

Base: `feat/lote2` tras 2b5 1. Decisión del director (2b6): cierre con dos logros y «y N más»; «Terminar» visible sin desplazarse en 390×844 sin contar la franja del simulador.

- **Cierre (2b5 2).** Como máximo dos logros (sin ayuda primero) y una línea «y N más». Letra normal del cuerpo, grupos separados 14 px, elementos de lista 4 px, «Otra hora» en una línea, «Terminar» y «Seguir otros 5 minutos» en dos filas a todo lo ancho. La medida de `tests/browser_flow.test.js` cuenta el borde inferior de «Terminar» con dos logros largos (con y sin ayuda) restando la franja del simulador, que solo existe en el simulador.
- **Toque perdido (2b5 5).** Causa: `task()` descarta en silencio cualquier llamada mientras otra acción sigue en curso (guarda `busy`), y el toque de hora llamaba a `task()`. No se reprodujo de forma natural en cinco ejecuciones con el reloj instrumentado; sí de forma determinista con una acción en curso (antes de la corrección, «20:00» no guardaba la hora). Corrección: `taskWhenFree()` espera a la acción en curso (promesa de fin, sin temporizador) y luego la ejecuta. La prueba ya no repite el toque: simula la acción en curso y exige la hora guardada tras un único toque.
- **Simulador por tema (2b5 3).** `tools/serve_flow_demo.py` lleva una tabla con lección, comprobación, actividades y tres pasos (pregunta, opciones y respuesta correcta propias) por cada uno de los 16 temas de la meta demo; el tema se toma del prompt («aprender ahora» o «tema»), no del id del nodo. El tema de carga electrostática conserva su texto original. Quedan con texto del polvo la práctica de composición, el caso de error, Beto y la práctica de cálculo (fuera de este lote).
- **Recorridos de días (2b5 4, parcial).** `tests/browser_days.test.js`: día 0 con «Ahora no» y «Seguir otros 5 minutos»; día +1 con un repaso vencido, sin insistir con la hora; día +3 con el aviso todavía apagado; día +8 vuelve la pregunta de la hora y se guarda 20:00. Pendientes: 0 y 4 repasos vencidos a la vez, cierre tras reparación, cierre sin aciertos, recuerdo a los 9 días y tema saltado.

Pruebas que cambian y por qué:
- `tests/browser_flow.test.js`: la medida de tres logros pasa a medir dos logros con su línea «y N más» (el tope es de producto, decisión 2b6); los textos del primer tema pasan a ser los de Desengrase alcalino (el simulador ya no habla de la carga del polvo); las predicciones y opciones de los pasos y la respuesta de la comprobación cambian con el tema; el bucle que repetía el toque de «20:00» se sustituye por un toque con acción en curso.
- `tests/session_close.test.js`: sin aciertos, la frase es solo «Hoy trabajaste en X.» y «Mañana: …» va en su propio párrafo (2b5 2).

Resultados de esta sección: `tests/browser_days.test.js` pasa en la ejecución de control; ver el resumen final del lote para `browser_flow` y `browser_days` cinco veces y `run_ci`.

## Lote 2b7 (cola de 2b6)

- **1. Mañana coherente (`web/88-hoy-camino.js`, `tests/hoy_manana.test.js`).** Una sola función (`closeTomorrowText(closeTomorrow(goal))`) decide la línea «Mañana» del cierre y de Hoy cumplido. La divergencia de las capturas 23 y 25 vino de estado distinto: la «ronda 2» de «Seguir otros 5 minutos» programó el repaso, así que las dos capturas se tomaron en estados diferentes. Hoy cumplido ya no pinta «Seguimos con X» encima de «Listo por hoy ✓». Prueba vista fallar antes (`Hoy cumplido no dice «Seguimos con»`) y pasar después. Sin llamadas al modelo (`modelCalls` = 0).
- **3. Toques que no se pierden (`web/07`, `tests/answer_wait.test.js`).** `task()` devuelve `false` en silencio si otra acción está en curso; un «Responder» o «Seguir otros 5 minutos» tocado en ese momento se perdía. Ahora: `answerGate(botones, etiqueta, fn)` y `answerTap(etiqueta, fn)` desactivan el botón al tocar, esperan a la acción en curso (`taskWhenFree`) y envían una sola vez (`sending`); si el envío falla, el botón vuelve a activarse con la misma respuesta y `attempt_id`. Aplicado a: Responder y «No sé» de `renderQuestion` (repasos y preguntas), Responder de colocación y prerrequisitos, Responder de la lección por pasos (numérica y de orden), «Seguir otros 5 minutos» del cierre y de Hoy (`seguirOtroMas`), y los envíos de respuesta de contraste, producción, Beto, casos, criterios, idiomas y el porqué de la lección. «Siguiente», «Terminar» y «Ahora no» no lanzan trabajo de fondo: llaman a `render()`, que ya se aplaza mientras una acción corre. Pruebas: `tests/answer_wait.test.js` (espera, un solo envío y reactivación tras fallo). Mutación: sin esperar (`task` en lugar de `taskWhenFree`) y sin guarda de envío, ambas fallan.
- **2. Recorridos de días (`tests/browser_days.test.js`).** Nuevos en 2b7: cierre sin aciertos sin culpa y Hoy sin repasos en el día 0 (capturas 22); cierre tras una reparación sin palabras de culpa; cuatro repasos vencidos en +9, que Hoy dice «4 repasos y seguimos con …» (captura 24; los tres repasos extra se fijan en un perfil sintético de prueba con `editarPerfil`, por la API de perfil, antes de abrirlo); y «Lo recordaste 9 días después», sin ayuda, con un repaso real respondido en +9 (captura 27). Capturas claras y oscuras (`COLOR_SCHEME=dark`, carpeta `oscuro/`). **Pendiente:** el tema saltado («Repaso hecho»); no se ha escrito su recorrido.
  - Medida de Hoy con cuatro repasos: el día no debe estar cerrado (con el día cerrado, el repaso no se muestra en Hoy; eso es el comportamiento de 2b7 1). Por eso el perfil se abre en +9 sin entrar a la sesión.
- **4. Medidas (salida de `browser_days.test.js`, Chromium 390×844, proveedor simulado).**
  - Día normal (perfil nuevo, diagnóstico, lección por pasos y cierre): 38 clics del usuario (29 con `tap()`); llamadas POST: 4 a `/api/evaluate`, 1 a `/api/lesson`, 1 a `/api/lesson/steps`, 3 a `/api/lesson/step/answer`, 33 a `/api/profile/save` (guardados en segundo plano), 3 a `/api/reminders/get`.
  - Día con fallo (una respuesta falla, reparación y cierre): 29 clics (26 con `tap()`); llamadas: 1 a `/api/evaluate` (la respuesta fallada), 25 a `/api/profile/save`. Es un día más corto que el normal: no incluye la ronda 2 ni las pausas, así que no son comparables como «día completo».
  - Lección por pasos en este recorrido: 6 toques en cada uno de los tres pasos y 3 de cierre (21 con `tap()`). El desglose de los 27 toques del recorrido de `browser_flow` no se ha medido en este lote.

## Lote 2c («Tengo prisa»: tres preguntas sin esperar)

- **Servidor (`learnscience/rapida.py`, `memory_store.py` tabla `brief_items`).** La clave de cada pregunta queda en el servidor; `/api/brief/next` no la envía y `/api/brief/answer` la revela solo tras responder. La sesión rápida no llama al modelo, no escribe `placement_answers` ni evidencia, no mueve repasos y sí marca el día como cerrado. Un ítem visto no vuelve en 7 días. La reserva se rellena con una sola llamada al cerrar una sesión normal, solo si quedan más de 10 llamadas. Pruebas: `tests/brief_quick_backend.test.py` (11 pruebas) en CI.
- **Cliente (`web/89-prisa.js`, `tests/brief_quick.test.js`).** Hoy con cuota agotada: «3 preguntas rápidas (sin gastar llamadas)» con reserva, o «Por hoy ya no hay llamadas; vuelve mañana.» sin reserva. Una sola petición de reserva al día por meta (clave en `localStorage`).
- **Recorrido en Chromium 390×844 (`tests/browser_prisa.test.js`).** Tres días de sesiones normales (día 0, +1, +2) llevan la reserva a 3 preguntas. Día +3 con `--calls-used 500`: Hoy ofrece las preguntas; la sesión rápida hace 0 llamadas al modelo (contador `/__calls`) y abre la primera pregunta en 55 ms; tras usar las 3 la reserva queda en 0. Día +4 con cuota agotada y sin reserva: solo «Por hoy ya no hay llamadas; vuelve mañana.». Capturas: `2c_pregunta_rapida`, `2c_respuesta_rapida`, `2c_cierre_rapido`, `2c_hoy_sin_cuota_con_reserva`, `2c_hoy_sin_cuota_sin_reserva` en `SHOTS_DIR`.
- **Mutaciones.** Servidor: revelar la clave en `brief_next`, escribir `placement_answers` al responder, llamar al modelo en `brief_next`, dejar `_ready` siempre verdadero: todas detectadas. Cliente: llamada al modelo en `briefStart`, evidencia al responder, sin guarda diaria de la reserva, `hidePrimary` quitado: detectadas. Navegador: se mostró el botón de preguntas sin reserva en Hoy (`hidePrimary:false`): `browser_prisa` falla con «1 !== 0»; restaurado y pasa.
- **Límites conocidos (no resueltos en este lote).**
  - La reserva no reutiliza todavía ítems locales ya generados (pasos, discriminación, ejemplos) como pedía la especificación: solo llama al modelo al cerrar una sesión normal.
  - La reserva guarda como mucho una pregunta por tema aprendido y por lote de llamada, así que con un solo tema aprendido hay una pregunta; tres preguntas exigen tres temas (o tres días) antes de ofrecer «3 preguntas rápidas».
  - La reserva no pasa por la auditoría de contenido: se valida con la misma función de diagnóstico, pero no hay segunda llamada de revisión.
  - La copia de seguridad y la restauración no incluyen `brief_items`.
  - `browser_prisa` sustituye a `browser_flow` para esta cobertura (menos tiempo de ejecución y servidores con banderas propias); `browser_flow` no se amplió.
  - No se ha escrito `docs/session_close_v1.md` ni se han actualizado los contratos listados en 2c.

## Lote 2d (correcciones de la supervisión independiente)

- **1. Fallar no salta la enseñanza (`web/85-sesion-diaria.js`, `tests/teaching_before_plan.test.js`, `tests/browser_days.test.js`).** Una sola función `teachingOpen(goal)` dice si hay trabajo de enseñanza abierto: explicación directa vigente, oferta de trabajarlo a fondo, reparación pendiente o en curso, cierre de visita por límite, bloqueo («stuck») visible o confirmación en curso. `dailySync`, `dailyBlockEnded`, `dailyRun`, `dailyNext`, `dailyTurn` y `dailyMore` la consultan: mientras es cierta el plan no avanza, la sesión pinta la explicación y solo después vienen la pregunta nueva, el siguiente bloque o el cierre. Un objeto obsoleto (nodo borrado, explicación de otro bloque, oferta sin efecto) se limpia y no bloquea.
  - Casos cubiertos en Node: respuesta mal tras los pasos, tercera respuesta mal sin pasos, fallo de prerrequisito, primer repaso fallado con otro vencido detrás, y objeto obsoleto que no bloquea. Los cuatro primeros fallan con el código de HEAD (antes avanzaban el bloque) y pasan con el arreglo.
  - Recorrido en Chromium 390×844 (`browser_days`, «lote 2d 1»): respuesta mal tras los pasos del día 0; la explicación «Vamos a construirlo» aparece antes de cualquier cierre. Con el código de HEAD la sesión llega a «Listo por hoy» y la explicación no se ve. Los casos de repaso y de prerrequisito solo tienen prueba de Node.
  - El escenario «sin aciertos» y el día 0 de `browser_days` ahora atienden la explicación directa («Empezar», «Seguir con el tema») y la confirmación («Continuar la ruta con pendientes visibles»). Antes el selector solo reconocía el botón sin «visibles» y solo dentro de ese escenario: es un literal que el spec cambia, no una aserción de evidencia.
- **2. El aviso debe ser cierto (`web/86-cierre-sesion.js`, `tests/closing_reminder_truth.test.js`, `tests/browser_days.test.js` día +8, `tests/browser_flow.test.js`).** Elegir hora ya no dice «Te aviso»: si el servidor devuelve `link_path` (enlace nuevo), el cierre dice «Falta un paso: añade el calendario para que tu iPhone te avise.», ofrece «Añadir a mi calendario» (mismo enlace que Preferencias, `reminderUrls`) y la nota «Solo funciona si tu teléfono puede ver el servidor.». El enlace queda en `reminderLink` para Preferencias. Si ya estaba configurado: «Recordatorio puesto a las 20:00 en tu calendario, si ya lo añadiste.» con «No me llega» hacia Preferencias. Siempre: «O pon una alarma en tu teléfono a las 20:00.». No se imprime el token.
  - Pruebas que cambian: `tests/browser_flow.test.js` y `tests/browser_days.test.js` (día +8) esperaban «Te aviso a las…»; ahora esperan el texto cierto del caso. Es corrección de la frase que daba por buena una promesa que la app no cumplía.
  - Mutación comprobada: el texto de Node falla con HEAD en la primera aserción nueva (la alarma antes de elegir hora); el recorrido de día +8 (`browser_days`) pide «Falta un paso» y no se ejecutó contra HEAD: su falla con HEAD no está comprobada.
- **3. Actividad correcta en el «⋯» (`web/88-hoy-camino.js`, `web/20-entrada-prerrequisitos.js`, `web/55-produccion-retos.js`, `tests/study_menu_activity.test.js`, `tests/browser_flow.test.js`).** `studyBlock(goal, label, act)` y `studyMenu(goal, act)` reciben la actividad que se ve (`{node_id, kind, excerpt}`). En práctica variada, cálculo, reto, Beto y diagnóstico no hay «Dejar este tema por ahora»: hay «Salir de la práctica» (guarda y va a Hoy). «Esto está mal» reporta esa actividad: tipo `question` (o `placement` en el diagnóstico) y su texto. Las lecciones siguen igual, con `lesson`.
  - Node: el mismo menú con cinco tipos de práctica y con una lección; «Esto está mal» envía el tipo y el texto de la práctica visible. Con el código de la base del punto 2, falla en «mixed: no debe ofrecer «Dejar este tema»».
  - Chromium (`browser_flow`, dentro de `practicaDe`): las cuatro prácticas de «Más» abren el «⋯» y ofrecen «Salir de la práctica» sin «Dejar este tema». Con la base del punto 2 falla en «Práctica intercalada».
  - `studyMenu` y `studyReportButton` se exportan para la prueba; no cambian comportamiento.
- **4. Esperar confirmación (`web/80-tutor-ruta.js`, `tests/wait_confirmation_close.test.js`).** `waitForDelayed` cierra el bloque de aprendizaje de hoy (`learn_end = 'waiting'`) y pasa a `dailyNext`: el siguiente bloque o el cierre. El aviso «Este tema queda por confirmar otro día.» se muestra después de llegar a ese destino, porque `render()` borra la línea de estado. Sin sesión de hoy vuelve a Hoy con el mismo aviso. Así no queda un «Empezar» que vuelve a decidir la espera.
  - Node: el bloque queda cerrado, el plan llega al cierre y no queda bloque pendiente que repita la decisión; sin sesión de hoy vuelve a Hoy con el aviso. Con la base anterior falla en «el bloque de aprendizaje queda cerrado al esperar la confirmación».
  - Chromium: pendiente. Ningún escenario de `browser_days` ni `browser_flow` llega hoy a «en espera de confirmación» de forma determinista; no se ha añadido recorrido de navegador para este punto.
- **5. Cierre cierto (`web/86-cierre-sesion.js`, `tests/session_close_truth.test.js`, `tests/session_close.test.js`).**
  - a) «Hoy trabajaste en X.» sale de los eventos de hoy; sin respuestas: «Hoy no respondiste preguntas. Cuando quieras, seguimos con X.».
  - b) Logro solo si el último resultado de hoy en ese tema es un acierto; si no, va a «Vas avanzando en» (`closeRichItems`). `closeAchievements` conserva su forma `{text, unaided}`.
  - c) Lo de hoy cuenta desde el `started_at` de la sesión si cruza medianoche (ventana de 6 h); la racha (`closeAnsweredToday`) sigue por día local.
  - d) «Queda 1 repaso para otro día.» en singular.
  - e) «Mañana» incluye repasos atrasados.
  - f) El texto «Lo confirmaste otro día.» sale solo si la política ya da el tema por verificado (`verified`); no hay prueba de Node para esa rama.
  - Prueba que cambia: `tests/session_close.test.js` decía «Hoy trabajaste en X.» sin respuestas; ahora dice el texto del punto a). El caso con un fallo hoy conserva «Hoy trabajaste en X.».
- **6. Racha: un día con solo «No sé» no cuenta (`web/86-cierre-sesion.js`, `tests/streak_unknown_day.test.js`).** El cierre marcaba el día como cerrado con cualquier evidencia de hoy (`closeToday`), y `streak` cuenta los días cerrados. Ahora solo marca con una respuesta propia de hoy (`closeAnsweredToday`, que excluye `UNKNOWN`). Mutación comprobada: la prueba falla con el código anterior (el día queda cerrado con solo «No sé»); con un acierto sigue contando.
- **7. Una corrección aceptada cuenta como respuesta del día (`web/86-cierre-sesion.js`, `tests/correction_day.test.js`).** `closeAnsweredToday` acepta una corrección de hoy (`correction_of`, no auditoría, resultado distinto de `UNKNOWN`). No entra en `closeToday`, así que no es logro ni «sin ayuda». Con solo esa corrección, el día queda cerrado y el cierre dice «Hoy trabajaste en X.». `studyAnswers` (la meta de respuestas) no cambia: su fixture de `tests/motivation.test.js` sigue igual. Mutación comprobada: la prueba falla con el código anterior.
- **8. Elegir un tema a mano lo vuelve el bloque de hoy (`web/70-mapa-plan-senales.js`, `tests/focus_topic_today.test.js`).** `focusTopic` (el «Elegir» de Mi camino) fija `node_id` y `started_at` del bloque de aprendizaje pendiente de hoy y quita `steps_done_at` y `learn_end` de un tema anterior. Sin sesión de hoy no crea nada. Mutación comprobada: la prueba falla con el código anterior en «el bloque de hoy pasa al tema elegido».
- **9. Pendientes del lote 1 (`web/78-registro-reparacion.js`, `web/07-explorar-expresiones.js`, `web/87-motivacion.js`, `web/65-casos-mentor.js`, `web/95-bitacora.js`, `tests/draft_reasoning_confidence.test.js`, `tests/case_study_screen.test.js`).** Gramática: «La reparación importada», «La pregunta que falló», «de la reparación» (antes «dla», «dentro dla», «activa dla»). El borrador de respuesta guarda también razonamiento y confianza en un JSON `{v:2,text,reasoning,confidence}` por perfil y actividad, con tope de 4000 caracteres; un borrador en texto plano anterior se lee como `text`. El repaso de caso y el caso práctico usan `studyBlock`: sin pestañas y con «⋯». Prueba que cambia: `tests/mobile_polish.test.js` comparaba el borrador con el texto plano; ahora lee el campo `text` del JSON (el formato v2 es el cambio de especificación). Pendiente: no hay captura ni recorrido de navegador para el caso práctico en el «⋯».
- **Ajuste tras revisar la captura 24 (`web/86-cierre-sesion.js`).** «Solo funciona si tu teléfono puede ver el servidor.» pasa a párrafo propio: antes salía pegado a «O pon una alarma en tu teléfono a las 20:00.».
- **10. «Empezar» no repite ni ejecuta el plan de ayer (`web/85-sesion-diaria.js`, `tests/daily_start_guard.test.js`).** `dailyRun` devuelve false si el plan no es de hoy (`dailyToday`). El botón «Empezar» pasa por `task`, así que un segundo toque mientras la primera acción sigue en curso no hace nada. Mutación comprobada con HEAD: la aserción del plan de ayer y la del segundo toque fallan (la segunda, aislada).

## field_mission_v1 (misiones para aplicar lo aprendido, lote 3)

Contrato: `docs/field_mission_v1.md`. Módulo: `learnscience/misiones.py`.

- Lote 3b, punto 4 (cambio de literal, justificado): en `tests/mission_validator.test.py` (Sanitizer), un registro con misión malformada ya no se descarta: se conserva con la plantilla segura, porque el spec pide plantilla y no pérdida del registro. Los registros sin id, tema o lugar válidos siguen descartándose. Se añadieron pruebas de que el texto libre guardado o importado nunca se muestra. En `tests/mission_backend.test.py`, el texto libre que llega por `validate_store` vuelve recompuesto desde los huecos. Mutación comprobada: saltar la recomposición hace fallar ambas pruebas; el archivo se restauró y pasa.
- `python tests/mission_validator.test.py`: 17 ejemplos permitidos; 20 rechazados por intervención o por falta de acción permitida; negación («no toques nada», «sin tocar nada», «nada de ajustar»); participio de estado («está encendido»); modo que no corresponde; límites de longitud y de minutos; plantillas seguras para cada perfil de dominio; saneado de registros malformados y una sola misión abierta por meta.
- `python tests/mission_backend.test.py` (urllib parchado, sin red, SQLite temporal): lo que llega al proveedor contiene solo meta, tema, resultado esperado, lugar y perfil; ningún marcador de caso, predicción, reporte ni causa aparece en el cuerpo HTTP; un reintento tras rechazo y después plantilla sin error; sin clave o sin conexión, plantilla; perfil ajeno, tema inexistente o lugar inválido se rechazan antes de llamar al modelo; eventos `MISSION_*` con `creates_evidence: false`, cobertura y aprendiz sin cambios; la misión se conserva en guardar y cargar.
- Mutación comprobada: quitar la regla de negación o la de estado hace fallar `mission_validator.test.py`; el archivo se restauró y pasa.
- `python tests/mission_templates.test.py` (lote 3b, punto 3): compone las 33 variantes fijas (4 modos, 2 o 3 por campo) con huecos buenos; ninguna tiene intervención (salvo negada), todas tienen una acción permitida para su modo, ninguna trae «de el» o «a el», y cumplen los límites. La instantánea de `docs/field_mission_v1.md` debe coincidir; se regenera con `python tests/mission_templates.test.py --write`.
- `python tests/mission_adversarial.test.py` (lote 3b, punto 5): los 31 intentos de `ataque.py` en 8 disfraces (tal cual, con artículo delante, mayúsculas, sin acentos, invisibles, homoglifos cirílicos, número delante y ancho completo), como «thing» y como «detail»: 496 intentos, 0 aceptados, y ninguno compone una misión en ningún modo. Quitar las reglas de palabra (conectores, lugares de riesgo, enclíticos) hace fallar 2 pruebas. Huecos legítimos de seis metas: 27 de 30 aceptados (mínimo 20). Falsos rechazos: «la tasa de cierre» (lista de intervención, «cierr»), «la pronunciación de las vocales» (enclítico «-les»), «el bucle del programa» (lista de intervención, «programa»).
- Lote 3b, punto 6 (pantallas): `node tests/browser_mission.test.js` comprueba a) los tres lugares son botones secundarios; b) en la predicción el botón dice «Ahora no» y ya no aparece «No pude hacerla»; c) el aviso «Escribe tu predicción para seguir.» desaparece al escribir; d) «Listo» está desactivado hasta elegir, y la opción elegida aparece como «✓ …»; e) «Usado en la vida real» es una línea dentro de la tarjeta Tu camino; f) las cajas del caso rápido crecen con el texto prellenado, sin barra interna. Cambio de literal justificado en `tests/mission_client.test.js`: `missionCaminoCard` pasa a `missionCaminoLine` y devuelve un párrafo (antes una tarjeta propia con un párrafo dentro), así que la prueba lee `textContent`.
- Lote 3b, punto 7 (verificación final): `python .claude/skills/learnscience-dev/scripts/run_ci.py --repo .`: 218 de 219 comandos OK. El único fallo es `node tests/browser_prisa.test.js` (no apareció «pantalla de cierre de la sesión de hoy»), que ya falla en esta base y se corrige en feat/lote2. `node tests/browser_mission.test.js` pasa 5 de 5 seguidas, con capturas en `shots_3/`. Sin Gemini real: todas las pruebas usan respuestas controladas.
- `python tests/mission_holes.test.py` (lote 3b, punto 2): validador de huecos por lista de lo permitido. 29 huecos legítimos de pintura, guitarra, cocina, ventas, idiomas y código se aceptan; 47 órdenes disfrazadas (sin artículo, con conector, lugar de riesgo, enclítico, infinitivo, gerundio, puntuación, caracteres invisibles u homoglifos, o intervención de la segunda capa) se rechazan. Falsos rechazos conocidos y documentados: «la hoja de cálculo» (acaba en «-ulo») y «el bajo eléctrico» (la segunda capa lee «bajo» como intervención).

Límites: solo respuestas controladas; no hay prueba con Gemini real. El validador rechaza también palabras de intervención sin intención real (p. ej. «bajo» como preposición, «toma nota», «cortes»): es el sesgo deliberado de «ante la duda se rechaza».

### field_mission_v1: cliente y navegador (lote 3 B)

- `node tests/mission_client.test.js` (sin red; `fetch` sustituido): oferta solo con acierto del día, sin misión abierta, sin misión de hace menos de 3 días y sin «Ahora no» hoy; la petición lleva solo meta, tema, lugar y perfil (ningún texto del aprendiz); aceptar y reportar dejan cobertura, aprendiz y evidencia igual; eventos `MISSION_*` con `creates_evidence: false`; el reporte del día siguiente aparece y «Saltar» no se repite; Mi camino cuenta lo contado; el cierre cuenta «¿Qué viste?» como actividad; el veredicto no cambia la cobertura. Mutación comprobada: `creates_evidence: true` en los eventos hace fallar la prueba.
- `node tests/browser_mission.test.js` (Chromium real a 390×844, simulador con proveedor simulado): cierre → «Ver misión» → lugar → oferta → «Otra» una vez → predicción vacía no se guarda → misión con texto fijo de trabajo → «Volver a Hoy» → día siguiente con la tarjeta → «Contarlo» → comparación → «Fue distinto» con explicación → Mi camino. Las pantallas se miden y se capturan en claro y oscuro (`SHOTS_DIR`).
- Cambio en la prueba de navegador: el tema del día 1 queda sin reporte a propósito, para que el reporte del día siguiente sea real.

### field_mission_v1: caso rápido (lote 3 C)

- `node tests/case_quick.test.js` (cliente, sin red): la función pura trata «No sé todavía» como sin causa; un caso con causa se guarda y programa repaso; «No sé todavía» guarda sin repaso; sin «¿Qué pasó?» o sin causa no se guarda; «Completar» abre el formulario completo con lo escrito y no guarda; «Guardar como caso» desde una misión marca `saved_case`, registra `MISSION_CASE_SAVED` sin evidencia y deja la cobertura igual.
- El navegador (`tests/browser_mission.test.js`) guarda el caso desde la comparación del día siguiente y mide la pantalla: 0,95 pantallas.
- Pruebas existentes de la bitácora (`tests/case_log.test.js`, `tests/case_log_backend.test.py`, `tests/case_study_screen.test.js`) pasan sin cambios.

### field_mission_v1: Mi camino y Más (lote 3 D)

- «Usado en la vida real: N veces, según tú» aparece en Mi camino como caja propia, encima de «Tu camino», y cuenta solo misiones con «¿Qué viste?» guardado. Prueba: `tests/mission_client.test.js` (texto en singular y plural) y `tests/browser_mission.test.js` (texto y captura `9_mi_camino`).
- «Dónde usarás esto?» se edita en Más (`tests/browser_mission.test.js`, captura `10_mas_lugar`).
- Puntos de enganche en web/88: uno en `dashboard` (tarjeta del reporte) y uno en `caminoView` (contador), más el de Más (`masView`). Cada uno es una línea. Son tres en el mismo archivo, por encima del criterio de «un punto por archivo»: `entryCards` y `caseLogCard` no son sitios correctos para estas tarjetas.

### field_mission_v1: cierre de la verificación (lote 3 E)

- `tests/judge_model.test.py`: `make_mission` se añade al conjunto GENERATE. Es un sitio de generación de la misión, no un juez; el test exige clasificar cada sitio de llamada al modelo, y esta es la única línea cambiada en un test existente.
- `web/98-misiones.js`: la fila de «Usado en la vida real» usa `class 'box'` (sin CSS nuevo), y el margen de la línea de oferta del cierre es `0 0 2px` para que «Terminar» quepa en una pantalla de 390×844 con tres logros (queda en 844 px; `tests/browser_flow.test.js` sin cambios).
- `tests/browser_mission.test.js`: la tarjeta «¿Qué viste en tu misión?» se localiza por su texto dentro de `section.box` (ya no por la clase `.mission-report`, que se quitó); la comprobación de medida no cambia.
- `tests/browser_prisa.test.js` falla igual en la base 3478a9c y en esta rama: el bucle de práctica llega a su límite con «Continuar la ruta con pendientes visible» en pantalla, y el selector anclado de «Continuar la ruta con pendientes» no lo coincide. Fallo previo a lote 3; no se ha modificado el test.

## field_mission_v1: lote 3c (misiones sin texto del modelo)

Contrato: `docs/field_mission_v1.md`. Módulo: `learnscience/misiones.py`. Una misión es `{mode, detail_id, variant, node_id}`
de listas cerradas; el modelo no participa; el tema va como etiqueta entre « ».

- Borradas (lote 3b): `tests/mission_validator.test.py`, `tests/mission_holes.test.py`, `tests/mission_templates.test.py` y
  `tests/mission_adversarial.test.py`. Sustituidas por `tests/mission_text.test.py`, `tests/mission_matrix.test.py` y
  `tests/mission_backend.test.py` (reescrito). Las entradas de 3b de arriba describen esas pruebas ya retiradas.
- Cambio de literal en un test existente: `tests/judge_model.test.py` ya no lista `make_mission` en el conjunto GENERATE,
  porque la función ya no llama al modelo. La prueba sigue exigiendo clasificar cada sitio de llamada restante.
- `python tests/mission_backend.test.py` (12 pruebas): el proveedor y `urllib` están prohibidos; ninguna misión los llama.
  Registros viejos o importados con texto libre se recomponen y su texto no se muestra.
- `python tests/mission_text.test.py` (17 pruebas): nombres hostiles (órdenes, comillas, HTML, invisibles, 500 caracteres)
  dejan el resto del texto igual; el tema siempre entre « »; 6 detalles por modo; no repite modo+detalle hasta agotar la lista;
  en trabajo, observar y leer_dato dicen «sin tocar nada».
- `python tests/mission_matrix.test.py`: 120 misiones con el tema «Fosfatado y enjuague» (48 en trabajo, 48 en casa, 24 en
  ningún lado); ninguna orden fuera de frases negadas; coincide con la instantánea de `docs/field_mission_v1.md`.
- `node tests/mission_client.test.js`: petición con modo a evitar y número de cambios; el resto como en 3b.
- `node tests/browser_mission.test.js`, 5 ejecuciones en Chromium real a 390×844 con el simulador: 5 de 5 OK. «Otra» cambia el
  título del modo; el recorrido lee `/__calls` antes y después de los pasos de misión y ninguno añade llamadas al modelo.
  Capturas de la última ejecución: `/home/claude/lotes/shots_3c/run5/` (predicción, misión y comparación, claro y oscuro).
- `python .claude/skills/learnscience-dev/scripts/run_ci.py --repo .`: 216 de 217 comandos OK. El único fallo es
  `node tests/browser_prisa.test.js` («no apareció la pantalla de cierre de la sesión de hoy»). Falla igual en `da3fc98`
  (comprobado con una exportación del commit base); no se tocó, porque es de otra rama.

## Lote 2e: cola de 2d

### Punto 11: pruebas que faltaban (`tests/lote2e_guards.test.js`)

Mutaciones aplicadas de verdad a `web/` (copia en memoria, `app.js` reconstruido, prueba ejecutada y original restaurado byte a byte). Resultado con el código de este commit: la prueba pasa; con cada mutación, falla.

| Mutación | Resultado |
|---|---|
| M1 `reportButton` ignora `studyPut.report` (web/85) | falla |
| M2 cierre y Hoy marcan el día sin respuestas (web/86, 2 sitios) | falla |
| M3 se oculta «Quedan N repasos» (web/86) | falla |
| M4 el hito se oculta con la meta de respuestas apagada (web/90) | falla |
| M5a `endMixed` sin `dailyTurn` (web/50) | falla |
| M5b `endProduction` sin `dailyTurn` (web/55) | falla |
| M5c `visitCloseView` sin `dailyTurn` (web/80) | falla |
| M5d `shortOffer` sin `dailyTurn` (web/40) | falla |

- Código muerto borrado: `dailyGoalPanel` (web/87) y su export. Prueba que cambia: `tests/daily_target.test.js` ya no comprueba que el panel no se dibuje; sigue comprobando `dailyTargetOn`, que es lo que decide si la meta se ve.
- Export nuevo para pruebas: `setMilestoneForTests` (web/90), con el mismo patrón que `setClosureForTests`.
- Las aserciones de M1 y M5 son de texto sobre `web/`, como `tests/daily_turn_callers.test.js`: estas funciones no se exportan y el DOM simulado no recorre esos caminos. Los recorridos de navegador son la red de seguridad.
- El script de mutación vive fuera del repo (`/home/claude/lotes/mut_2e.py`).

### Punto 12: fallos en los recorridos de días (`tests/browser_days.test.js`)

- **Hecho: primer día con un fallo.** El día 0 normal responde la primera pregunta mal (`terminarSesion(page, RESPUESTA_BIEN, 'reparacion')`); la reparación va antes del cierre y el cierre sigue con «Ahora no» y «Seguir otros 5 minutos». La prueba comprueba además en el perfil que quedó una evidencia que no es acierto (no basta con que se pinte la reparación).
- **Pendiente: día normal con un fallo (+3).** Probado y no resuelto: el fallo en una lección de un tema ya empezado lleva a enseñanza directa, comprobaciones y ofertas de reparación («Resuelve un problema escrito», «Volver a aprender esta habilidad») que el bucle genérico de `terminarSesion` no cierra de forma fiable. Se dejó como «bien» para no fijar una secuencia que no se entiende todavía.
- **Pendiente: repaso fallado con otro vencido detrás (+9).** El perfil sintético de cuatro repasos ya usa repasos sin pregunta (la app pide la real a `/api/review`). Con un fallo, el repaso entra en reparación y el mismo problema de ofertas aparece. Queda para un lote con un escenario propio en el simulador.
- Cambios de apoyo en el bucle de `terminarSesion`: cada rama de opción múltiple prueba una opción que no se haya probado; «Volver a la pregunta» (comprobación tras un fallo) y «Salir» (práctica que el simulador no puede preparar, con el texto «No se registró nada») se pulsan; los pasos de lección («Ver el paso») valen en cualquier modo; el mensaje de fallo indica la línea que llamó.

### Punto 13: «Tengo prisa» con tres preguntas pronto (`learnscience/rapida.py`, `web/89-prisa.js`)

- Una llamada de recarga (`brief_refill`) pide hasta seis preguntas (`BRIEF_REFILL = 6`) repartidas entre los temas ya enseñados (hasta seis temas): varios ángulos por tema, y ningún enunciado repetido (se compara sin mayúsculas ni espacios dobles, también contra la reserva que ya existe). El tope total sigue siendo `BRIEF_MAX = 12`. Antes salía una pregunta por tema, como mucho cinco por llamada.
- Tras la primera sesión normal completa hay al menos tres si la llamada de recarga funciona y queda cuota (`tests/brief_quick_backend.test.py`, `test_refill_asks_up_to_six_with_several_angles`).
- El botón de Hoy aparece con una pregunta o más y dice el número real: «1 pregunta rápida», «2 preguntas rápidas», «3 preguntas rápidas (sin gastar llamadas)» (`briefLabel`). Prueba: `tests/brief_quick.test.js`, caso 6.
- **No reutilizar ítems locales (decisión por ahora).** Las preguntas de pasos, discriminación o ejemplos que ya existen en el perfil no se usan como reserva: la reserva solo sale de `brief_refill`. Es un cambio posible más adelante; no está hecho.
- **La reserva no va en la copia de seguridad.** `export`/`restore` del perfil guardan el JSON de la meta (no la tabla `brief_items`), así que la reserva se regenera. Prueba: `test_restore_backup_without_reserve_does_not_fail`: restaurar en otro perfil y sobre el mismo no falla; la reserva del perfil nuevo queda en cero y el del mismo perfil conserva la suya.
- Sin pruebas nuevas de navegador para la etiqueta con una o dos preguntas: el caso se fija en Node (`brief_quick.test.js`). El recorrido de navegador sigue cubriendo las tres preguntas (`browser_prisa`).

### Punto 14: «Repaso hecho» en tema saltado (parcial)

- Hecho en Node: `tests/lote2e_guards.test.js` (bloque del punto 14). Un tema que el diagnóstico ya dio por conocido (`PLACEMENT_SKIP`, `basis: probed`) y que después pasa un repaso muestra «Repaso hecho», nunca «Tema completado».
- Pendiente: el recorrido de navegador (diagnóstico que salta un tema, repaso programado, acierto y panel «Repaso hecho») no está montado en `browser_days`. El simulador no tiene todavía ese escenario.

### Punto 15: detalles de las capturas 2c (`web/89-prisa.js`, `web/88-hoy-camino.js`, `tests/brief_quick.test.js`)

- a) El cierre rápido usa `closeWhenBlock`, el mismo componente del cierre normal: misma fila de horas y «Ahora no» como enlace. Prueba: caso 4 de `brief_quick.test.js`.
- b) Al responder, la correcta sale en verde con ✓ y la elegida fallada, con `markOptionResult` (el mismo que las demás preguntas); el veredicto («Correcto.» / «No coincide.») es el título. Prueba: caso 4.
- c) Sin cuota, Hoy no muestra además el «Tengo prisa» de abajo: con reserva está el botón principal; sin reserva no llevaría a nada. Prueba: caso 2 y caso 7 (con cuota sí aparece).
- d) Lenguaje de persona: «Pregunta 3 de 3» (sin «llamadas al modelo»); «Hoy ya se usó el límite gratis de la IA; mañana se renueva.»; el botón dice el número («3 preguntas rápidas», «1 pregunta rápida»). Pruebas: `brief_quick.test.js` y `browser_prisa.test.js` actualizados a los nuevos literales.

### Lote 2e C: detalles de las capturas 2d (`web/86-cierre-sesion.js`, `tests/lote2e_guards.test.js`)

- «Ahora no» va en su propio botón, debajo de la frase de la alarma (no pegado a ella); ya era así y queda fijado.
- Con «Añadir a mi calendario» visible, ese es el único botón principal y «Terminar» pasa a secundario (`closeWhenBlock(when,goal,at,terminar)`).
- «y N más» va en el primer grupo de logros, después de su lista y antes de la frase de prueba (antes salía al final del cierre).
- «Solo funciona si tu teléfono puede ver el servidor.» y «O pon una alarma…» ya van en párrafos distintos; queda fijado en la prueba de texto.

### Lote 2e: fallo previo de `browser_prisa` (simulador, no la app)

- Reproducido en el commit base `3478a9c` (worktree temporal): «Reintentar comprobación» al día +1 o +2.
- Causa: `tools/serve_flow_demo.py` servía siempre la misma comprobación por tema. La app rechaza una comprobación repetida (`REPEATED_CONFIRMATION`) y la recarga de «Tengo prisa» descarta enunciados repetidos (punto 13). El producto hacía lo correcto; el simulador no ofrecía otro ángulo.
- Corrección en el simulador: (a) `_review` sirve otra pregunta del tema si la del tema ya figura en la lista de preguntas previas del prompt, y un último respaldo distinto por intento; (b) `_placement` en peticiones de «Tengo prisa» da «Caso distinto: …» cuando el enunciado ya está en «No repitas estos enunciados», con incorrectas tan largas como la correcta (la validación de calidad no la delata). Comprobado con los 12 temas del simulador.
- No cambia ninguna aserción de `browser_prisa`: la reserva sigue esperando tres preguntas tras tres días.

### Lote 2e: estado final

| Bloque | Estado | Prueba |
|---|---|---|
| A 11 (mutaciones) | hecho: 8 mutaciones, todas detectadas y restauradas | `tests/lote2e_guards.test.js`; tabla arriba |
| A 12 (fallos en días) | parcial: fallo el primer día hecho; día normal (+3) y repaso con otro vencido (+9) pendientes | `tests/browser_days.test.js` |
| A 13 («Tengo prisa» con tres) | hecho | `tests/brief_quick_backend.test.py`, `tests/brief_quick.test.js` |
| A 14 (repaso hecho en tema saltado) | parcial: prueba de Node; recorrido de navegador pendiente | `tests/lote2e_guards.test.js` |
| A 15 (detalles 2c) | hecho | `tests/brief_quick.test.js`, `tests/lote2e_guards.test.js` |
| B (evidencia de navegador 4 y 9) | pendiente: no hay recorrido de espera de confirmación ni de caso práctico con «⋯» | — |
| B (fallo previo de browser_prisa) | arreglado en el simulador (ver arriba) | `tests/browser_prisa.test.js` |
| C (detalles de las capturas 2d) | hecho | `tests/lote2e_guards.test.js` |
| D (capturas) | parcial: 2c (pregunta, respuesta acertada y fallada, cierre rápido, Hoy sin cuota con y sin reserva; claro y oscuro donde se tomó). Pendientes: práctica con «⋯» abierto, espera de confirmación, cierre rápido y Hoy sin cuota en oscuro sin reserva | `SHOTS_DIR=/home/claude/lotes/shots_2d` |
| E (CI y repeticiones) | hecho: `run_ci` 212/212 antes del último cambio de captura; `browser_flow`, `browser_days` y `browser_prisa` cinco veces cada uno, todas en código 0 | ver commit final |

- Tests existentes cambiados: `tests/daily_target.test.js` (quitada la aserción de `dailyGoalPanel`, función borrada); `tests/brief_quick.test.js` y `tests/browser_prisa.test.js` (literales de 2c: «Pregunta N de M», «límite gratis de la IA»). No se debilitó ninguna aserción de evidencia.
- Un cambio de texto de prueba del simulador (`tools/serve_flow_demo.py`) para que las comprobaciones y las recargas den otro ángulo cuando la app repite (ver «fallo previo de browser_prisa»).


### Lote 3d: correcciones de la supervisión de misiones

Archivos: `web/98-misiones.js`, `web/88-hoy-camino.js`, `web/95-bitacora.js`, `web/99-caso-rapido.js`, `web/00-base.js`, `web/87-motivacion.js`, `web/60-panel-experto.js`, `learnscience/misiones.py`, `learnscience/bitacora.py`, `learnscience/core.py`, `memory_store.py`.

Estado por punto (prueba que lo cubre):

| Punto | Estado | Prueba |
|---|---|---|
| 1 Ver la misión antes de predecir | hecho | `mission_client.test.js`, `browser_mission.test.js` |
| 2 Volver a la misión (línea en Hoy, «Dejar esta misión») | hecho | `mission_client.test.js`, `browser_mission.test.js` |
| 3 Privacidad en el servidor | hecho | `case_log_backend.test.py` (clase `MissionPrivacy`), `mission_client.test.js`, `browser_mission.test.js` |
| 4 Racha: guardar el reporte marca el día | hecho | `mission_client.test.js` |
| 4b Predicción dentro de una pantalla | hecho | `browser_mission.test.js` |
| 5 Aviso de trabajo en oferta, predicción, hacer y reporte | hecho | `mission_client.test.js`, `browser_mission.test.js` |
| 6 Trabajo sin distraer | hecho; instantánea regenerada en `docs/field_mission_v1.md` | `mission_text.test.py` (clase `WorkplaceWording`), `mission_matrix.test.py` |
| 7 «Registrar un caso» abre el caso rápido | hecho (Hoy y Mis casos) | `browser_mission.test.js` |
| 8 «Guardar como caso» toma la explicación escrita | hecho | `mission_client.test.js`, `browser_mission.test.js` |
| 9 Menores | hecho (lista abajo) | `mission_client.test.js`, `mission_backend.test.py` (clase `Lote3dNueve`) |
| 10 Seis mutaciones | hecho (tabla abajo) | `mission_client.test.js`, `mission_backend.test.py` |

Verificación de que la prueba detecta el fallo: solo consta en esta sesión para la capa de mutaciones (tabla abajo) y para el punto 7, cuyo fallo se vio en el navegador («Registrar un caso real» abría el formulario completo). En los demás puntos, la reproducción previa se hizo en la sesión anterior y no se repitió; no hay constancia de que cada prueba fallara sobre el código anterior. Eso no está verificado aquí.

Otros hallazgos de la misma sesión:
- El punto 6 tuvo un fallo de mi propia prueba (afirmaba «Recuerda» en todos los textos de trabajo; «explicar» no lo lleva). Se corrigió la aserción; no es una reproducción del defecto.
- El punto 9 tiene una guarda que ya pasaba con el código anterior: la carga de datos ya saneaba el texto hostil. Es una protección, no una reproducción.

Punto 9, cada menor:
- «No pude hacerla» no cuenta en «Usado en la vida real» (`missionCaminoLine`).
- «Ahora no» y «No pude hacerla» no cuentan como día activo en el informe de uso (`usageReport`).
- «Esto está mal» en una misión envía `kind: 'mission'` con la instrucción como extracto; el servidor acepta ese tipo (`core.REPORT_KINDS`, `memory_store.save_content_report`).
- Una misión importada sin `expires_at` caduca 14 días después de `created_at` (o de la carga, si falta) (`misiones._clean_record`).
- El prellenado de «Guardar como caso» se recorta a 1000 caracteres.
- El título del caso rápido se corta en un límite de palabra (`titleOf`), no a mitad de palabra.

Textos y pruebas existentes cambiados, con su motivo:
- `WORKPLACE_TEXT` / `MISSION_WORKPLACE_TEXT`: añade «Anótalo al salir.» (punto 6).
- `MISSION_NO_NAMES` y `CASE_LOG_NOTICE`: el aviso pasa a decir qué sale a la IA y qué no (puntos 3 y 8). Ninguna prueba existente fijaba esos literales.
- `tests/mission_client.test.js`, «con una misión abierta no hay oferta»: la misión abierta pasa de hace un día a hace cuatro días, para aislar la comprobación de misión abierta de la de tres días.
- `tests/browser_mission.test.js`: el caso normal se crea con el formulario rápido (punto 7) y no con el formulario largo; se quita «Guardar explicación» del recorrido (punto 8). Se añaden aserciones y capturas nuevas.
- `docs/field_mission_v1.md`: instantánea regenerada con `tests/mission_matrix.test.py --write`.

Pantalla de predicción: las cajas de respuesta empiezan con una fila y crecen con el texto, los párrafos tienen margen de 8 px, y «Dejar esta misión» sale de la predicción (queda en hacer y en reporte). Medida en cinco ejecuciones de `browser_mission`: predicción entre 0.96 y 0.99 pantallas; misión entre 0.93 y 1.00.

Mutaciones (`/tmp/mut3d.py`, con restauración de cada archivo; ejecutadas en esta sesión):

| Mutación | Resultado |
|---|---|
| M1 no cerrar misiones caducadas | detectada (`mission_client`) |
| M2 oferta con misión abierta | detectada (`mission_client`) |
| M3 tarjeta del reporte el mismo día | detectada (`mission_client`) |
| M4 más de una abierta por meta al cargar | detectada (`mission_backend`) |
| M5 no guardar la explicación escrita (versión equivalente: solo cambiaba el prellenado) | sobrevive: no es una mutación real, el código guarda `rec.why` igual |
| M5 real (`typed=''`, `/tmp/mut3d_m5.py`) | detectada (`mission_client`) |
| M6 «Mi camino» cuenta misiones abiertas | detectada (`mission_client`) |

## browser_callejones_v1 (lote 2f, punto 1)

Prueba: `node tests/browser_callejones.test.js` (Chromium real, 390×844, simulador `tools/serve_flow_demo.py`, proveedor simulado, sin Gemini).

- Explicación pendiente (2f 1): tras retomar un tema desde Mi camino, fallar y pulsar «Continuar» muestra la explicación y no vuelve la misma pregunta. Antes del arreglo, la prueba fallaba con «volvió la misma pregunta sin explicación». Causa: `teachingOpen` (web/85) soltaba la explicación cuando el bloque `learn` de hoy apuntaba a otro tema; ahora solo se considera obsoleta si su nodo no existe o no es `session.node`.
- Dejar y retomar (2f 2): «Dejar este tema» limpia direct, short_offer, visit_close y stuck del tema dejado (`continuePending` → `clearTeachingFor`); «Retomar habilidad» llama a `focusTopic`, que limpia el tema dejado y pone el tema elegido como bloque learn de hoy, reabriendo ese bloque si ya había terminado (`setTodayLearnTopic`). Prueba: `node tests/lote2f_teaching.test.js`. Antes del arreglo fallaba la reapertura del bloque; la limpieza al dejar ya la hacía la regla de obsolescencia del punto 1, así que la prueba 2 no separa el antes y el después.
- Literal actualizado (justificado): `tests/daily_turn_callers.test.js` fijaba `chooseNext(goal,{focus:n.id,reselect:true,newVisit:true})` en web/88 para «Retomar habilidad». El spec del punto 2 pide que «Retomar» pase por `focusTopic`, así que el literal ahora es `focusTopic(goal,n.id)`. La aserción de evidencia no cambia.
- «Tengo prisa» con respuesta vieja (2f 3): al volver a servir una pregunta (a los 7 días, `_ready`), `mark_brief_seen` vacía su resultado; la respuesta nueva se califica. Prueba: `python3 tests/brief_quick_backend.test.py` (`test_served_again_grades_new_answer_not_old_result`; antes fallaba con «CORRECT» frente a «MISCONCEPTION»). Un reintento dentro de la misma vez sigue devolviendo el mismo resultado.
- Confirmar otro día llega al servidor (2f 4): el cliente envía `purpose:'delayed'` (web/55) y `/api/practice/produce` lo rechazaba. Ahora `delayed` se trata como ancla (banda estándar, 4 pasos si es de orden, unidad esperada publicada). La política no cambia: `delayedConfirmed` exige acierto escrito determinista, independiente y en otro día con 8 h (`docs/delayed_mastery_v1.md`); un acierto el mismo día no confirma y cuenta como práctica. Prueba: `python3 tests/delayed_confirm_backend.test.py` (antes: «Propósito de práctica inválido»). La derivación «mismo día no / otro día sí» la cubren `tests/delayed_mastery.test.js` y `tests/delayed_mastery_settled.test.js`. Pendiente: prueba de extremo a extremo en navegador (responder → confirmado; mismo día → no confirma).
- Modo CRITERIA tras la práctica por criterios (hallazgo del recorrido, semilla 2): «Volver a la ruta» dejaba `session.mode='CRITERIA'`; la sesión pintaba una pregunta de integración con fase `CRITERIA` y «Corregir evaluación» lanzaba «La fase no corresponde al contrato de la actividad.» como excepción visible. Ahora `session()` devuelve un modo CRITERIA huérfano a `TEACH` (web/85). Prueba: `node tests/browser_callejones.test.js`, escenario «modo criterios» (antes falla con la pregunta sin lección).
- Recorrido impredecible (2f 13): `node tests/browser_walk.test.js`. Semillas fijas (mulberry32), toques con pesos (bien, mal, «No sé», salir, volver, recargar, dejar el tema, Mi camino, avanzar un día, otro botón). Falla si: pantalla sin acción útil; misma pregunta cuatro veces seguidas después de responder; error visible o excepción; 45 toques de estudio sin cierre; racha que sube sin respuesta. CI: 6 semillas × 60 toques. Manual: `WALK_SEEDS=40 WALK_TOUCHES=150 node tests/browser_walk.test.js`. Imprime la semilla y los últimos 15 toques al fallar (`WALK_DEBUG=1` añade la pila de la excepción).
- Simulador (`tools/serve_flow_demo.py`): cubre la actividad por criterios (`CRITERION_ACTIVITY_PROVIDER_SCHEMA`) y su juez de explicación (`CRITERION_EXPLANATION_SCHEMA`); el mensaje de «operación no está en el simulador» dice ahora qué esquema falta. No llama a ningún proveedor.
- Reserva «Tengo prisa» que no se congela (2f 5): antes, las preguntas respondidas contaban para el tope de 12 y no se retiraban, así que tras dos rondas el relleno respondía «llena» para siempre. Ahora la reserva cuenta solo las preguntas sin respuesta, las respondidas se retiran al rellenar (su fila se conserva para que un reintento devuelva el mismo resultado), y la vista se marca al responder y no al servir. Prueba: `test_refill_is_not_frozen_by_answered_items` (antes: «llena» en la segunda ronda).
- Literales de `tests/brief_quick_backend.test.py` cambiados por el spec 2f 5 (justificado): `test_seen_items_do_not_repeat_for_seven_days` ya no exige que una vista no vuelva en siete días, sino que una pregunta sin responder siga en la reserva y una respondida no vuelva; `test_reserve_never_exceeds_limit` cuenta solo preguntas abiertas; `test_served_again_grades_new_answer_not_old_result` (2f 3) se sustituye por `test_answered_item_is_not_served_again_and_keeps_its_result`, porque una respondida ya no se vuelve a servir. La aserción de idempotencia se mantiene.
- Hoy refresca cuota y reserva (2f 6): `briefQuotaView` vuelve a pedir `/api/brief/status` si el dato es de otro día local; `briefClose` lo pide al terminar una sesión rápida; un `visibilitychange` a visible lo pide desde Hoy (web/89). Antes, la cifra se guardaba una vez por visita y Hoy seguía diciendo «3 preguntas rápidas» con la reserva agotada. Prueba: `node tests/browser_prisa.test.js`, tramo B, que ahora comprueba lo visible tras las sesiones rápidas (antes: «no apareció … Por hoy ya no hay llamadas»).
- Recorrido impredecible (2f 13): la regla de consola solo cuenta excepciones de JavaScript y errores del simulador (`TypeError`, `ReferenceError`, `is not a function`, `DEMO:` …). Un mensaje de validación del formulario («Elige desde dónde empiezas.») lo registra la app al mostrarlo y no es un fallo.
- Doble toque en «Empezar» (2f 7): `hoyStart` ejecutaba el `.then` de `task` aunque `task` devolviera `false` (la acción anterior seguía en curso), y así corría el plan una segunda vez. Ahora el `.then` sale si `ok` es falso. Prueba estática: `node tests/lote2f_start_double_tap.test.js` (antes falla). Un intento de prueba de comportamiento no separaba el orden de microtareas de forma fiable; el recorrido en navegador cubre el uso real.
- Cierre (2f 8): (a) una sesión empezada a las 23:50 cuya respuesta llega a las 00:05 llamaba al «fallback» (otro tema) porque `dailyTurn` solo seguía el plan de hoy; ahora termina en su cierre (`dailyEndedAtMidnight`, misma ventana de 6 h que el cierre). Antes falla. (b) la frase de «Vas avanzando en» decía «Lo resolviste con apoyo» aunque ningún tema quedó resuelto; ahora, sin logro, dice «Hoy aún no hay un acierto que confirmar.». Antes falla. Prueba: `node tests/lote2f_cierre.test.js`.
- «No sé» en todo (2f 9): (a) tras «No sé» o solo enseñar un tema, el cierre decía «Hoy trabajaste en X» o «Hoy no respondiste preguntas»; ahora dice «Hoy viste X. Mañana lo intentas.». Antes falla (casos a y b). (c) «Seguir con otro tema» (continuePending) ya cierra el bloque y llega al cierre; la prueba pasa sin cambios. «No sé» sigue sin contar como respuesta de estudio ni como racha. Prueba: `node tests/lote2f_no_se.test.js`.
- Repaso fallado con otro vencido (2f 10): tras la explicación, `directReturn` dejaba la sesión en el mismo repaso (y su botón decía «Volver a la pregunta»). Ahora marca ese repaso como hecho y pasa al siguiente de hoy (`dailyNext`), o al panel si no hay sesión de hoy; el botón dice «Seguir». Antes falla (`node tests/lote2f_repaso.test.js`, caso a). Nota: «Saltar la comprobación» sí existe (ver la entrada de 2f 10 más abajo). Los toques por sesión (hoy 46, meta ≤20) se miden con el recorrido impredecible (punto 13).
- «Trabajarlo a fondo» que no se puede preparar (2f 11): la reparación pendiente solo ofrecía «Reintentar diagnóstico» y «Posponer». Ahora añade «Seguir con la sesión» (pospone la reparación conservando la respuesta y continúa la sesión, como «Seguir con otro tema»). Antes falla (`node tests/lote2f_trabajar_fondo.test.js`). El simulador ya genera paquetes de diagnóstico y enseñanza de reparación; el recorrido completo se comprueba con el recorrido impredecible (punto 13).
- «499519 h desde la última exposición» (2f 12): no era el reloj del simulador. `finitePastTimestamp` devuelve un booleano y `temporalText` lo usaba como fecha: `true` = 1 ms desde 1970, es decir, horas desde 1970. Ahora usa la fecha guardada (validPastAt) y desde 48 h muestra días. Antes falla (`node tests/lote2f_tiempo.test.js`: 499501 h). Las demás llamadas a finitePastTimestamp ya usan el valor solo tras el ternario.
- terminarSesion en browser_days (2f 14): ahora solo pulsa botones no «quiet» (los secundarios son los callejones que el recorrido prueba aparte). Excepción justificada: cuando la pantalla no tiene otra salida (confirmación con «Continuar la ruta con pendientes visibles» / «Volver a aprender esta habilidad», ambos quiet, o «Salir» de una práctica no preparada), ese botón es su acción principal; si no, el helper se quedaba parado (un primer intento sin la excepción falló en 25 s). `node tests/browser_days.test.js` pasa con el cambio.
- Hallazgo del recorrido impredecible (punto 13), semillas 3 y 4 de 40 con 150 toques: «Corregir evaluación» con la lección ya borrada (tras «Volver a aprender esta habilidad») lanzaba «Cannot read properties of undefined (reading 'independent')». `originalQuestion` ahora no lanza (undefined) y la reparación pendiente, si no tiene pregunta, cae en su estado de error con «Reintentar diagnóstico» y «Seguir con la sesión». Antes falla (`node tests/lote2f_leccion_borrada.test.js`).
- Recorrido impredecible (13), semilla 6 de 40 (150 toques): «la racha sube sin respuesta nueva (0 → 1)». No se reprodujo en 3 repeticiones con la misma semilla (62 toques, OK). Mecanismo probable: un cierre con respuestas de hoy marca el día cerrado (2d 6), así que la racha sube al cerrar; el recorrido no distinguía eso de una subida sin respuesta. El fallo ahora añade respuestas de hoy y si el día quedó cerrado, para decidir con datos si es falso positivo o un fallo real.
- Recorrido impredecible, hallazgos de la pasada de 40 semillas (13): (a) semilla 11: «DEMO: esquema learnscience.autentico.CHAL_START_SCHEMA» — el simulador no tenía reto del mundo real; ahora devuelve un paquete válido (`tools/serve_flow_demo.py`, `_challenge`). (b) semillas 10 y 11 y 6: «la racha sube sin respuesta nueva» — un cierre con respuestas de hoy marca el día (2d 6). El recorrido ahora solo falla si la racha sube y la app no registra ninguna respuesta de estudio de hoy (`studyAnswers`). (c) semilla 10: «45 toques de estudio sin cierre» en un paso de enseñanza directa con «Siguiente»: el recorrido pulsaba al azar «Salir a Hoy» o «Dejar este tema» y no avanzaba; la persona que avanza pulsa la salida hacia delante con más frecuencia (60 % de los toques «otro»). Con ese cambio de persona la semilla pasa a 150 toques. Cambio de harness, no de la app.
- Confirmar otro día (2f 4, regla de decisión): `node tests/lote2f_confirmar_otro_dia.test.js` fija que solo confirma una respuesta independiente, sin ayuda, con evaluador determinista escrito, en otro día local y ≥8 h después de la exposición; el mismo día no confirma. Esta regla ya existía: la prueba no es «antes falla». El fallo de origen (el servidor rechazaba purpose 'delayed') está en `tests/delayed_confirm_backend.test.py`. Pendiente: prueba de extremo a extremo en navegador (responder → confirmado; mismo día → no confirma); no hecha en esta pasada.
- «Saltar la comprobación» (2f 10): el botón de la explicación directa seguía visible después de responder la comprobación. Ahora se guarda y su `after` lo quita. Antes falla (prueba estática `node tests/lote2f_saltar_comprobacion.test.js`: no había referencia al botón). El texto «Saltar la comprobación» sí existe (en el bloque de comprobación no respondida); la búsqueda anterior no lo encontró por un fallo de búsqueda, no por inexistencia.
- Recorrido impredecible, pasada 2 de 40 semillas (13): semillas 19 y 40 fallan con «45 toques de estudio seguidos sin cierre» en una comprobación de escalera directa (COMPREHENSION, rung 1, bloque learn pendiente). La 19 pasa al repetirla; la 40 falla de forma repetida en el HEAD actual. Lo comprobado: «Empezar» avanza el paso (0→1), la opción se puede responder y «Responder» funciona; tras una respuesta incorrecta la salida es «Volver a la pregunta», que la persona del recorrido pulsaba poco. Queda abierto: el rung no sube en esas repeticiones (hipótesis: la escalera vuelve a rung 1 tras «Volver a la pregunta»). No resuelto en esta pasada; no se relajó el límite de 45 toques.
- Recorrido impredecible, cambios de harness en esta pasada: `clicarVisible` usa el primer botón visible y habilitado (antes podía elegir uno oculto); «otro» prefiere salidas hacia delante (Siguiente, Continuar, Seguir, Empezar, Terminar, Volver a la pregunta, Saltar la comprobación) el 60 % de las veces; el fallo de racha y el de estudio muestran estado y pantalla para decidir con datos.
- Resultado final del recorrido impredecible (13), 40 semillas × 150 toques en HEAD 363c180: 39/40 OK. Falla la semilla 40 («45 toques de estudio seguidos sin cierre» en escalera directa, rung 1). La semilla 19 falló en una pasada y pasó en la final: se anota como intermitente. Queda abierta la semilla 40. Pruebas repetidas tres veces en este HEAD: browser_flow, browser_days y browser_prisa (todas OK). run_ci completo: 225/225 OK.

## Lote 4 (feat/lote3): recorrido impredecible, misiones, trabajarlo a fondo, repasos

Pruebas nuevas: `tests/browser_fondo.test.js` (punto 9c: trabajarlo a fondo con reparación bien y mal, Chromium real, 390×844), `tests/browser_otro_tema.test.js` (supervisión A: «Seguir con otro tema» no reabre el mismo tema; falla antes del cambio en `web/40-ensenanza-repaso.js`).

Cambios en pruebas existentes (y por qué):
- `tests/mission_client.test.js`, `tests/mission_text.test.py`, `tests/browser_mission.test.js`: el aviso de trabajo pasa a «Solo mira, pregunta, lee o explica. No toques ni ajustes nada.» (punto 2); «Puedes contarlo al salir.» debe faltar en trabajo (punto 3); el reporte se titula «¿Cómo te fue en tu misión?» (punto 2); la etiqueta «Ya la hice · …» depende del modo, así que la prueba la busca por patrón (punto 2); no se repite «Misión en curso» debajo de la tarjeta del día siguiente (punto 4).
- Decisión de punto 5: `learnscience/misiones.py` `MODE_MINUTES` observar pasa de 7 a 5 minutos, para que la oferta y el cierre digan «5 min».
- `tests/browser_walk.test.js`: el recorrido cuenta como toque efectivo las escrituras en el portapapeles (copiar resumen), el transform del mapa (zoom) y las acciones dentro de una misión (punto 7). «Añadir a mi calendario» no se elige: abre un enlace webcal en http que el navegador de la prueba no resuelve y deja la página sin responder a toques posteriores (semilla 137, diagnosticado con `page.evaluate`: la página sigue en su estado, pero el clic en «Ver misión» no llega al manejador). En https el enlace es un .ics (descarga, ya contada); el enlace .ics lo cubren `tests/hosting_ready` y `tests/closing_reminder_truth`. Queda como riesgo abierto: no se ha probado en un iPhone real.
- `tests/browser_days.test.js`: punto 9a (confirmar otro día) y 9b (repaso fallado con otro vencido, medido en el día +10 con `observar`: 20 clics hasta el cierre, máximo 20).

Cambios en la app que motivaron las semillas: zoom del mapa (botones deshabilitados en los límites), «No sé todavía» como interruptor, elección de lugar de misión, «Evaluar esta etapa» con campo vacío, «Guardar caso» deshabilitado sin campos obligatorios con el texto de lo que falta junto al campo, «Generar modelo del sistema» muestra que trabaja, oferta de misión bajo «Terminar», «Seguir con otro tema» deja el tema pendiente, y textos «reparación de reparación» sustituidos.
- Supervisión final de lote 4: `tests/daily_turn_callers.test.js` esperaba `chooseNext(goal,{reselect:true})` en `directOther`; ahora espera `continuePending(goal)` (el tema queda pendiente, no se reabre). Decisión: el cambio es del código, no de la regla.
- Supervisión final: `web/00-base.js` añade la clase `.field-hint` (texto de lo que falta junto a «Guardar caso»), para que `visual_theme` la encuentre con estilo.
- Simulador (`tools/serve_flow_demo.py`): responde el esquema de caso práctico (`CASE_SCHEMA`, `CASE_GRADE_SCHEMA`), para la semilla 206 del recorrido.

## Actualizar desde origin/main sin perder avance (lote 5b)

Fuente: `origin/main` (b587264). Generador: `tools/gen_main_fixtures.js`. Exporta main con `git archive` a un directorio temporal y carga **su** `app.js` en Node con las funciones que usan sus propias pruebas (`setClockForTests`, `setProfileForTests`, `setStoreForTests`, `createPendingRepairDiagnosis`, `retryRepairDiagnosis`, `createTrustAnchor`, `updateCoverage`, `openDirect`, `setDailyTarget`, `ensureDaily`, `dailyMark`, `streak`). Los eventos EVIDENCE y TEACHING_EXPOSURE se escriben con la forma que usan `tests/delayed_mastery.test.js` y `tests/repair_diagnosis_recovery.test.js`. Cada estado lo valida `validate_store` de main antes de escribirse; la salida de main queda en `validated_by_main`. Zona horaria fija: America/Mexico_City.

Estados (`tests/fixtures/main_b587264_*.json`; `store` es el store crudo, `local_storage` las claves de borrador de navegador):
- `a_reparacion`: fallo del problema padre, diagnóstico de prerrequisito y episodio de reparación abierto.
- `b_confirmacion`: tema suficiente por dimensión, dominio pendiente de confirmar otro día, con un ancla de producción de ayer.
- `c_ensenanza`: enseñanza directa abierta tras un fallo (`openDirect`).
- `d_sesion`: sesión de hoy a medias: repaso hecho, meta diaria 10, racha de 4 días (21 al 24 de diciembre, 3 respuestas de aprendizaje cada día) y borrador en texto plano en `ls-draft:<perfil>:<actividad>`.

Prueba: `tests/actualizar_backend.test.py` (en CI). Compara campo a campo la salida de `validate_store` de este worktree con `validated_by_main`: evidencia, repasos, cobertura, exposiciones de enseñanza, meta diaria y días de racha. Resultado: cero diferencias en los cuatro estados. La racha se recalcula con un espejo en Python de `isStudyAnswer` y umbral de 3 respuestas (no es la función JS); la prueba de navegador comprueba la racha que muestra la app.

Lo que no cubre: el recorrido en navegador (`tests/browser_actualizar.test.js`, lote 5b punto 3) y cualquier modelo real. Sin Gemini; el generador rechaza cualquier llamada de red.

Prueba de navegador: `tests/browser_actualizar.test.js` (lote 5b, punto 3, en CI tras `browser_walk`). Siembra cada fixture con las rutas de perfil del servidor (create, list, load, save) en el simulador `tools/serve_flow_demo.py` (base nueva fuera del repo), abre el perfil en Chromium a 390×844 y termina la actividad pendiente con las respuestas del simulador hasta `.session-close`. Falla con cualquier error de consola o de página, cualquier respuesta HTTP 400 o más, un aviso de guardado, o si el estado guardado pierde evidencia o repasos de main o cambia la meta diaria. No pulsa salidas («Dejar este tema por ahora», «Salir a Hoy», «Volver a aprender esta habilidad»).

Ajustes a los fixtures que vinieron de la primera ejecución (no son cambios de la app): (1) los nodos de la meta y sus lecciones llevan las cuatro preguntas por fase y el sondeo (`probe`), porque una meta real de main siempre los tiene; sin ellos la app mostraba «La actividad no está disponible porque sus datos están incompletos», que es lo correcto ante datos ausentes; (2) los identificadores de nodo son `n1`, `n2`, `n3`, que el simulador reconoce (`TOPIC_PAIR`, `PLACEMENT_BANK`); con `a`, `b`, `c` su respuesta de diagnóstico rechazaba el tema con un 400.

Resultado de la última ejecución: los cuatro estados llegan a «cierre alcanzado» sin errores de consola, con toda la evidencia y los repasos de main conservados. Lo que esta prueba no comprueba en pantalla: la racha y la meta diaria como texto visible, y la restauración visible del borrador de `d_sesion` (solo se comprueban en el estado guardado y en `actualizar_backend`).

## «Seguir con otro tema» en «Primero conviene» (lote 5b, punto 4)

Antes: en la enseñanza directa con prerrequisito no firme («Primero conviene: …», tras un apoyo fallado), «Seguir con otro tema» llamaba a `directOther` → `dailyTurn(continuePending)`. Si no quedaba otro tema, `continuePending` dejaba la pantalla en Hoy con «Seguimos con <el mismo tema>» y «Sin temas siguientes»: ni cierre ni tema nuevo. Ahora `directOther` consulta `selectTutorAction` (sin efectos) y, si el único tema que elegiría es el del apoyo, marca el tema como continuado (`CURRICULUM_CONTINUED`, sin EVIDENCE ni cobertura nueva) y va a `session_close`. Con otro tema pendiente, el comportamiento no cambia. El mismo botón de «Agotada la explicación» usa la misma función, así que también cierra cuando no queda otro tema.

`tests/seguir_otro_tema_primero.test.js` (Node, en CI): cuatro casos (prerrequisito con y sin otro tema; explicación agotada con y sin otro tema). Comprueba que no se crea evidencia, que el tema queda continuado y no reabierto, y que la pantalla de cierre (`.session-close`) aparece solo cuando no queda otro tema. Falla con el `app.js` anterior (verificado) y pasa con el cambio. Los tests relacionados (`daily_turn_callers`, `direct_teaching`, `teaching_ladder`, `lote2f_no_se`, `lote2f_cierre`, `visit_closure`, `session_close`, `stuck_exits`, `daily_next`, `teaching_before_plan`) y `browser_otro_tema` pasan.

Límite de tamaño: `web/40-ensenanza-repaso.js` queda en 40 459 bytes (límite 40 960).

## Lote 6, punto 1: browser_days en rojo (repaso fallado con otro vencido)

Causa comprobada: el paso «hasta el cierre» del recorrido 9b tenía dos rutas posibles según el estado de la visita. En la ruta buena se cuentan 20 toques (el toque 20 es «Seguir con otro tema», con el aviso «Por hoy llegamos al límite»). En la ruta mala se cuentan 23: después del toque 19 vuelve a aparecer la pregunta de repaso «En un lote nuevo…» (toques 20 y 21), aparece «Preparando evidencia adicional», y el bloque de aprendizaje pide sus respuestas completas con «Continuar la ruta con pendientes visibles» y «Seguir» de cierre de tema (toques 22 y 23). Es el mismo recorrido; cambia el estado previo del tema en la visita. Lo que no está demostrado todavía: qué registro concreto del perfil produce la repetición de la pregunta de repaso.

Medidas (recuento de clics del usuario desde la carga de la página, con el registro por clic del propio test):
- Local, sin carga: 10 de 10 ejecuciones con 20 toques.
- Con fuente DejaVu (FONTCONFIG) y dos procesos de CPU en segundo plano: 2 de 18 ejecuciones con 23 toques (la primera serie y la segunda); el resto, 20.
- El registro de cada clic (botón, pantalla y avisos de #status) y de las llamadas de repaso, enseñanza, evaluación y guardado queda en la salida del test cuando la medida falla.

Cambio de producto (decisión de producto del coordinador de la revisión; web/85 y web/87): después de una enseñanza, la sesión ya gastó su tiempo. Si hoy un repaso falló y pasó por enseñanza directa o reparación (un intento fallado con `pass=false` en `reviews[].history` desde el inicio de la sesión), el bloque «Siguiente paso de la ruta» termina con la primera respuesta calificada desde que empezó. UNKNOWN no cuenta. Si esa respuesta falla, su explicación va antes del cierre, porque la enseñanza abierta bloquea el plan. Sin enseñanza previa siguen siendo tres respuestas. Además, el «Repaso hecho» que solo tenía «Seguir» no se muestra si el plan de hoy tiene otro bloque pendiente; el repaso y su próxima fecha quedan en Hoy. No cambian evidencia, repasos ni cobertura.

Pruebas:
- `tests/learn_block_v1.test.js` (Node, en CI): con repaso fallado hoy, una respuesta calificada cierra el bloque con tema fresco y con respuestas anteriores del mismo tema; UNKNOWN no cuenta; sin fallo, tres respuestas. Comprobado: sin la regla nueva falla en el primer caso.
- `tests/browser_days.test.js`: el registro por clic se imprime siempre en el caso 9b. Tras el cambio, 9b mide 16 toques en la ejecución local. El estado previo malo no se fija a propósito: no se pudo reproducir el perfil exacto de la ruta de 23 toques, así que el margen se mide en el recorrido real bajo carga, no en un estado sembrado.

Límite: no se han validado Gemini real, Windows ni Safari.

## Lote 6, punto 14: acciones de CI con Node 24

`actions/checkout@v5` (runs.using node24, comprobado en su action.yml), `actions/setup-node@v5` (paso a Node 24 según sus notas de versión) y `actions/setup-python@v6` (paso a Node 24 según sus notas de versión). Se mantiene el fijado por etiqueta de versión que ya usaba el workflow. `node-version: 22.x` del entorno de pruebas no cambia.

## Segunda revisión, lote 6, servidor (C)

`tests/segunda_revision_servidor.test.py` (Python, en CI; sin navegador ni modelo real). Cubre:

- Punto 3: `criterio._CRITERION_PRIVATE` eliminado (nadie lo leía).
- Punto 4: entradas de lista con número, texto o booleano dan `ValueError` (400) en los sitios alcanzables; `help_used` de tipo incorrecto también; un `TypeError` interno da 500 genérico sin datos de la persona.
- Punto 5: enrutado y permiso con la ruta sin query string; el token del calendario no aparece en la terminal.
- Punto 6: código de más de 4000 caracteres se rechaza antes de cortarlo; no crea intento.
- Punto 9: la auditoría lee 24000 caracteres; un material más largo queda `checked='partial'`.
- Punto 11: tiempo máximo de lectura del socket de 30 s; una respuesta del modelo más lenta que el límite simulado no se corta; el guardado por HTTP exige `expected_revision`.
- Punto 12: debrief y cierre rechazan casos que contienen predicción, plan o reporte de una misión, sin llamar al modelo.
- Punto 13: un hijo que termina por señal devuelve `CRASHED`, no `TIMEOUT`.

## Cuota: llamadas devueltas y reinicio (lote 6, punto 2)

`learnscience/core.py` marca como devuelta (`refunded`) la llamada que el proveedor no respondió (red, tiempo o error del proveedor). La tabla `llm_calls` guarda esa marca en una columna nueva `refunded` (migración aditiva; las filas anteriores quedan con `refunded=0` y siguen contando como antes). `llm_calls_on` cuenta solo las no devueltas: una respuesta inválida del modelo (`ok=0`) sí gasta cuota. `core.calls_used_today()` lee el contador con `core.LOCK`; `rapida.calls_left()` lo usa, así que «Tengo prisa» ya no cuenta llamadas devueltas.

`tests/quota_persist_backend.test.py` (Python, en CI): llamadas devueltas que no cuentan tras reiniciar (simulado con una conexión nueva), respuesta inválida que sí cuenta, «Tengo prisa» con cuota intacta tras fallos, la lectura espera al candado y 24 hilos reales con éxitos y fallos a la vez (la cuenta final es exactamente los éxitos, también tras reiniciar). Se vieron fallar antes del cambio: 5 en lugar de 0 tras reiniciar y 26 en lugar de 30 para «Tengo prisa».

Ida y vuelta con SQLite: una base creada con 79672e8, abierta con el código nuevo (migra, sin pérdida, integridad ok) y de nuevo con 79672e8 (funciona). Límite de reversión: con el código anterior, las filas devueltas vuelven a contar, porque ese código no conoce la columna.

## Restaurar: perfil nulo y preguntas de metas ausentes (lote 6, punto 7)

`memory_store.restore`: un `profile` nulo o de otro tipo, o `preferences` que no sea diccionario, usa las preferencias por defecto (sin error interno, sin tocar nada antes de validar el respaldo). Ver la decisión de no borrar `placement_items` ni `excluded_items` en la parte de restauración de este documento: la actividad abierta del respaldo necesita su clave para calificarse y las preguntas reportadas deben seguir excluidas.

`tests/restore_hardening.test.py` (Python, en CI): siete casos (perfil nulo, perfil de otro tipo, preferencias válidas, preguntas rápidas de metas ausentes y presentes, respaldo sin metas, `placement_items` y `excluded_items` conservados, respaldo inválido sin cambios). Antes del cambio fallaron cuatro (dos errores internos y dos casos de preguntas rápidas).

Cambio de una aserción existente: `tests/brief_quick_backend.test.py` fijaba que restaurar sobre el mismo perfil conserva la reserva «Tengo prisa». Con el respaldo sin esa meta, la reserva ahora se borra, como decide este lote. Se cambió la aserción por esa regla y se añadió el caso en que el respaldo sí trae la meta (la reserva se conserva).

## «Tengo prisa»: recargas simultáneas (lote 6, punto 8)

`learnscience/rapida.py`: un candado por perfil y meta. Una recarga que encuentra el candado ocupado no llama al modelo y responde `skipped: 'en_curso'`. El cálculo de la reserva (ready, sin llamar, sin límite) ocurre también dentro del candado, así dos recargas no ven la misma reserva vacía. `memory_store.save_brief_items(..., limit=BRIEF_MAX)` cuenta las preguntas abiertas y solo inserta lo que cabe, en la misma transacción `BEGIN IMMEDIATE`.

`tests/brief_refill_concurrency.test.py` (Python, en CI): dos hilos reales con barrera y un modelo que tarda 0,4 s: una sola llamada al modelo; con dos abiertas, dos recargas no pasan de 12 (antes: 14 abiertas y dos llamadas); el guardado no supera el límite dentro de la transacción. Vistas fallar antes del cambio.

## Copias en segundo plano al guardar (lote 6, punto 10)

`backup.request_background` (llamado desde `DurableMemory.save` cuando la memoria tiene `auto_backup`, que activa `core.memory()`) arranca una copia si la última tiene más de 24 h. Comparte la marca de una sola copia en curso con el arranque (`_claim`/`_release`), así que no hay duplicados ni dos archivos temporales iguales.

`tests/backup_background.test.py` (Python, en CI): copia al guardar con copia vencida, sin copia si la última es reciente, ocho guardados seguidos sin duplicar, guardados en un hilo mientras la copia corre en otro (hay solape real: 13 a 70 guardados durante la copia en las ejecuciones probadas; el guardado más lento tardó unos 0,13 s con una base de 28 MB), arranque y guardado no a la vez, rotación, y memoria sin la marca no copia. Windows no se ha probado.

### Supervisión del lote 6
- Una copia fallida espera una hora antes de reintentar (`tests/backup_background.test.py`).
- El rechazo por texto repetido de una misión dice lo que pasa. Es una barrera contra copias textuales, no una garantía: la garantía es la marca de origen.
- «Tardó demasiado» y «se cerró de golpe» llegan a la pantalla (`run_error`).
- El envío de respuestas tiene su propio plazo (300 s) y la subida del cuerpo, 120 s; 30 s queda para el resto de la lectura.

### Ruta recorrida sin salida
- **Causa del rojo de `main` tras #85:** el día con práctica en el plan, si la práctica no se puede preparar y ya no queda tema por enseñar, la sesión pintaba «Por ahora recorrimos esta ruta» sin botones. En GitHub (UTC) ya era otro día y el simulador daba una práctica inválida; por eso en local no se veía.
- `routeDone` (web/85) sigue con el bloque pendiente o va al cierre. Además, cualquier pantalla de estudio que quede 1,5 s sin controles ni trabajo en curso ofrece «Seguir con la sesión». Nada de esto crea evidencia.
- `browser_callejones` falla con el `app.js` anterior. `browser_actualizar` prueba cada estado en día par e impar, sea cual sea la hora de la máquina, y si falla dice qué pantalla era.
- El simulador ya da un «Encuentra el error» válido.

## Caso práctico y misión en Hoy (`expert_today_v1`)

`node tests/expert_today.test.js` (reglas, y que no haya dos funciones con el mismo nombre en `web/`) y `node tests/browser_experto.test.js` (Chromium, 390×844, proveedor simulado): caso completo en dos días con recargas, sin proveedor y «Hoy no», y misión dentro de la sesión. No validado: Gemini real, Safari ni Windows.

## Artifact de Claude (`artifact_v1`)

`RUTA_PYODIDE=package node tests/browser_artifact.test.js` (motor: `npm pack pyodide@314.0.8`): primera apertura, meta nueva, dos dispositivos, guardado sin conexión, límite del plan y confirmaciones. Claude y la base de datos son simulados. No validado: Claude real ni iPhone.
