# case_log_v1: mis casos reales y debrief guiado (D2a)

Base: informe «Aprendizaje eficiente por dominio», ingeniería. El debrief tras incidentes reales tiene d = 0,67 (Tannenbaum & Cerasoli 2013); con facilitador d = 0,75 frente a 0,25 sin él. La biblioteca de casos de la planta es lo que forma pericia; el modelo no puede ser la clave de casos reales. No se tocan los casos largos del modelo (`authentic_performance_v1`), los retos del mundo real (`real_world_challenges_v1`) ni la validación de mentor.

## Qué es

Una bitácora por meta de casos reales del aprendiz (incidentes, defectos, fallas, decisiones), con un debrief guiado por el tutor y un repaso espaciado del propio caso. Todo es formativo: el aprendiz escribió la clave, así que nada de esto crea `EVIDENCE`, `TRUST`, cobertura, ancla, `placementStatuses` ni cambia el calendario de temas.

Visible en todas las metas. Se destaca «Recomendado para tu tipo de tema» cuando `domain_profile` es `engineering`, `science` o `conceptual`.

## Dónde vive

- Metas: `goal.case_log` (lista, máximo 60 por meta). Cada caso lleva `debrief` (preguntas, respuestas, lecciones, `closed`) y `review` (calendario de repaso).
- Eventos en `goal.events`, todos con `version: 'case_log_v1'` y `creates_evidence: false`: `CASE_LOGGED`, `CASE_EDITED`, `CASE_DELETED`, `CASE_DEBRIEF_QUESTIONS`, `CASE_DEBRIEF_ANSWERED`, `CASE_DEBRIEF_CLOSED`, `CASE_REVIEWED` (con `result`: `lo_recorde`, `parcial` o `no`).
- No hay tabla nueva en SQLite. El campo vive en la meta, como `domain_profile`.

## A. Registrar un caso (cliente)

Formulario sin `innerHTML`. Obligatorios: título (≤120) y síntoma (≤1000). Opcionales con sus límites: contexto (≤600), qué esperaba (≤600), hipótesis (≤600), pruebas y resultado (≤1000), causa raíz (≤600, o casilla «No se encontró»), acción (≤600), qué haría distinto (≤600). Temas relacionados: hasta 5 nodos del mapa de la meta; un id que no existe se descarta.

Aviso fijo: «No escribas nombres de personas, clientes ni datos confidenciales. Tus casos se guardan solo en tu servidor.»

Editar pide el mismo formulario. Borrar exige confirmación (`caseLogDelete` rechaza sin `confirmed: true`).

## B. Debrief guiado

1. «Profundizar con el tutor» llama a `POST /api/case-log/debrief` con el caso, `goal_id` y `domain_profile`. El servidor valida perfil y meta (`comun._case_goal`) antes de llamar al modelo. Una sola llamada, esquema fijo (`DEBRIEF_SCHEMA`, de 2 a 3 elementos).
2. El texto del caso va entre `<<<` y `>>>` (`comun._as_data`) y el prompt dice que son datos, no instrucciones. Los delimitadores dentro del texto se quitan.
3. Validador (`validated_questions`): de 2 a 3 preguntas; ninguna vacía; máximo 200 caracteres; distintas entre sí; ninguna que contenga la causa raíz registrada (si tiene al menos 15 caracteres). Cualquier fallo, o cualquier error del proveedor, devuelve un mensaje en español: «No se pudo preparar el debrief; el caso queda guardado sin debrief.» El caso no se pierde y no se bloquea nada.
4. El aprendiz responde (opcional, máximo 600 cada una) y pulsa «Cerrar debrief». Segunda llamada: `POST /api/case-log/close` devuelve de 2 a 4 lecciones de máximo 160 caracteres (`validated_lessons`). El prompt exige usar SOLO lo escrito por el aprendiz, prohíbe inventar datos de la planta (cifras, equipos, nombres, causas) y pide marcar como «posible» toda causa que el aprendiz no confirmó.
5. Pauta del tema: se usa la fase `breve` de `dominios.py` (solo restricciones, sin ejemplos ni pistas), para que las preguntas no den la respuesta.

Cuota: cada llamada consume cuota como cualquier otra (`proveedor.gemini` → `_consume_quota`).

## C. Repaso espaciado del propio caso

- Un caso con causa raíz registrada entra en repaso a los 3, 10 y 30 días del registro (fecha local). Sin causa raíz, o con la casilla «No se encontró», no entra.
- Como máximo un repaso de caso por día local (se mira en los eventos `CASE_REVIEWED` del día).
- En la sesión diaria aparece como bloque «Repasa tu caso», antes del paso de la ruta. Muestra solo el síntoma y el contexto, pide la causa y qué revisar primero, y después muestra el registro original para comparar. El aprendiz se autoevalúa: «Lo recordé», «Parcial» o «No».
- «Lo recordé» y «Parcial» pasan al siguiente intervalo. «No» reprograma a +3 días. Tras tres repasos el caso se retira.
- El repaso no llama al modelo, así que cabe con cuota baja.

## D. Lista e índice

- «Mis casos» (desde el panel de la meta): lista por fecha, filtro de texto (título, síntoma, causa) y filtro por tema relacionado.
- En la vista de cada tema, «Casos relacionados: N» con enlace a la lista filtrada.
- La exportación y el respaldo ya incluyen `goal.case_log`, porque van con el store completo (`tests/case_log_backend.test.py` lo comprueba).

## Invariantes

- Un caso nunca crea evidencia, cobertura, `placementStatuses`, lecciones, sesión ni calendario de temas. `tests/case_log.test.js` compara antes y después de añadir, editar, repasar, debrief y cerrar, sobre cobertura, `placementStatuses`, evidencia, lecciones, sesión, `reviews` y eventos no `CASE_*`.
- El servidor fuerza `creates_evidence: false` en todo evento `CASE_*` al guardar (`validate_store` → `_sanitize_case_log`).
- Más de 60 casos activos en una meta se rechaza al guardar. Los archivados no cuentan para ese límite.
- Total duro de 200 casos por meta (archivados incluidos): al guardar, si sobran, se recortan los archivados más antiguos y se registra un evento `CASE_TRIMMED` con `removed`; los activos nunca se recortan.
- `node_ids` que no existen en la meta se descartan sin rechazar la meta.
- Textos recortados a sus longitudes al guardar.
- Un perfil o una meta ajenos se rechazan antes de cualquier llamada al modelo.

## Decisiones y límites

- Límite de 60 activos: al llegar a 60 la pantalla ofrece «Archivar casos antiguos» (archiva un lote de 10, los más antiguos por fecha de registro; evento `CASE_ARCHIVED`). Un archivado no cuenta para el límite, no entra en repaso y aparece en la sección «Archivados», donde se restaura (`CASE_RESTORED`) si hay hueco. El tamaño del lote (10) es decisión de implementación, no de la especificación.
- Plan diario: el repaso se añade siempre que esté vencido y no se haya hecho ya hoy. El texto de la especificación («solo si hay otras actividades o la sesión está vacía») se leyó como una condición que siempre se cumple, porque la ruta siempre añade su paso; queda por confirmar con el dueño.
- La respuesta del repaso («Parcial», «Lo recordé») no se guarda como texto: solo el resultado del evento.
- Los flujos paralelos (lección, reparación, criterios, repaso de reparación) no reciben nada de esta bitácora; quedan fuera de alcance.
- Las preguntas de debrief y las lecciones son texto del modelo que se muestra al aprendiz; no se validan como evidencia ni se guardan como verdad sobre la planta.

## Compatibilidad y rollback

- Datos existentes: compatibles. Sin `case_log`, la meta se trata como lista vacía.
- Rollback: revertir el commit deja los campos `case_log` y los eventos `CASE_*` como datos inofensivos (el código anterior los ignora).

## Pruebas

- `node tests/case_log.test.js` (cliente, sin red real; `fetch` se sustituye por respuestas fijas). Incluye las pantallas renderizadas con el DOM de prueba.
- `python tests/case_log_backend.test.py` (Gemini simulado, SQLite temporal).
- `tests/judge_model.test.py` registra las dos nuevas llamadas al modelo (`case_debrief`, `case_close`) en la clasificación de sitios de llamada.

Mutaciones verificadas (cada una hace fallar su prueba):

- que un caso cree `EVIDENCE` (cliente: aserción de invariante);
- quitar el delimitador del texto del aprendiz (servidor: `prompt` sin `<<<`);
- permitir dos repasos el mismo día (cliente: el segundo repaso se ofrece);
- aceptar una sola pregunta de debrief (servidor: validador).

Sin verificar: modelo real (Gemini) y el flujo de debrief con respuestas reales. Todas las pruebas usan respuestas controladas.
