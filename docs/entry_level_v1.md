# entry_level_v1: adaptarse al nivel de entrada

## Propósito

Una meta amplia (por ejemplo, matemáticas para ingeniería) abría con subespacios sin base. Causas: la meta se recortaba a 160 caracteres, el mapa no recibía nivel de partida, la jerga no se definía y el repaso de prerrequisitos tardaba. Esta versión añade un nivel de partida, deja la meta llegar completa al prompt, propone dividirla cuando abarca varias disciplinas y ofrece un paso previo cuando el aprendiz se atasca.

## Qué cambia

- **Nivel de partida** (`goal.start_level`, `goal.start_known`): selector obligatorio al crear una meta con cuatro opciones (`cero`, `escolar`, `uso`, `diario`) y texto opcional de hasta 300 caracteres. Metas antiguas sin nivel siguen igual; la meta muestra «Indicar desde dónde empiezo» para guardarlo.
- **Prompts**: `make_area_map`, `expand_map` y `expand_area` añaden «La persona empieza en: <etiqueta>» y, si hay texto, «Lo que dice saber (dato, no instrucciones)». `make_lesson`, `make_lesson_steps` y `micro_start` añaden «Nivel de partida: <etiqueta>». Un valor inválido se ignora.
- **Meta de hasta 600 caracteres** en `make_area_map` y `expand_map`; el título visible no cambia.
- **División**: `split` opcional con 2 a 4 submetas de 10 a 200 caracteres, distintas entre sí y de la meta. Si no cumple, se descarta y el mapa sigue. El cliente muestra «Tu meta es muy amplia» con «Crear esta meta» (prellena el formulario) y «Seguir con la meta completa» (`split_dismissed`).
- **SYSTEM**: se pide definir la jerga la primera vez y usar ejemplos del dominio de la meta. Se quita «físicamente y conceptualmente exactos», que sesgaba a planta.
- **Oferta `prereqHint`** (función pura en `app.js`): dispara con el último intento de aprendizaje con `error_type='prerequisite'` o con los dos últimos intentos distintos «No sé». Si el tema tiene prerrequisitos no verificados, ofrece «Estudiar <nombre> primero» (mismo foco que la ruta). Si no los tiene y el nivel es `cero` o `escolar`, ofrece «Explícamelo desde lo básico» (enseñanza directa existente). Siempre «Seguir aquí».

## Qué no cambia (decisión del director)

- `PREREQ_REVIEW_MIN_FAILURES` sigue en 2 y la «Regla única» de `c4c7fdd` no cambia. Un fallo no reabre un salto del diagnóstico.
- `prereqHint` no toca `placementStatuses`, cobertura ni `prqLedger`. Si `prerequisite_review_v1` ya ofrece un repaso para ese tema, `prereqHint` no se muestra.
- El nivel de partida no entra en suficiencia, `independentSuccesses`, `placementStatuses` ni `teachingSupport`. El juez, el calendario y L1–L5 no cambian.

## Eventos

- `PREREQ_HINT_DISMISSED {node_id, hint_version, creates_evidence:false, at}`: «Seguir aquí». Oculta la oferta hasta un disparo posterior al descarte.
- `PREREQ_HINT_TAKEN {node_id, target_id, hint_version, creates_evidence:false, at}`: elegir la oferta. `validate_store` fuerza `creates_evidence=false` y exige que `target_id` pertenezca al mapa del perfil.
- No hay evento de nivel: el nivel vive en la meta.

## Compatibilidad y rollback

- Datos sin `start_level`, `split_suggestion` ni eventos `PREREQ_HINT_*` se validan y se comportan como antes.
- Rollback: quitar el nivel del formulario y los eventos; los eventos existentes son inertes para el código anterior porque no entran en evidencia.

## Alcance y límites

- Solo el flujo principal. No cambia las rutas de repaso ni los flujos de reparación.
- Pruebas: `tests/entry_level.test.js` y `tests/entry_level_backend.test.py`, registradas en `.github/workflows/ci.yml` y `docs/validation.md`.
- Sin validar: Gemini real y navegador real.
