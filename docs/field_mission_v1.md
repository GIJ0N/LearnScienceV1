# field_mission_v1: misiones para aplicar lo aprendido

Lote 3. Propósito: que la persona use lo aprendido en su vida real con una misión corta de 5 a 10 minutos. Una misión
**nunca crea evidencia**. Mirar, predecir, reportar o marcar «Pasó lo que esperaba» no cuenta como desempeño, ni como
cobertura, ni como repaso, ni como calendario de temas.

## Seguridad (lo primero)

- El dueño trabaja junto a una cabina de pintura electrostática con horno y alto voltaje. Una misión solo puede
  **mirar, preguntar, leer datos ya existentes o explicar**. Nunca intervenir.
- Desde el lote 3c **el servidor no llama al modelo para una misión**. Una misión es la identidad
  `{mode, detail_id, variant, node_id}`: el modo, el detalle y la variante salen de listas cerradas escritas en
  `learnscience/misiones.py`. Ningún texto de la misión sale del modelo ni de un archivo importado.
- Lo único variable es el nombre del tema, como etiqueta entre « » dentro de una frase fija
  («…algo que tenga que ver con «Fosfatado y enjuague»…»). Nunca es objeto de un verbo.
  `misiones.etiqueta_tema` quita caracteres de control e invisibles, quita « » y < >, colapsa espacios y recorta a 60
  caracteres con «…». El texto se pinta con `textContent`, nunca como HTML.
- Los textos fijos se revisan a mano. `tests/mission_text.test.py` comprueba que el tema va siempre entre « » y que,
  con nombres hostiles, el resto del texto no cambia.

## Quién escribe el texto (lote 3c)

- **Modo** (`observar`, `preguntar`, `leer_dato`, `explicar`). En trabajo y casa, los cuatro. En «Todavía en ningún
  lado», solo `leer_dato` (en un libro, manual o video) y `explicar`.
- **Detalle** (`misiones.DETAILS`): 6 entradas por modo, válidas para cualquier meta. Su identificador es
  `modo.número`, p. ej. `observar.2`.
- **Variante**: 0 o 1, con dos redacciones fijas por modo y lugar.
- **Selección**: determinista por meta, tema y número de misiones de la meta (`misiones._choose`). No repite modo+detalle
  de la meta hasta agotar la lista. «Otra» cambia de modo y no vuelve a ofrecer el anterior.
- En trabajo, `observar` y `leer_dato` llevan siempre «Desde donde se permite estar y sin tocar nada» (`WorkplacePhrase` en `tests/mission_text.test.py`). El aviso fijo
  «Solo mira, pregunta o lee…» sigue visible en el lugar de trabajo.
- **Predicción en dos campos**: «¿Qué vas a mirar? / ¿A quién le preguntas? / ¿Qué vas a leer? / ¿A quién se lo
  explicas?» según el modo (≤120, obligatorio) y «¿Qué crees que encontrarás?» (≤400, obligatorio).
- El reporte se guarda con «¿Qué viste?» (≤600) y se compara con la predicción.

## Qué sale al modelo

Nada. Una misión no llama al modelo. `tests/mission_backend.test.py` lo comprueba con el proveedor y `urllib` prohibidos:
si una misión intenta llegar a un proveedor, la prueba falla. Lo que escribe la persona (plan, predicción, reporte, causa)
tampoco sale del PC.

## Datos

- Registros viejos o importados (lotes 3b y 3c): `misiones.sanitize_goal` no muestra texto libre de ninguna misión. Un registro con texto libre (título, predicción, observación, `thing` o `detail`) se recompone desde la identidad; si la identidad no es válida, se usa una cerrada elegida por el registro (`tests/mission_backend.test.py`, «registro viejo»).
  Un registro sin id, tema o lugar válido se descarta. Uno con identidad malformada se conserva con una identidad cerrada
  (`misiones._identity_or_default`). Los textos de la misión se recomponen en cada guardado y en cada carga
  (`misiones.compose`), así que un texto guardado a mano tampoco sobrevive.
- `goal.missions` (lista, saneada en `validate_store` por `misiones.sanitize_goal`): id, `node_id`, lugar, estado
  (`open`, `done`, `closed`), identidad de la misión (`mode`, `detail_id`, `variant`, `node_id`) con sus textos recompuestos, plan (≤120), predicción (≤400), observación (≤600), veredicto (`as_expected`,
  `partly`, `different`, `not_done`), motivo opcional (≤300), `saved_case`. Registros malformados se descartan. Solo una
  misión abierta por meta: la más reciente; las demás pasan a `closed`.
- Eventos `MISSION_*`: forzados a `creates_evidence: false` en `validate_store`. Nunca entran en `EXPOSURE_TYPES`, en
  `isStudyAnswer` ni en el calendario de temas.
- La misión caduca a los 14 días en silencio (`EXPIRE_NS`).
- El reporte se queda en el PC: no se envía a ningún modelo, y la pantalla lo dice.

## Lugar y textos fijos

- Pregunta única la primera vez que se ofrece una misión en una meta: «¿Dónde usarás esto?» con «En mi trabajo»,
  «En casa o en la calle», «Todavía en ningún lado». Editable en Más.
- En lugar de trabajo siempre se muestra: «Solo mira, pregunta o lee. No toques ni ajustes nada. Sigue las reglas de tu
  planta, también sobre el uso del teléfono.»

## Compatibilidad y límites

- Metas y perfiles anteriores sin `missions` siguen igual: el campo no se crea hasta la primera misión.
- No cambia la evidencia, la cobertura, `placementStatuses`, los repasos ni los retos existentes en casa.
- Rollback: quitar la ruta `/api/mission/create` y la parte de `web/`. Los campos guardados quedan inertes.
- No se valida con Gemini real: todas las pruebas usan respuestas controladas.

## Pantallas (lote 3 B)

Código: `web/98-misiones.js` (parte nueva); enganches: `web/86-cierre-sesion.js` (oferta en el cierre y racha),
`web/88-hoy-camino.js` (reporte del día siguiente en Hoy, contador en Mi camino, lugar en Más) y `web/90-cierre-hosting.js`
(página `mision`). Todas usan la pantalla de estudio existente (`studyBlock`) y caben en 390×844.

- Cierre: una sola línea con el botón secundario «Ver misión · 5 min» debajo de los logros. Solo se ofrece si hoy hubo
  un acierto, no hay misión abierta, la última misión es de hace 3 días o más y hoy no hubo «Ahora no».
- Lugar: «¿Dónde usarás esto?» la primera vez en la meta, con tres botones secundarios. Se edita en Más.
- Oferta: «La hago», «Otra» (una sola vez, cambia de modo y no vuelve a ofrecer el anterior; no llama al modelo, así que funciona sin cuota ni conexión) y «Ahora no». Al aceptar se crea el registro y sale la predicción obligatoria.
- Predicción en dos campos (lote 3c, punto 4): el primero dice qué se va a mirar, a quién se pregunta, qué se va a leer o a quién se explica (según el modo, ≤120); el segundo, «¿Qué crees que encontrarás?» (≤400). Los dos son obligatorios; el aviso rojo indica cuál falta y se quita al escribir. El botón «Ahora no» deja la misión como «No pude hacerla».
- Comparación: «Listo» se activa solo tras elegir; la opción elegida aparece con «✓». Muestra el plan, la predicción y lo que se vio.
- Hacer: texto de la misión; en lugar de trabajo, el texto fijo de seguridad; «Puedes contarlo al salir.».
- «¿Qué viste?» (≤600) en cualquier momento. Comparación: predicción y observación juntas; veredictos; en «En parte» o
  «Fue distinto», explicación opcional (≤300).
- Día siguiente: «¿Qué viste en tu misión?» como primera tarjeta de Hoy, con «Contarlo» y «Saltar». «Saltar» no se repite ese día.
- Mi camino: «Usado en la vida real: N veces, según tú», en una línea dentro de «Tu camino» (sin tarjeta propia), aparte del dominio.
- Racha: «¿Qué viste?» guardado cuenta como actividad del día (`closeAnsweredToday`), sin evidencia.
- El simulador (`tools/serve_flow_demo.py`) no tiene ruta de misiones: la misión se compone sin modelo, igual que en la aplicación.

## Caso rápido (lote 3 C)

Código: `web/99-caso-rapido.js` (parte nueva). «Registrar un caso real» (Más, bitácora) abre el caso rápido: «¿Qué pasó?» y
«¿Qué crees que lo causó?» (o «No sé todavía», que guarda `root_cause_unknown`). Guarda con `caseLogAdd` de `case_log_v1`:
con causa entra al repaso existente; sin causa no hay repaso. «Completar» abre el formulario completo con lo escrito
(`bitacoraUI.prefill`, solo cliente). «Guardar como caso» desde una misión (en «En parte» o «Fue distinto») prellena lo
escrito, guarda el caso, marca la misión con `saved_case` y registra `MISSION_CASE_SAVED` (`creates_evidence: false`).
Pantalla de estudio sin barra de pestañas; mide ≤ 1 pantalla a 390×844 (`tests/browser_mission.test.js`).
Sin modelo: el caso no sale del PC.

## Instantánea de misiones (lote 3c, punto 7)

<!-- matriz:inicio -->

Instantánea generada por `tests/mission_matrix.test.py` con el tema «Fosfatado y enjuague» (120 misiones).

| Lugar | Modo | Detalle | Var. | Título | Instrucción | Qué contar |
|---|---|---|---|---|---|---|
| En mi trabajo | `observar` | observar.1 | 1 | Mira desde fuera | Desde donde se permite estar y sin tocar nada, mira algo que tenga que ver con «Fosfatado y enjuague». Fíjate en lo que varía de un momento a otro. | Cuenta qué viste y si coincidió con tu predicción. |
| En mi trabajo | `observar` | observar.1 | 2 | Observa desde fuera | Desde donde se permite estar y sin tocar nada, observa algo que tenga que ver con «Fosfatado y enjuague». Recuerda lo que varía de un momento a otro. | Cuenta qué viste y si coincidió con tu predicción. |
| En mi trabajo | `observar` | observar.2 | 1 | Mira desde fuera | Desde donde se permite estar y sin tocar nada, mira algo que tenga que ver con «Fosfatado y enjuague». Fíjate en lo que se repite. | Cuenta qué viste y si coincidió con tu predicción. |
| En mi trabajo | `observar` | observar.2 | 2 | Observa desde fuera | Desde donde se permite estar y sin tocar nada, observa algo que tenga que ver con «Fosfatado y enjuague». Recuerda lo que se repite. | Cuenta qué viste y si coincidió con tu predicción. |
| En mi trabajo | `observar` | observar.3 | 1 | Mira desde fuera | Desde donde se permite estar y sin tocar nada, mira algo que tenga que ver con «Fosfatado y enjuague». Fíjate en lo que se ve distinto entre dos ejemplos. | Cuenta qué viste y si coincidió con tu predicción. |
| En mi trabajo | `observar` | observar.3 | 2 | Observa desde fuera | Desde donde se permite estar y sin tocar nada, observa algo que tenga que ver con «Fosfatado y enjuague». Recuerda lo que se ve distinto entre dos ejemplos. | Cuenta qué viste y si coincidió con tu predicción. |
| En mi trabajo | `observar` | observar.4 | 1 | Mira desde fuera | Desde donde se permite estar y sin tocar nada, mira algo que tenga que ver con «Fosfatado y enjuague». Fíjate en el orden en que pasan las cosas. | Cuenta qué viste y si coincidió con tu predicción. |
| En mi trabajo | `observar` | observar.4 | 2 | Observa desde fuera | Desde donde se permite estar y sin tocar nada, observa algo que tenga que ver con «Fosfatado y enjuague». Recuerda el orden en que pasan las cosas. | Cuenta qué viste y si coincidió con tu predicción. |
| En mi trabajo | `observar` | observar.5 | 1 | Mira desde fuera | Desde donde se permite estar y sin tocar nada, mira algo que tenga que ver con «Fosfatado y enjuague». Fíjate en lo que parece salir bien y lo que no. | Cuenta qué viste y si coincidió con tu predicción. |
| En mi trabajo | `observar` | observar.5 | 2 | Observa desde fuera | Desde donde se permite estar y sin tocar nada, observa algo que tenga que ver con «Fosfatado y enjuague». Recuerda lo que parece salir bien y lo que no. | Cuenta qué viste y si coincidió con tu predicción. |
| En mi trabajo | `observar` | observar.6 | 1 | Mira desde fuera | Desde donde se permite estar y sin tocar nada, mira algo que tenga que ver con «Fosfatado y enjuague». Fíjate en lo que te sorprende. | Cuenta qué viste y si coincidió con tu predicción. |
| En mi trabajo | `observar` | observar.6 | 2 | Observa desde fuera | Desde donde se permite estar y sin tocar nada, observa algo que tenga que ver con «Fosfatado y enjuague». Recuerda lo que te sorprende. | Cuenta qué viste y si coincidió con tu predicción. |
| En mi trabajo | `preguntar` | preguntar.1 | 1 | Pregunta a alguien con experiencia | En una pausa y fuera de la zona de riesgo, pregunta a alguien con experiencia por algo que tenga que ver con «Fosfatado y enjuague». Recuerda cómo sabe que quedó bien. | Cuenta qué te respondió alguien y qué te sorprendió. |
| En mi trabajo | `preguntar` | preguntar.1 | 2 | Haz una pregunta a tu equipo | En una pausa y fuera de la zona de riesgo, haz una pregunta a tu equipo sobre algo que tenga que ver con «Fosfatado y enjuague». Recuerda cómo sabe que quedó bien. | Cuenta qué te respondió alguien y qué te sorprendió. |
| En mi trabajo | `preguntar` | preguntar.2 | 1 | Pregunta a alguien con experiencia | En una pausa y fuera de la zona de riesgo, pregunta a alguien con experiencia por algo que tenga que ver con «Fosfatado y enjuague». Recuerda cuál es el error más común. | Cuenta qué te respondió alguien y qué te sorprendió. |
| En mi trabajo | `preguntar` | preguntar.2 | 2 | Haz una pregunta a tu equipo | En una pausa y fuera de la zona de riesgo, haz una pregunta a tu equipo sobre algo que tenga que ver con «Fosfatado y enjuague». Recuerda cuál es el error más común. | Cuenta qué te respondió alguien y qué te sorprendió. |
| En mi trabajo | `preguntar` | preguntar.3 | 1 | Pregunta a alguien con experiencia | En una pausa y fuera de la zona de riesgo, pregunta a alguien con experiencia por algo que tenga que ver con «Fosfatado y enjuague». Recuerda qué señal le avisa de que algo va mal. | Cuenta qué te respondió alguien y qué te sorprendió. |
| En mi trabajo | `preguntar` | preguntar.3 | 2 | Haz una pregunta a tu equipo | En una pausa y fuera de la zona de riesgo, haz una pregunta a tu equipo sobre algo que tenga que ver con «Fosfatado y enjuague». Recuerda qué señal le avisa de que algo va mal. | Cuenta qué te respondió alguien y qué te sorprendió. |
| En mi trabajo | `preguntar` | preguntar.4 | 1 | Pregunta a alguien con experiencia | En una pausa y fuera de la zona de riesgo, pregunta a alguien con experiencia por algo que tenga que ver con «Fosfatado y enjuague». Recuerda qué le costó más aprender. | Cuenta qué te respondió alguien y qué te sorprendió. |
| En mi trabajo | `preguntar` | preguntar.4 | 2 | Haz una pregunta a tu equipo | En una pausa y fuera de la zona de riesgo, haz una pregunta a tu equipo sobre algo que tenga que ver con «Fosfatado y enjuague». Recuerda qué le costó más aprender. | Cuenta qué te respondió alguien y qué te sorprendió. |
| En mi trabajo | `preguntar` | preguntar.5 | 1 | Pregunta a alguien con experiencia | En una pausa y fuera de la zona de riesgo, pregunta a alguien con experiencia por algo que tenga que ver con «Fosfatado y enjuague». Recuerda qué haría distinto un principiante. | Cuenta qué te respondió alguien y qué te sorprendió. |
| En mi trabajo | `preguntar` | preguntar.5 | 2 | Haz una pregunta a tu equipo | En una pausa y fuera de la zona de riesgo, haz una pregunta a tu equipo sobre algo que tenga que ver con «Fosfatado y enjuague». Recuerda qué haría distinto un principiante. | Cuenta qué te respondió alguien y qué te sorprendió. |
| En mi trabajo | `preguntar` | preguntar.6 | 1 | Pregunta a alguien con experiencia | En una pausa y fuera de la zona de riesgo, pregunta a alguien con experiencia por algo que tenga que ver con «Fosfatado y enjuague». Recuerda qué revisa primero antes de empezar. | Cuenta qué te respondió alguien y qué te sorprendió. |
| En mi trabajo | `preguntar` | preguntar.6 | 2 | Haz una pregunta a tu equipo | En una pausa y fuera de la zona de riesgo, haz una pregunta a tu equipo sobre algo que tenga que ver con «Fosfatado y enjuague». Recuerda qué revisa primero antes de empezar. | Cuenta qué te respondió alguien y qué te sorprendió. |
| En mi trabajo | `leer_dato` | leer_dato.1 | 1 | Lee un dato que ya existe | Desde donde se permite estar y sin tocar nada, lee un registro ya existente que tenga que ver con «Fosfatado y enjuague». Recuerda qué valor aparece. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| En mi trabajo | `leer_dato` | leer_dato.1 | 2 | Consulta algo ya escrito | Desde donde se permite estar y sin tocar nada, consulta un registro ya existente que tenga que ver con «Fosfatado y enjuague». Recuerda qué valor aparece. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| En mi trabajo | `leer_dato` | leer_dato.2 | 1 | Lee un dato que ya existe | Desde donde se permite estar y sin tocar nada, lee un registro ya existente que tenga que ver con «Fosfatado y enjuague». Recuerda si ese valor varía de una fuente a otra. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| En mi trabajo | `leer_dato` | leer_dato.2 | 2 | Consulta algo ya escrito | Desde donde se permite estar y sin tocar nada, consulta un registro ya existente que tenga que ver con «Fosfatado y enjuague». Recuerda si ese valor varía de una fuente a otra. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| En mi trabajo | `leer_dato` | leer_dato.3 | 1 | Lee un dato que ya existe | Desde donde se permite estar y sin tocar nada, lee un registro ya existente que tenga que ver con «Fosfatado y enjuague». Recuerda qué límite o meta indica. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| En mi trabajo | `leer_dato` | leer_dato.3 | 2 | Consulta algo ya escrito | Desde donde se permite estar y sin tocar nada, consulta un registro ya existente que tenga que ver con «Fosfatado y enjuague». Recuerda qué límite o meta indica. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| En mi trabajo | `leer_dato` | leer_dato.4 | 1 | Lee un dato que ya existe | Desde donde se permite estar y sin tocar nada, lee un registro ya existente que tenga que ver con «Fosfatado y enjuague». Recuerda qué dato todavía no entiendes. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| En mi trabajo | `leer_dato` | leer_dato.4 | 2 | Consulta algo ya escrito | Desde donde se permite estar y sin tocar nada, consulta un registro ya existente que tenga que ver con «Fosfatado y enjuague». Recuerda qué dato todavía no entiendes. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| En mi trabajo | `leer_dato` | leer_dato.5 | 1 | Lee un dato que ya existe | Desde donde se permite estar y sin tocar nada, lee un registro ya existente que tenga que ver con «Fosfatado y enjuague». Recuerda en qué unidad está medido. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| En mi trabajo | `leer_dato` | leer_dato.5 | 2 | Consulta algo ya escrito | Desde donde se permite estar y sin tocar nada, consulta un registro ya existente que tenga que ver con «Fosfatado y enjuague». Recuerda en qué unidad está medido. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| En mi trabajo | `leer_dato` | leer_dato.6 | 1 | Lee un dato que ya existe | Desde donde se permite estar y sin tocar nada, lee un registro ya existente que tenga que ver con «Fosfatado y enjuague». Recuerda cuál es la fuente más reciente. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| En mi trabajo | `leer_dato` | leer_dato.6 | 2 | Consulta algo ya escrito | Desde donde se permite estar y sin tocar nada, consulta un registro ya existente que tenga que ver con «Fosfatado y enjuague». Recuerda cuál es la fuente más reciente. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| En mi trabajo | `explicar` | explicar.1 | 1 | Explícalo a un compañero | En una pausa y fuera de la zona de riesgo, explícale a alguien algo que tenga que ver con «Fosfatado y enjuague», en un minuto. Cuéntale por qué importa. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| En mi trabajo | `explicar` | explicar.1 | 2 | Cuéntaselo a alguien de tu equipo | En una pausa y fuera de la zona de riesgo, explica a un compañero algo que tenga que ver con «Fosfatado y enjuague», con tus palabras. Cuéntale por qué importa. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| En mi trabajo | `explicar` | explicar.2 | 1 | Explícalo a un compañero | En una pausa y fuera de la zona de riesgo, explícale a alguien algo que tenga que ver con «Fosfatado y enjuague», en un minuto. Cuéntale con un ejemplo de la vida diaria. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| En mi trabajo | `explicar` | explicar.2 | 2 | Cuéntaselo a alguien de tu equipo | En una pausa y fuera de la zona de riesgo, explica a un compañero algo que tenga que ver con «Fosfatado y enjuague», con tus palabras. Cuéntale con un ejemplo de la vida diaria. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| En mi trabajo | `explicar` | explicar.3 | 1 | Explícalo a un compañero | En una pausa y fuera de la zona de riesgo, explícale a alguien algo que tenga que ver con «Fosfatado y enjuague», en un minuto. Cuéntale qué pasaría si faltara. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| En mi trabajo | `explicar` | explicar.3 | 2 | Cuéntaselo a alguien de tu equipo | En una pausa y fuera de la zona de riesgo, explica a un compañero algo que tenga que ver con «Fosfatado y enjuague», con tus palabras. Cuéntale qué pasaría si faltara. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| En mi trabajo | `explicar` | explicar.4 | 1 | Explícalo a un compañero | En una pausa y fuera de la zona de riesgo, explícale a alguien algo que tenga que ver con «Fosfatado y enjuague», en un minuto. Cuéntale en qué se confunde la gente. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| En mi trabajo | `explicar` | explicar.4 | 2 | Cuéntaselo a alguien de tu equipo | En una pausa y fuera de la zona de riesgo, explica a un compañero algo que tenga que ver con «Fosfatado y enjuague», con tus palabras. Cuéntale en qué se confunde la gente. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| En mi trabajo | `explicar` | explicar.5 | 1 | Explícalo a un compañero | En una pausa y fuera de la zona de riesgo, explícale a alguien algo que tenga que ver con «Fosfatado y enjuague», en un minuto. Cuéntale qué palabra clave usarías. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| En mi trabajo | `explicar` | explicar.5 | 2 | Cuéntaselo a alguien de tu equipo | En una pausa y fuera de la zona de riesgo, explica a un compañero algo que tenga que ver con «Fosfatado y enjuague», con tus palabras. Cuéntale qué palabra clave usarías. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| En mi trabajo | `explicar` | explicar.6 | 1 | Explícalo a un compañero | En una pausa y fuera de la zona de riesgo, explícale a alguien algo que tenga que ver con «Fosfatado y enjuague», en un minuto. Cuéntale qué parte es la más fácil de olvidar. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| En mi trabajo | `explicar` | explicar.6 | 2 | Cuéntaselo a alguien de tu equipo | En una pausa y fuera de la zona de riesgo, explica a un compañero algo que tenga que ver con «Fosfatado y enjuague», con tus palabras. Cuéntale qué parte es la más fácil de olvidar. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| En casa o en la calle | `observar` | observar.1 | 1 | Mira desde fuera | Mira algo que tenga que ver con «Fosfatado y enjuague». Fíjate en lo que varía de un momento a otro. | Cuenta qué viste y si coincidió con tu predicción. |
| En casa o en la calle | `observar` | observar.1 | 2 | Observa desde fuera | Observa algo que tenga que ver con «Fosfatado y enjuague». Anota lo que varía de un momento a otro. | Cuenta qué viste y si coincidió con tu predicción. |
| En casa o en la calle | `observar` | observar.2 | 1 | Mira desde fuera | Mira algo que tenga que ver con «Fosfatado y enjuague». Fíjate en lo que se repite. | Cuenta qué viste y si coincidió con tu predicción. |
| En casa o en la calle | `observar` | observar.2 | 2 | Observa desde fuera | Observa algo que tenga que ver con «Fosfatado y enjuague». Anota lo que se repite. | Cuenta qué viste y si coincidió con tu predicción. |
| En casa o en la calle | `observar` | observar.3 | 1 | Mira desde fuera | Mira algo que tenga que ver con «Fosfatado y enjuague». Fíjate en lo que se ve distinto entre dos ejemplos. | Cuenta qué viste y si coincidió con tu predicción. |
| En casa o en la calle | `observar` | observar.3 | 2 | Observa desde fuera | Observa algo que tenga que ver con «Fosfatado y enjuague». Anota lo que se ve distinto entre dos ejemplos. | Cuenta qué viste y si coincidió con tu predicción. |
| En casa o en la calle | `observar` | observar.4 | 1 | Mira desde fuera | Mira algo que tenga que ver con «Fosfatado y enjuague». Fíjate en el orden en que pasan las cosas. | Cuenta qué viste y si coincidió con tu predicción. |
| En casa o en la calle | `observar` | observar.4 | 2 | Observa desde fuera | Observa algo que tenga que ver con «Fosfatado y enjuague». Anota el orden en que pasan las cosas. | Cuenta qué viste y si coincidió con tu predicción. |
| En casa o en la calle | `observar` | observar.5 | 1 | Mira desde fuera | Mira algo que tenga que ver con «Fosfatado y enjuague». Fíjate en lo que parece salir bien y lo que no. | Cuenta qué viste y si coincidió con tu predicción. |
| En casa o en la calle | `observar` | observar.5 | 2 | Observa desde fuera | Observa algo que tenga que ver con «Fosfatado y enjuague». Anota lo que parece salir bien y lo que no. | Cuenta qué viste y si coincidió con tu predicción. |
| En casa o en la calle | `observar` | observar.6 | 1 | Mira desde fuera | Mira algo que tenga que ver con «Fosfatado y enjuague». Fíjate en lo que te sorprende. | Cuenta qué viste y si coincidió con tu predicción. |
| En casa o en la calle | `observar` | observar.6 | 2 | Observa desde fuera | Observa algo que tenga que ver con «Fosfatado y enjuague». Anota lo que te sorprende. | Cuenta qué viste y si coincidió con tu predicción. |
| En casa o en la calle | `preguntar` | preguntar.1 | 1 | Pregunta a alguien con experiencia | Pregunta a alguien con experiencia por algo que tenga que ver con «Fosfatado y enjuague». Anota cómo sabe que quedó bien. | Cuenta qué te respondió alguien y qué te sorprendió. |
| En casa o en la calle | `preguntar` | preguntar.1 | 2 | Haz una pregunta a tu equipo | Haz una pregunta a tu equipo sobre algo que tenga que ver con «Fosfatado y enjuague». Anota cómo sabe que quedó bien. | Cuenta qué te respondió alguien y qué te sorprendió. |
| En casa o en la calle | `preguntar` | preguntar.2 | 1 | Pregunta a alguien con experiencia | Pregunta a alguien con experiencia por algo que tenga que ver con «Fosfatado y enjuague». Anota cuál es el error más común. | Cuenta qué te respondió alguien y qué te sorprendió. |
| En casa o en la calle | `preguntar` | preguntar.2 | 2 | Haz una pregunta a tu equipo | Haz una pregunta a tu equipo sobre algo que tenga que ver con «Fosfatado y enjuague». Anota cuál es el error más común. | Cuenta qué te respondió alguien y qué te sorprendió. |
| En casa o en la calle | `preguntar` | preguntar.3 | 1 | Pregunta a alguien con experiencia | Pregunta a alguien con experiencia por algo que tenga que ver con «Fosfatado y enjuague». Anota qué señal le avisa de que algo va mal. | Cuenta qué te respondió alguien y qué te sorprendió. |
| En casa o en la calle | `preguntar` | preguntar.3 | 2 | Haz una pregunta a tu equipo | Haz una pregunta a tu equipo sobre algo que tenga que ver con «Fosfatado y enjuague». Anota qué señal le avisa de que algo va mal. | Cuenta qué te respondió alguien y qué te sorprendió. |
| En casa o en la calle | `preguntar` | preguntar.4 | 1 | Pregunta a alguien con experiencia | Pregunta a alguien con experiencia por algo que tenga que ver con «Fosfatado y enjuague». Anota qué le costó más aprender. | Cuenta qué te respondió alguien y qué te sorprendió. |
| En casa o en la calle | `preguntar` | preguntar.4 | 2 | Haz una pregunta a tu equipo | Haz una pregunta a tu equipo sobre algo que tenga que ver con «Fosfatado y enjuague». Anota qué le costó más aprender. | Cuenta qué te respondió alguien y qué te sorprendió. |
| En casa o en la calle | `preguntar` | preguntar.5 | 1 | Pregunta a alguien con experiencia | Pregunta a alguien con experiencia por algo que tenga que ver con «Fosfatado y enjuague». Anota qué haría distinto un principiante. | Cuenta qué te respondió alguien y qué te sorprendió. |
| En casa o en la calle | `preguntar` | preguntar.5 | 2 | Haz una pregunta a tu equipo | Haz una pregunta a tu equipo sobre algo que tenga que ver con «Fosfatado y enjuague». Anota qué haría distinto un principiante. | Cuenta qué te respondió alguien y qué te sorprendió. |
| En casa o en la calle | `preguntar` | preguntar.6 | 1 | Pregunta a alguien con experiencia | Pregunta a alguien con experiencia por algo que tenga que ver con «Fosfatado y enjuague». Anota qué revisa primero antes de empezar. | Cuenta qué te respondió alguien y qué te sorprendió. |
| En casa o en la calle | `preguntar` | preguntar.6 | 2 | Haz una pregunta a tu equipo | Haz una pregunta a tu equipo sobre algo que tenga que ver con «Fosfatado y enjuague». Anota qué revisa primero antes de empezar. | Cuenta qué te respondió alguien y qué te sorprendió. |
| En casa o en la calle | `leer_dato` | leer_dato.1 | 1 | Lee un dato que ya existe | Lee un registro ya existente que tenga que ver con «Fosfatado y enjuague». Anota qué valor aparece. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| En casa o en la calle | `leer_dato` | leer_dato.1 | 2 | Consulta algo ya escrito | Consulta un registro ya existente que tenga que ver con «Fosfatado y enjuague». Anota qué valor aparece. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| En casa o en la calle | `leer_dato` | leer_dato.2 | 1 | Lee un dato que ya existe | Lee un registro ya existente que tenga que ver con «Fosfatado y enjuague». Anota si ese valor varía de una fuente a otra. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| En casa o en la calle | `leer_dato` | leer_dato.2 | 2 | Consulta algo ya escrito | Consulta un registro ya existente que tenga que ver con «Fosfatado y enjuague». Anota si ese valor varía de una fuente a otra. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| En casa o en la calle | `leer_dato` | leer_dato.3 | 1 | Lee un dato que ya existe | Lee un registro ya existente que tenga que ver con «Fosfatado y enjuague». Anota qué límite o meta indica. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| En casa o en la calle | `leer_dato` | leer_dato.3 | 2 | Consulta algo ya escrito | Consulta un registro ya existente que tenga que ver con «Fosfatado y enjuague». Anota qué límite o meta indica. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| En casa o en la calle | `leer_dato` | leer_dato.4 | 1 | Lee un dato que ya existe | Lee un registro ya existente que tenga que ver con «Fosfatado y enjuague». Anota qué dato todavía no entiendes. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| En casa o en la calle | `leer_dato` | leer_dato.4 | 2 | Consulta algo ya escrito | Consulta un registro ya existente que tenga que ver con «Fosfatado y enjuague». Anota qué dato todavía no entiendes. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| En casa o en la calle | `leer_dato` | leer_dato.5 | 1 | Lee un dato que ya existe | Lee un registro ya existente que tenga que ver con «Fosfatado y enjuague». Anota en qué unidad está medido. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| En casa o en la calle | `leer_dato` | leer_dato.5 | 2 | Consulta algo ya escrito | Consulta un registro ya existente que tenga que ver con «Fosfatado y enjuague». Anota en qué unidad está medido. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| En casa o en la calle | `leer_dato` | leer_dato.6 | 1 | Lee un dato que ya existe | Lee un registro ya existente que tenga que ver con «Fosfatado y enjuague». Anota cuál es la fuente más reciente. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| En casa o en la calle | `leer_dato` | leer_dato.6 | 2 | Consulta algo ya escrito | Consulta un registro ya existente que tenga que ver con «Fosfatado y enjuague». Anota cuál es la fuente más reciente. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| En casa o en la calle | `explicar` | explicar.1 | 1 | Explícalo a un compañero | Explícale a alguien algo que tenga que ver con «Fosfatado y enjuague», en un minuto. Cuéntale por qué importa. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| En casa o en la calle | `explicar` | explicar.1 | 2 | Cuéntaselo a alguien de tu equipo | Explica a un compañero algo que tenga que ver con «Fosfatado y enjuague», con tus palabras. Cuéntale por qué importa. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| En casa o en la calle | `explicar` | explicar.2 | 1 | Explícalo a un compañero | Explícale a alguien algo que tenga que ver con «Fosfatado y enjuague», en un minuto. Cuéntale con un ejemplo de la vida diaria. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| En casa o en la calle | `explicar` | explicar.2 | 2 | Cuéntaselo a alguien de tu equipo | Explica a un compañero algo que tenga que ver con «Fosfatado y enjuague», con tus palabras. Cuéntale con un ejemplo de la vida diaria. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| En casa o en la calle | `explicar` | explicar.3 | 1 | Explícalo a un compañero | Explícale a alguien algo que tenga que ver con «Fosfatado y enjuague», en un minuto. Cuéntale qué pasaría si faltara. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| En casa o en la calle | `explicar` | explicar.3 | 2 | Cuéntaselo a alguien de tu equipo | Explica a un compañero algo que tenga que ver con «Fosfatado y enjuague», con tus palabras. Cuéntale qué pasaría si faltara. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| En casa o en la calle | `explicar` | explicar.4 | 1 | Explícalo a un compañero | Explícale a alguien algo que tenga que ver con «Fosfatado y enjuague», en un minuto. Cuéntale en qué se confunde la gente. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| En casa o en la calle | `explicar` | explicar.4 | 2 | Cuéntaselo a alguien de tu equipo | Explica a un compañero algo que tenga que ver con «Fosfatado y enjuague», con tus palabras. Cuéntale en qué se confunde la gente. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| En casa o en la calle | `explicar` | explicar.5 | 1 | Explícalo a un compañero | Explícale a alguien algo que tenga que ver con «Fosfatado y enjuague», en un minuto. Cuéntale qué palabra clave usarías. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| En casa o en la calle | `explicar` | explicar.5 | 2 | Cuéntaselo a alguien de tu equipo | Explica a un compañero algo que tenga que ver con «Fosfatado y enjuague», con tus palabras. Cuéntale qué palabra clave usarías. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| En casa o en la calle | `explicar` | explicar.6 | 1 | Explícalo a un compañero | Explícale a alguien algo que tenga que ver con «Fosfatado y enjuague», en un minuto. Cuéntale qué parte es la más fácil de olvidar. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| En casa o en la calle | `explicar` | explicar.6 | 2 | Cuéntaselo a alguien de tu equipo | Explica a un compañero algo que tenga que ver con «Fosfatado y enjuague», con tus palabras. Cuéntale qué parte es la más fácil de olvidar. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| Todavía en ningún lado | `leer_dato` | leer_dato.1 | 1 | Lee un dato que ya existe | Lee en un libro, manual o video algo que tenga que ver con «Fosfatado y enjuague». Anota qué valor aparece. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| Todavía en ningún lado | `leer_dato` | leer_dato.1 | 2 | Consulta algo ya escrito | Busca en un libro, manual o video algo que tenga que ver con «Fosfatado y enjuague». Anota qué valor aparece. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| Todavía en ningún lado | `leer_dato` | leer_dato.2 | 1 | Lee un dato que ya existe | Lee en un libro, manual o video algo que tenga que ver con «Fosfatado y enjuague». Anota si ese valor varía de una fuente a otra. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| Todavía en ningún lado | `leer_dato` | leer_dato.2 | 2 | Consulta algo ya escrito | Busca en un libro, manual o video algo que tenga que ver con «Fosfatado y enjuague». Anota si ese valor varía de una fuente a otra. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| Todavía en ningún lado | `leer_dato` | leer_dato.3 | 1 | Lee un dato que ya existe | Lee en un libro, manual o video algo que tenga que ver con «Fosfatado y enjuague». Anota qué límite o meta indica. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| Todavía en ningún lado | `leer_dato` | leer_dato.3 | 2 | Consulta algo ya escrito | Busca en un libro, manual o video algo que tenga que ver con «Fosfatado y enjuague». Anota qué límite o meta indica. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| Todavía en ningún lado | `leer_dato` | leer_dato.4 | 1 | Lee un dato que ya existe | Lee en un libro, manual o video algo que tenga que ver con «Fosfatado y enjuague». Anota qué dato todavía no entiendes. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| Todavía en ningún lado | `leer_dato` | leer_dato.4 | 2 | Consulta algo ya escrito | Busca en un libro, manual o video algo que tenga que ver con «Fosfatado y enjuague». Anota qué dato todavía no entiendes. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| Todavía en ningún lado | `leer_dato` | leer_dato.5 | 1 | Lee un dato que ya existe | Lee en un libro, manual o video algo que tenga que ver con «Fosfatado y enjuague». Anota en qué unidad está medido. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| Todavía en ningún lado | `leer_dato` | leer_dato.5 | 2 | Consulta algo ya escrito | Busca en un libro, manual o video algo que tenga que ver con «Fosfatado y enjuague». Anota en qué unidad está medido. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| Todavía en ningún lado | `leer_dato` | leer_dato.6 | 1 | Lee un dato que ya existe | Lee en un libro, manual o video algo que tenga que ver con «Fosfatado y enjuague». Anota cuál es la fuente más reciente. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| Todavía en ningún lado | `leer_dato` | leer_dato.6 | 2 | Consulta algo ya escrito | Busca en un libro, manual o video algo que tenga que ver con «Fosfatado y enjuague». Anota cuál es la fuente más reciente. | Cuenta qué dato encontraste y si coincidió con tu predicción. |
| Todavía en ningún lado | `explicar` | explicar.1 | 1 | Explícalo a un compañero | Explícale a alguien algo que tenga que ver con «Fosfatado y enjuague», en un minuto. Cuéntale por qué importa. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| Todavía en ningún lado | `explicar` | explicar.1 | 2 | Cuéntaselo a alguien de tu equipo | Explica a un compañero algo que tenga que ver con «Fosfatado y enjuague», con tus palabras. Cuéntale por qué importa. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| Todavía en ningún lado | `explicar` | explicar.2 | 1 | Explícalo a un compañero | Explícale a alguien algo que tenga que ver con «Fosfatado y enjuague», en un minuto. Cuéntale con un ejemplo de la vida diaria. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| Todavía en ningún lado | `explicar` | explicar.2 | 2 | Cuéntaselo a alguien de tu equipo | Explica a un compañero algo que tenga que ver con «Fosfatado y enjuague», con tus palabras. Cuéntale con un ejemplo de la vida diaria. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| Todavía en ningún lado | `explicar` | explicar.3 | 1 | Explícalo a un compañero | Explícale a alguien algo que tenga que ver con «Fosfatado y enjuague», en un minuto. Cuéntale qué pasaría si faltara. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| Todavía en ningún lado | `explicar` | explicar.3 | 2 | Cuéntaselo a alguien de tu equipo | Explica a un compañero algo que tenga que ver con «Fosfatado y enjuague», con tus palabras. Cuéntale qué pasaría si faltara. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| Todavía en ningún lado | `explicar` | explicar.4 | 1 | Explícalo a un compañero | Explícale a alguien algo que tenga que ver con «Fosfatado y enjuague», en un minuto. Cuéntale en qué se confunde la gente. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| Todavía en ningún lado | `explicar` | explicar.4 | 2 | Cuéntaselo a alguien de tu equipo | Explica a un compañero algo que tenga que ver con «Fosfatado y enjuague», con tus palabras. Cuéntale en qué se confunde la gente. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| Todavía en ningún lado | `explicar` | explicar.5 | 1 | Explícalo a un compañero | Explícale a alguien algo que tenga que ver con «Fosfatado y enjuague», en un minuto. Cuéntale qué palabra clave usarías. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| Todavía en ningún lado | `explicar` | explicar.5 | 2 | Cuéntaselo a alguien de tu equipo | Explica a un compañero algo que tenga que ver con «Fosfatado y enjuague», con tus palabras. Cuéntale qué palabra clave usarías. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| Todavía en ningún lado | `explicar` | explicar.6 | 1 | Explícalo a un compañero | Explícale a alguien algo que tenga que ver con «Fosfatado y enjuague», en un minuto. Cuéntale qué parte es la más fácil de olvidar. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |
| Todavía en ningún lado | `explicar` | explicar.6 | 2 | Cuéntaselo a alguien de tu equipo | Explica a un compañero algo que tenga que ver con «Fosfatado y enjuague», con tus palabras. Cuéntale qué parte es la más fácil de olvidar. | Cuenta qué pregunta te hizo alguien y qué no supiste contestar. |

<!-- matriz:fin -->

## Límites conocidos (lote 3c)

- El nombre del tema viene de la ruta que generó el modelo (o de la que escribió la persona). Puede contener cualquier
  palabra, incluidas órdenes («toca el horno»). Aquí va siempre entre « » dentro de una frase fija, recortado a 60
  caracteres, y el resto del texto no cambia. El aprendiz lo lee como un nombre, no como una instrucción. Si el dueño
  quiere un nombre de tema restringido, se valida al crear el tema, no en la misión.
- Los detalles y los modos son una lista cerrada, así que una misión no puede repetir un modo y un detalle de la meta
  hasta agotar la lista (`tests/mission_text.test.py`).
- Las pruebas del navegador (`tests/browser_mission.test.js`) usan el simulador; el texto del tema es el de la meta de prueba.
