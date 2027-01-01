# Avanzar más rápido (`fast_track_v1`)

## Propósito
Que quien ya sabe parte de la meta no la recorra tema por tema, y que se pueda estudiar más en un día. Solo cliente (`web/84-avanzar-rapido.js`): no hay rutas ni tablas nuevas, y **no cambia la política de evidencia**.

## 1. Prueba por área
- El diagnóstico de `placement_v1` con `goal.placement.area_id`: pregunta, limita y resume solo los temas de esa área. Sin `area_id` funciona igual que antes.
- «Comprobar qué ya sé: …» en Mi camino. En un área sin abrir, «Ya la conozco: abrir y comprobar» la abre primero.
- Al estrenar un área (no la primera), Hoy lo ofrece una sola vez (`goal.area_probe_seen`).
- Los prerrequisitos de otra área deducidos como sabidos también se saltan, como en el diagnóstico inicial, y quedan con repaso programado.
- Se puede dejar desde la primera pregunta. Quien eligió empezar desde el principio lo conserva (`placement.from_start`).
- Repetir la prueba (por área o de toda la meta): los temas ya saltados no se vuelven a preguntar (`placement.placed_nodes`, estado `placed`), salvo que falle algo en lo que se apoyan.
- Solo lo que se preguntó y se falló deja de estar saltado: `PLACEMENT_SKIP_REVOKED` anula los saltos y continuaciones anteriores de ese tema (no se borran) y retira su repaso si nunca se usó. Si la prueba termina sin preguntar un tema saltado, sigue saltado y con su repaso, aunque se haya fallado algo en lo que se apoya. El resumen y la ruta dicen lo mismo.
- Ubicar no es dominio: crea `PLACEMENT_SKIP`, nunca cobertura.

## 2. «Ponme a prueba»
- Una comprobación con `purpose:'test'`, sin lección previa. Máximo 6 preguntas por prueba (las demás comprobaciones siguen en 3).
- Evidencia normal e independiente: dos aciertos por dimensión y, tras dos respuestas abiertas, el problema escrito que ya exige `open_answer_trust_v1`. Se intenta una vez por prueba.
- Cualquier fallo, «No sé» o problema escrito fallado lleva a la lección del mismo tema; no abre una reparación larga.
- Superada = evidencia suficiente; sigue faltando el acierto de otro día. Si el tema no admite problema escrito, termina «por confirmar».
- Se puede dejar en cualquier momento, también si la pregunta no llega; el tema queda como estaba. Sin ningún acierto, al terminar lleva a la lección.
- Está en la pregunta inicial de un tema, en «⋯» durante la lección y en Mi camino para temas sin estudiar.
- Eventos: `QUICK_TEST_STARTED`, `QUICK_TEST_ENDED` (`passed`, `pending`, `teach`, `left`). No son evidencia.

## 3. Sesión intensiva
- «Intensivo · unos 20 min» en Hoy, solo si no hay un plan a medias. Vale para ese día (`goal.daily.intensive`).
- Hasta 4 repasos vencidos, práctica variada y de cálculo si hay (todos los días) y dos temas. Con poca cuota: un tema y sin práctica.
- Acertar la pregunta inicial de un tema lleva a «Ponme a prueba» en vez de a la lección.
- Suele gastar unas 40 llamadas; con menos de 40 restantes, Hoy lo avisa (la cuenta se vuelve a pedir al volver a Hoy, como mucho cada minuto). El límite propio es `DAILY_CALL_LIMIT` (30 por defecto).

## Reversión
El código anterior ignora los campos y eventos nuevos. Una prueba a medias se vería como una comprobación normal.

## Pruebas
`tests/fast_track.test.js` y `tests/browser_avanzar.test.js`. Proveedor simulado.
