# code_practice_v1: práctica de programación verificada (D3)

Base: informe por dominio, programación: leer y trazar antes de escribir; Parsons; calificar ejecutando tests en el servidor, nunca
con la ejecución de código del modelo ni con su opinión. Solo Python en esta versión.

## Seguridad

- La ejecución está **apagada por defecto**. Se activa con `LEARNSCIENCE_CODE_RUN=1` al arrancar el servidor. Sin ella, la tarjeta
  «Practicar código» no se ofrece: solo aparece el aviso de cómo activarla. Las rutas responden `CODE_RUN_DISABLED` antes de llamar al
  modelo. Ruta de estado: `POST /api/code/status` → `{enabled}`.
- `learnscience/sandbox.py` aplica una lista blanca de AST a **todo** código antes de ejecutarlo (del modelo o del aprendiz). Prohibido:
  `import`, atributos con `_`, `global/nonlocal`, `class`, `try/with/raise`, `yield/async`, `eval/exec/open/compile/getattr/setattr/__import__/input`
  y decoradores. Cada rechazo dice qué construcción no está permitida.
- Ejecución en subproceso `python -I -S` con código preparado por stdin, tiempo límite de 2 s, límite de CPU de 2 s, memoria de 256 MB,
  salida de 10 KB como máximo (el resto se recorta), directorio temporal vacío como cwd y sin `shell=True`. Los builtins del programa son
  solo la lista permitida.
- **Entorno del hijo**: vacío en POSIX. En Windows, solo `SYSTEMROOT` (Python no arranca sin él). Nunca el entorno del padre: una
  prueba espía el `env` real que recibe el proceso.
- **Fallo cerrado de memoria**. Si el límite no se puede establecer, no se ejecuta nada y el aprendiz recibe
  «No se pudo limitar la memoria; la ejecución de código está desactivada.»:
  - POSIX: el hijo fija `RLIMIT_CPU` y `RLIMIT_AS` antes de leer el código. Si `setrlimit` falla, responde `NO_MEMORY_LIMIT` y
    sale sin ejecutar. Sin `except` silencioso.
  - Windows: el padre crea un **Job Object** (`CreateJobObjectW`), fija `JOB_OBJECT_LIMIT_PROCESS_MEMORY` de 256 MB y
    `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`, y asigna el hijo **antes** de enviarle el código (el hijo espera su entrada). Cualquier fallo
    de creación, configuración o asignación lanza el error y mata el proceso. Cierra el job al terminar.
- Un programa que falla o se corta no produce error en el servidor: devuelve `ok:false` con `TIMEOUT`, `RUNTIME` o `OUTPUT_TOO_LARGE`.

## Determinismo

La salida de un programa puede depender del orden de un conjunto de cadenas (semilla de hash distinta en cada proceso). Por eso:

- **Predecir**: el fragmento se ejecuta dos veces; si la salida o el estado difieren, se descarta.
- **Referencia y casos** (Parsons y escribir): los casos se ejecutan dos veces; si los resultados difieren, se descarta la propuesta.
- La corrección del aprendiz no se repite: se compara con la clave ya fijada.

## Igualdad con tipo

Los resultados se comparan con tipo: `True` no equivale a `1`, ni `1` a `True`. Los números casan por valor (`2.0` = `2`).

## Actividades

Las tres usan `POST /api/code/item` para generar y `POST /api/code/check` para corregir. Las claves nunca salen del servidor.

1. **Predecir la salida** (`predict`). El modelo propone un fragmento de hasta 25 líneas. El servidor lo pasa por la lista blanca y lo
   **ejecuta** dos veces: la clave es la salida real, no la que diga el modelo. El aprendiz escribe la salida en un área de varias líneas;
   la comparación normaliza espacios finales y saltos sobrantes.
2. **Parsons** (`parsons`). El modelo propone una solución de 4 a 10 líneas y de 2 a 3 casos numéricos. El servidor ejecuta la solución
   y descarta los casos que no coinciden; si quedan menos de dos, la actividad se descarta. Las líneas se publican barajadas, sin sangría.
   El aprendiz ordena y elige la sangría (0 a 3). Se califica **ejecutando** su orden contra los casos: cualquier orden que pase cuenta.
3. **Escribir la función** (`write`). Mismo origen que Parsons, con 4 a 6 casos numéricos verificados contra la referencia. Dos casos son
   visibles; el resto son ocultos y **nunca se publican**: la retroalimentación solo dice cuántos hay. El editor es de texto simple con
   fuente monoespaciada; en móvil, «⇥» y «⇤» añaden o quitan cuatro espacios.

Todas tienen «No sé» (`UNKNOWN`, sin ejecución). **Esta versión no da pistas.** `help_used` se acepta en la ruta y anula la evidencia.

## Evidencia

- Solo `write`, con `status` `CORRECT`, sin ayuda (`help_used` 0), en el **primer** intento del ítem, con todos los casos pasando y con
  al menos 4 casos (`code_cases`), el servidor marca `evidence_eligible:true`. El cliente crea `EVIDENCE` por el registro existente
  (`prepareRecord` + `commitRecord`), con `evaluator_trust:'deterministic'`, `evaluator_version:'code-tests-v1'`,
  `production_kind:'code_tests'` y `code_cases`.
- Cada ítem tiene su propio enunciado y `activity_id` (`code-<item_id>`): dos ítems distintos cuentan como dos éxitos, aunque el texto
  del enunciado sea el mismo.
- `predict` y `parsons` registran el resultado (correcto o no) pero **no crean evidencia de dominio** en esta versión.
- Los reintentos (otro `attempt_id` sobre el mismo ítem) se corrigen y se muestran, pero no crean evidencia ni cambian el primer
  resultado (`first_per_item`). `UNKNOWN` nunca suma.
- `attempt_id` idempotente: la misma respuesta devuelve el mismo resultado; otra distinta, `PLACEMENT_ATTEMPT_CONFLICT`. En la pantalla,
  el `attempt_id` se crea una vez por ítem y no cambia en cada render.
- Aislamiento por perfil: un ítem de otro perfil o de otra meta se rechaza.

## Confirmación diferida (decisión del director, delayed_mastery_v1)

`writtenDeterministic` (en `web/70-mapa-plan-senales.js`) confirma lo diferido también con la evidencia de código: evaluador
`code-tests-v1`, `production_kind` `code_tests`, `code_cases` de 4 o más, y confianza `deterministic`. Con esa regla, un acierto de
escritura por la mañana y otro al día siguiente (8 h o más desde la última exposición) confirma el dominio. Las predicciones y las
ordenaciones **nunca** confirman. Una evidencia con otro evaluador, con confianza de modelo o con menos de 4 casos no confirma. El
ancla de confianza (`createTrustAnchor`) no cambia.

## Código

- `learnscience/sandbox.py`: lista blanca, ejecución, límites, entorno y Job Object.
- `learnscience/codigo.py`: generación, validación, determinismo, calificación y registro (`save_placement_items` / `record_placement_answer`).
- `web/97-codigo.js`: tarjeta y pantalla («Practicar código» en el panel del tema), editor, Parsons y evidencia.
- Rutas en `learnscience/servidor.py`: `/api/code/status`, `/api/code/item`, `/api/code/check`.

## Pruebas

- `node tests/code_practice.test.js`: comparación de salida, orden de Parsons con sangría válida, sangría del editor, evidencia, predicción
  con área multilínea, intento estable por ítem, texto sin pistas, tarjeta condicionada al estado, sin `innerHTML`.
- `node tests/code_delayed.test.js`: regla de escritura determinista; confirmación diferida con código (otro día, mismo día, ayuda,
  menos de 4 casos, otro evaluador, predicción); dos ítems distintos cuentan como dos.
- `python tests/code_practice_sandbox.test.py`: apagado por defecto; cada construcción prohibida se rechaza; `while True` se corta; salida
  enorme se recorta; `a = "a" * 10 ** 9` agota la memoria (POSIX); el hijo recibe el entorno mínimo y nunca el del padre; entorno de
  Windows solo con `SYSTEMROOT` (simulado); el Job Object tiene el límite de memoria y el cierre; cualquier fallo del Job Object o un
  límite que no se puede fijar falla cerrado (simulado).
- `python tests/code_practice_backend.test.py` (Gemini simulado, SQLite temporal, sin red): clave real, código inválido no guardado,
  Parsons, casos ocultos, evidencia solo en la primera respuesta, idempotencia, aislamiento, determinismo (predicción y referencia),
  igualdad con tipo, `code_cases`, ruta de estado.
- `python tests/code_practice_mutations.test.py`: copia el repo, aplica trece defectos y exige que la suite falle en cada uno. Incluye
  permitir `import`, quitar el límite de memoria, pasar el entorno del padre, quitar la prueba de determinismo, igualdad sin tipo y
  confirmar con otro evaluador.

## Límites y sin verificar

- Sin modelo real (Gemini): todo el contrato del modelo se prueba con respuestas simuladas.
- Sin navegador: la pantalla se prueba en lógica de Node, no en un navegador.
- **Windows real no se ejecutó**: el Job Object y `SYSTEMROOT` se prueban con la API simulada. Antes de activarlo en Windows hay que
  ejecutar una prueba en ese equipo.
- Solo Python. Casos numéricos (los argumentos y el resultado son números).
- La lista blanca es una defensa en capas: el límite de proceso es la segunda barrera. No es un sandbox de seguridad fuerte frente a un
  atacante con acceso al servidor; por eso la ejecución está apagada por defecto.
- Sin pistas escalonadas ni auditoría de contenido (`audit_content`) para estas actividades en esta versión.

## Rollback

Quitar `LEARNSCIENCE_CODE_RUN` apaga la función sin tocar datos. Los eventos ya guardados son `EVIDENCE` con evaluador
`code-tests-v1`; no se reescriben al revertir.
