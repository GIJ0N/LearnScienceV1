# Arquitectura de LearnScienceV1 (estado observado: noviembre 2026, commit 36d9632)

Verifica contra el código si el repo avanzó; esto es un mapa, no la fuente de verdad.

## Archivos

| Archivo | Papel |
|---|---|
| `app_legacy.py` | Fachada (~7 KB): reenvía atributos al módulo dueño, registra su espacio de nombres en `core`, `--self-test` y `--set-password`. Arranque con `python app_legacy.py`. |
| `learnscience/servidor.py` | `ROUTES`, `Handler`, login, plantilla `HTML_TEMPLATE` y carga de `app.js` (desde la raíz del repo). |
| `learnscience/proveedor.py` | `gemini`, `judge_gemini`, `audit_gemini`, reintentos/llamadas a Gemini y Anthropic, `SYSTEM` y `audit_content`. |
| `learnscience/core.py` | Configuración y estado parcheable (`PROVIDER`, `MODEL`, `CONTENT_VERIFY`, límites), `memory()`, validación común, registro de fachadas (`register_facade`, `facade_patch`). |
| `learnscience/comun.py` | Helpers compartidos entre áreas (`clean_question`, `_as_data`, `_ordering_steps`, `_sources_prompt`, similitud, calificación numérica). |
| `learnscience/<area>.py` | Una área por módulo: `lecciones`, `reparacion`, `practica`, `diagnostico`, `ejemplos`, `autentico`, `casos`, `retos`, `mapa`, `fuentes`, `perfiles`, `criterio`. Cada uno referencia lo ajeno como `modulo.nombre`. |
| `web/NN-<area>.js` | Fuente editable del frontend, en partes ordenadas por área (ver «Partes de `web/`» abajo). Se editan estas partes y se reconstruye con `python tools/build_app_js.py`. |
| `app.js` | Resultado generado: concatenación exacta de `web/` en orden de nombre (sin cabeceras). Se lee del disco al arrancar y se inserta en el HTML servido (`tests/served_html_app_js.test.py`). Nunca se edita a mano; `tests/app_js_build.test.py` y `tools/build_app_js.py --check` lo verifican. |
| `memory_store.py` | `DurableMemory` (SQLite): perfiles, stores con revisión, intentos, imports, actividades/evaluaciones por criterio. `LocalDatabaseServerLock` impide dos servidores sobre la misma base. |
| `docs/` | Contratos por área (`evidence_policy_v1.md` es la regla de suficiencia), `learning_science.md` (fundamento), `validation.md` (comandos). |
| `tests/` | Python con SQLite temporal y proveedor controlado; Node para lógica de `app.js`. |
| `tools/` | Paridad, benchmark de criterios, semillas de demo, aceptación acotada. |

## Partes de `web/` (fuente del frontend)

`app.js` = concatenación de estas partes en orden de nombre. Los números de línea son del `app.js` de refactor_r3 (partido sin reordenar).

| Parte | Líneas originales | Contenido principal |
|---|---|---|
| `00-base.js` | 1–66 | Arranque, helpers comunes |
| `05-rich-math.js` | 67–184 | rich_content_v1: fórmulas LaTeX → MathML, segmentación de contenido |
| `07-explorar-expresiones.js` | 185–356 | Evaluador seguro de expresiones, «Explora la relación», predicciones |
| `10-evidencia-pistas.js` | 357–480 | evidence_policy, pistas graduadas, practice_difficulty, constantes de reparación |
| `20-entrada-prerrequisitos.js` | 481–620 | entry_level_v1 y prerequisite_review_v1 |
| `30-lecciones-pasos-ejemplos.js` | 621–854 | step_lessons, worked_examples, faded_examples |
| `40-ensenanza-repaso.js` | 855–1052 | direct_teaching, teaching_ladder, stuck_exits, práctica intercalada, adaptive_schedule |
| `50-practica-contraste.js` | 1053–1074 | contrast_interleave y composición de práctica |
| `55-produccion-retos.js` | 1075–1119 | local_production, teach_beto, real_world_challenges, sesión mixta |
| `60-panel-experto.js` | 1120–1235 | expert_panel, informe de uso, perfil de pericia |
| `65-casos-mentor.js` | 1236–1449 | authentic_performance: caso largo y validación de mentor |
| `70-mapa-plan-senales.js` | 1450–1697 | map_areas, study_plan, learner_signals |
| `75-transferencia.js` | 1698–1792 | transfer_probe_v1 |
| `78-registro-reparacion.js` | 1793–1930 | Registro de intentos (`prepareRecord`), episodios de reparación |
| `79-confirmacion.js` | 1931–1998 | Confirmación diferida y vistas de confirmación |
| `80-tutor-ruta.js` | 1999–2172 | Bucle externo del tutor y elección de actividad |
| `85-sesion-diaria.js` | 2173–2296 | daily_session_v1 y fuentes con respaldo |
| `87-motivacion.js` | 2297–2419 | motivation_v1 (racha, metas diarias) |
| `90-cierre-hosting.js` | 2420–2611 | topic_closure_v1 y hosting_ready_v1 |

Para cambiar un área, edita su parte y corre `python tools/build_app_js.py`. Si una parte pasa de su límite en `tools/check_size.py`, divide el área en otra parte nueva (nombre con número libre) antes de añadir código.

## Rutas (POST, JSON)

- Mapa: `/api/map` (`make_coverage_map`), `/api/map/update`
- Lección: `/api/lesson` (`make_lesson`, plantilla de 7 partes adaptada por `lesson_adaptation`: initial / repair / scaffold / consolidate)
- Evaluación: `/api/evaluate` (CORRECT / PARTIAL / MISCONCEPTION + `error_type` + pista mínima; "no sé" → UNKNOWN), `/api/confirmation`
- Repaso diferido: `/api/review`
- Microtutoría / reparación: `/api/micro/start`, `/api/micro/repair`, `/api/context/create|step|zoom|status`
- Criterios: `/api/criteria/activity`, `/api/criteria/evaluate` (opción múltiple con clave privada en servidor + explicación separada)
- Perfil: `/api/profiles/list`, `/api/profile/create|delete|load|save|preferences|history|import|export|restore`
- GET `/` (HTML), `/api/health`

`gemini(prompt, schema, max_tokens)` aplica límite diario local (`DAILY_CALL_LIMIT`), usa
`responseSchema` y lanza `ValueError` legible ante 429, timeout o salida incompleta.

## Flujo de evidencia

respuesta → evaluación del modelo (propuesta) → validación local del contrato → evento de
evidencia (`attempt_id`, `activity_id`, `node_id`, resultado, error, ayuda, independencia,
variante novedosa, dimensiones observadas, versiones) → suficiencia derivada →
`coverage.status`, dashboard, `verified()`, `nextNode()`.

`level` es solo navegación por etapas; no declara dominio.

## Tablas SQLite

`metadata`, `profiles`, `stores` (JSON con revisión, conflicto si la revisión es antigua),
`attempts`, `imports`, `criterion_activities`, `criterion_evaluations`.
