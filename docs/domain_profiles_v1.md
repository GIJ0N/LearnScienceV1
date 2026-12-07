# domain_profiles_v1: tipo de tema por meta (D1)

Base: informe «Aprendizaje eficiente por dominio», sección «Recomendaciones priorizadas». D1 es la base; los verificadores por dominio (sandbox de código, vocabulario, registro de práctica motora, casos de planta) son lotes posteriores D2–D5.

## Propósito

Cada meta tiene un tipo de tema. El tipo cambia la **pauta de enseñanza** que recibe el modelo (cómo explicar, practicar y ordenar), no lo que cuenta como progreso.

## Perfiles (lista cerrada)

`math`, `science`, `engineering`, `code`, `language`, `motor`, `conceptual` y `general` (respaldo). Cualquier otro valor se trata como `general`.

## Qué se guarda

- Al crear la meta, `/api/map` devuelve `domain_profile` y `domain_secondary` dentro del mismo esquema de áreas (ninguna llamada nueva al modelo). El servidor valida ambos contra la lista. `domain_secondary` es un perfil opcional distinto del principal y de `general`; si no, es nulo.
- El cliente guarda `goal.domain_profile` y `goal.domain_secondary`, y muestra «Tipo de tema: …» con «Cambiar» en la vista de la meta.
- Cambiar el tipo añade `DOMAIN_PROFILE_SET` a `goal.events` con `version: domain_profiles_v1`, `profile`, `source` (`learner` o `model`) y `creates_evidence: false`. Un valor fuera de la lista se rechaza y no cambia nada.
- Metas antiguas: sin campo, se tratan como `general`. No se pregunta retroactivamente.

## Qué no cambia (invariante)

El perfil nunca debe cambiar evidencia, `independentSuccesses`, suficiencia, cobertura, `placementStatuses`, `teachingSupport`, lecciones, sesión ni calendario de repasos. El código que cambia el perfil solo escribe `goal.domain_profile` y un evento. La prueba `tests/domain_profiles.test.js` compara antes y después de cambiar el perfil `placementStatuses`, cobertura, número de eventos `EVIDENCE`, lecciones, sesión y los demás eventos. `independentSuccesses`, suficiencia, `teachingSupport` y calendario no están en esa comparación: se cubren solo por esa regla de código.

## Pautas de enseñanza (solo prompts)

Tabla `DOMAIN_TEACHING` en `learnscience/dominios.py`. Cada perfil añade una pauta con su etiqueta (`Pauta por tipo de tema (…): …`) a:

- `make_lesson` (lección, dentro de `target_instruction`);
- `make_lesson_steps` (pasos de la lección);
- `micro_start` (microtutoría);
- `make_worked_set` (ejemplo resuelto);
- `make_discrimination_items` (práctica intercalada, pauta breve);
- `make_production_item` (práctica de cálculo u orden, pauta breve);
- `expand_area` (orden de los temas al abrir un área, pauta breve; recibe el perfil detectado en `make_area_map` o el guardado en `expand_map`).

Dos fases de pauta. «Completa» (`DOMAIN_TEACHING`) va a lección, pasos, microtutoría y ejemplo resuelto, que pueden enseñar, dar ejemplos y pistas. «Breve» (`DOMAIN_BRIEF`) va a los ítems sin ayuda (práctica intercalada, práctica de cálculo u orden) y a la expansión de áreas: solo restricciones del ítem, sin ejemplos ni pistas.

`general` no añade nada. Los esquemas de salida no cambian. El texto del aprendiz entra como dato, pero no puede activar ni cambiar una pauta: el perfil solo sale de `domain_profile`, validado contra la lista.

El cliente envía `domain_profile` solo en `DOMAIN_ROUTES` (las siete rutas anteriores), tomado de la meta guardada (`withDomainProfile`). No se envía en otras rutas.

## Qué puede comprobar la app (honestidad)

Tabla `DOMAIN_VERIFY` del cliente (`web/22-dominio-meta.js`). Para `motor` (ejecución física), `language` (escucha, habla y pronunciación) y `conceptual` (conducta en situaciones reales), la tarjeta de la meta muestra: «La app no puede comprobar: … Esto se queda como autoevaluación.». Es solo una etiqueta: no cambia el cálculo de cobertura ni de evidencia en D1.

## Alcance y límites

- Solo D1: pautas de prompt, etiqueta y el evento de cambio.
- Los demás flujos (panel experto, casos, retos, repaso de reparación) no reciben la pauta todavía. Quedan fuera de alcance de D1.
- La tabla `DOMAIN_VERIFY` no aparece en el informe ni en la vista de tema individual; solo en la tarjeta de la meta.
- No hay persistencia nueva en SQLite. El campo vive en la meta, igual que `start_level`. Metas nuevas con perfil se guardan con el resto de la meta; el servidor no valida el campo al guardar.
- Sin modelo real: todas las pruebas usan Gemini simulado.

## Compatibilidad y rollback

- Datos existentes: compatibles. Sin campo equivale a `general`, que no añade pauta.
- Rollback: revertir el commit deja las metas con campos extra inofensivos (el código antiguo los ignora).

## Pruebas

- `node tests/domain_profiles.test.js` (cliente, sin red).
- `python tests/domain_profiles_backend.test.py` (Gemini simulado, SQLite temporal).
- Mutaciones verificadas (cada una debe hacer fallar el test): quitar la pauta de `code` (backend: 9 fallos); aceptar cualquier texto como perfil (backend: 2 fallos); que el cambio de perfil ponga cobertura en `MASTERED` (cliente: aserción de invariante); quitar `withDomainProfile` de `api()` (cliente: body de `/api/lesson`); creación de meta sin el perfil de `/api/map` y tarjeta quitada del panel (cliente: comprobaciones estructurales sobre `app.js`, no de comportamiento: ninguna prueba ejecuta la creación de meta del DOM).
