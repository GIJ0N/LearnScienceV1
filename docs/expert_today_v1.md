# Caso práctico y misión en Hoy (`expert_today_v1`)

## Propósito
Quien solo sigue «Hoy» también debe aplicar lo aprendido. El caso práctico (`authentic_performance_v1`) y la misión (`field_mission_v1`) entran solos en la sesión cuando un área va avanzada. Esta capa decide **cuándo**; cada actividad conserva su contrato. Código: `web/83-experto-hoy.js`. Sin rutas nuevas de servidor.

## Área avanzada
Área abierta, con 3 temas o más, y al menos el 70 % avanzados (3 de 4, 4 de 5). Un tema está avanzado si tiene evidencia suficiente (`settled`), si lo ubicó el diagnóstico, o si se dejó por confirmar y su última respuesta propia fue un acierto. Dejar un tema sin haber acertado no cuenta. Es una regla de programación, no de dominio. Una meta sin áreas se trata como una sola.

## Caso (`case_stage`)
- Una etapa cada 3 días (en intensiva, cada día). Con 3 y no con 2, el caso no cae siempre en los días de práctica variada ni en los de misión.
- Ocupa la sesión corta: como máximo un repaso y la etapa.
- Con dos repasos vencidos espera; a los 5 días de la última etapa (o de haber un área avanzada, si aún no hubo ninguna) entra y deja uno de los repasos para después.
- Un caso por área. Terminado, abandonado, o hecho por cuenta propia con 2 o más de sus temas: no se vuelve a programar. En «Más» se pueden pedir otros.
- Un repaso de la bitácora (`case_review`) del día va antes que la etapa y la misión.
- No entra con poca cuota ni con una reparación abierta. Necesita 3 temas con respuestas propias, 2 de ellos del área.
- Ofrecer la etapa cuenta como turno aunque se salte o se salga de la pantalla: al día siguiente hay tema nuevo.
- «Hoy no; seguir con la ruta» lo aparta 3 días, devuelve el repaso que se había dejado fuera y sigue con un tema, también sin proveedor. Si el caso ya se cerró o no se pudo leer, la salida es «Seguir con la ruta».
- Un caso pedido en «Más» entra en Hoy solo cuando haya un área avanzada.
- «Más → Caso práctico» abre los casos anteriores aunque hoy toque una etapa.

## Misión (`mission`)
Como mucho una por semana, en días impares (los pares son de práctica variada); si lleva 10 días esperando, entra cualquier día y antes que el caso. Va sobre un tema del área y de preferencia sin misión previa. No usa el modelo, así que entra también con poca cuota. Conserva el tema del día. No se ofrece con otra abierta; «Ahora no», saltarla o no responderla la aparta una semana.

## Estado y eventos
- `goal.area_cases[] = {area_id, case_id, at}`, `goal.expert_since` (desde cuándo espera), `goal.expert_snooze`, `goal.expert_offered = {case_stage, mission}` (última vez que entró en un plan).
- Eventos `EXPERT_STAGE_DONE` y `EXPERT_STAGE_SNOOZED`, con `creates_evidence:false`.

## Evidencia
Ninguna nueva y ninguna regla cambiada. La etapa sigue creando la suya al calificarse; con ayuda declarada o «No sé» no crea, y el cierre dice solo que se avanzó en el caso.

## Límites
- Un fallo en el caso no abre una reparación; baja la cuenta de avance de ese tema.
- Calidad de los casos con Gemini real: sin validar.

## Reversión
El código anterior ignora los campos y eventos. Un plan de hoy con `case_stage` o `mission` se salta al no reconocerse; al día siguiente se rehace.

## Pruebas
`tests/expert_today.test.js` y `tests/browser_experto.test.js`.
