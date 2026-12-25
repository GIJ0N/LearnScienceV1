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
  Recompone cada una desde `{mode, thing, detail}` válidos con `compose_mission`; si no hay huecos válidos, usa la plantilla
  segura del perfil. Un registro sin id, tema o lugar válido se descarta; uno con misión malformada se conserva con la plantilla.
  Así también se corrige un texto guardado a mano: `validate_store` lo recompone en cada guardado y en cada carga.
- `goal.missions` (lista, saneada en `validate_store` por `misiones.sanitize_goal`): id, `node_id`, lugar, estado
  (`open`, `done`, `closed`), misión validada, plan (≤120), predicción (≤400), observación (≤600), veredicto (`as_expected`,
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
- El simulador (`tools/serve_flow_demo.py`) responde a `MISSION_SCHEMA` con misiones válidas alternadas para «Otra».

## Caso rápido (lote 3 C)

Código: `web/99-caso-rapido.js` (parte nueva). «Registrar un caso real» (Más, bitácora) abre el caso rápido: «¿Qué pasó?» y
«¿Qué crees que lo causó?» (o «No sé todavía», que guarda `root_cause_unknown`). Guarda con `caseLogAdd` de `case_log_v1`:
con causa entra al repaso existente; sin causa no hay repaso. «Completar» abre el formulario completo con lo escrito
(`bitacoraUI.prefill`, solo cliente). «Guardar como caso» desde una misión (en «En parte» o «Fue distinto») prellena lo
escrito, guarda el caso, marca la misión con `saved_case` y registra `MISSION_CASE_SAVED` (`creates_evidence: false`).
Pantalla de estudio sin barra de pestañas; mide ≤ 1 pantalla a 390×844 (`tests/browser_mission.test.js`).
Sin modelo: el caso no sale del PC.

## Instantánea de textos fijos (lote 3b, punto 3)

<!-- plantillas:inicio -->

Instantánea generada por `tests/mission_templates.test.py` con los huecos «las esquinas de la pieza» y «el espesor del polvo».

### Modo `observar` (7 min)

| Campo | Variante | Texto |
|---|---|---|
| title | 1 | Mira desde fuera |
| title | 2 | Observa desde fuera |
| title | 3 | Mira y anota |
| predict | 1 | ¿Qué crees que verás en las esquinas de la pieza? |
| predict | 2 | ¿Qué crees que pasará con el espesor del polvo? |
| observe | 1 | Desde donde se permite estar, mira las esquinas de la pieza. Fíjate en el espesor del polvo. No toques nada. |
| observe | 2 | Mira las esquinas de la pieza desde fuera. Anota el espesor del polvo. No toques nada. |
| report | 1 | Qué viste en las esquinas de la pieza y si coincidió con tu predicción. |
| report | 2 | Qué viste sobre el espesor del polvo y qué te sorprendió. |

### Modo `preguntar` (5 min)

| Campo | Variante | Texto |
|---|---|---|
| title | 1 | Pregunta a alguien con experiencia |
| title | 2 | Haz una pregunta a tu equipo |
| predict | 1 | ¿Qué crees que te dirá alguien sobre las esquinas de la pieza? |
| predict | 2 | ¿Qué respuesta esperas sobre el espesor del polvo? |
| observe | 1 | Pregunta a alguien con experiencia sobre las esquinas de la pieza: ¿qué revisa del espesor del polvo? |
| observe | 2 | Pregunta a tu equipo por las esquinas de la pieza. ¿Qué mira primero en el espesor del polvo? |
| report | 1 | Qué te respondió alguien sobre las esquinas de la pieza y qué te sorprendió. |
| report | 2 | Qué te dijo sobre el espesor del polvo y si coincidió con tu predicción. |

### Modo `leer_dato` (5 min)

| Campo | Variante | Texto |
|---|---|---|
| title | 1 | Lee un dato ya registrado |
| title | 2 | Consulta un registro existente |
| predict | 1 | ¿Qué crees que dirá el registro sobre el espesor del polvo? |
| predict | 2 | ¿Qué dato esperas encontrar sobre las esquinas de la pieza? |
| observe | 1 | Lee, sin tocar los controles, las esquinas de la pieza. Anota el espesor del polvo. |
| observe | 2 | Consulta en un registro ya existente las esquinas de la pieza. Anota el espesor del polvo. |
| report | 1 | Qué dato encontraste sobre el espesor del polvo y si coincidió con tu predicción. |
| report | 2 | Qué encontraste en el registro sobre las esquinas de la pieza. |

### Modo `explicar` (5 min)

| Campo | Variante | Texto |
|---|---|---|
| title | 1 | Explícalo a un compañero |
| title | 2 | Cuéntaselo a alguien de tu equipo |
| predict | 1 | ¿Qué parte de las esquinas de la pieza te costará más explicar? |
| predict | 2 | ¿Qué parte del espesor del polvo te costará más explicar? |
| observe | 1 | Explícale a alguien las esquinas de la pieza en un minuto. Cuéntale por qué importa el espesor del polvo. |
| observe | 2 | Explica a un compañero las esquinas de la pieza con tus palabras. Cuéntale qué pasa con el espesor del polvo. |
| report | 1 | Qué pregunta te hizo alguien sobre las esquinas de la pieza y qué no supiste contestar. |
| report | 2 | Qué parte del espesor del polvo te costó más explicar. |

<!-- plantillas:fin -->

## Límites conocidos (lote 3b)

- Un verbo sin enclítico, sin conector ni lugar de riesgo, y fuera de la lista de intervención, sí pasa el validador de
  huecos: «la pieza desbloquea», «el horno brinca», «el panel detén», «el polvo sacude» se aceptan como `thing` o `detail`.
  La defensa es estructural (artículo inicial, sin conectores, enclíticos ni gerundios), y los textos fijos siempre van
  con sus propios verbos. No se amplía la lista de verbos, por decisión del lote. Queda abierto: un filtro de categoría
  gramatical sería el siguiente paso si el dueño lo pide.
- Falsos rechazos documentados en `tests/mission_holes.test.py` y `tests/mission_adversarial.test.py`: «la hoja de cálculo»,
  «el bajo eléctrico», «la tasa de cierre», «la pronunciación de las vocales» y «el bucle del programa».
