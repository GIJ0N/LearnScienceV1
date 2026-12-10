# code_practice_v1: práctica de programación verificada (D3)

Base: informe por dominio, programación: leer y trazar antes de escribir; Parsons; calificar ejecutando tests en el servidor, nunca
con la ejecución de código del modelo ni con su opinión. Solo Python en esta versión.

## Seguridad

- La ejecución está **apagada por defecto**. Se activa con `LEARNSCIENCE_CODE_RUN=1` al arrancar el servidor. Sin ella, ninguna de
  las tres actividades se ofrece y las rutas responden `CODE_RUN_DISABLED` antes de llamar al modelo. La pantalla muestra el aviso:
  «Ejecuta código en tu PC: actívalo solo si eres el único que usa este servidor».
- `learnscience/sandbox.py` aplica una lista blanca de AST a **todo** código antes de ejecutarlo (del modelo o del aprendiz):
  literales, nombres sin guion bajo inicial, aritmética, comparaciones, `if/for/while/break/continue`, `def/return`, `lambda`,
  colecciones y comprensiones, slicing, f-strings, asignaciones, llamadas a builtins permitidos y métodos de texto, listas, diccionarios
  y conjuntos de una lista explícita. Prohibido: `import`, atributos con `_`, `global/nonlocal`, `class`, `try/with/raise`,
  `yield/async`, `eval/exec/open/compile/getattr/setattr/__import__/input` y decoradores. Cada rechazo dice qué construcción no está
  permitida.
- Ejecución en subproceso `python -I -S` con código preparado, entrada por stdin, tiempo límite de 2 s (con `subprocess` y también
  límite de CPU de 2 s), memoria de 256 MB, salida de 10 KB como máximo (el resto se recorta), directorio temporal vacío como cwd,
  entorno vacío y sin `shell=True`. Los builtins del programa son solo la lista permitida.
- Un programa que falla o se corta no produce error en el servidor: devuelve `ok:false` con `TIMEOUT`, `RUNTIME` o
  `OUTPUT_TOO_LARGE`.

## Actividades

Las tres usan `POST /api/code/item` para generar y `POST /api/code/check` para corregir. Las claves nunca salen del servidor.

1. **Predecir la salida** (`predict`). El modelo propone un fragmento de hasta 25 líneas. El servidor lo pasa por la lista blanca y lo
   **ejecuta**: la clave es la salida real, no la que diga el modelo (si el modelo no la dice, no importa). Si el fragmento no pasa o
   falla, se descarta. El aprendiz escribe la salida; la comparación normaliza espacios finales y saltos sobrantes.
2. **Parsons** (`parsons`). El modelo propone una solución de 4 a 10 líneas y de 2 a 3 casos numéricos. El servidor ejecuta la solución
   y descarta los casos que no coinciden con ella; si quedan menos de dos, la actividad se descarta. Las líneas se publican barajadas,
   sin sangría. El aprendiz ordena y elige la sangría (0 a 3). Se califica **ejecutando** su orden contra los casos: cualquier orden
   que pase cuenta.
3. **Escribir la función** (`write`). Mismo origen que Parsons, con 4 a 6 casos numéricos verificados contra la referencia. Dos casos son
   visibles; el resto son ocultos y **nunca se publican**: la retroalimentación solo dice cuántos hay. El aprendiz escribe el código en
   un editor de texto simple con fuente monoespaciada; en móvil, los botones «⇥» y «⇤» añaden o quitan cuatro espacios.

Todas tienen «No sé» (`UNKNOWN`, sin ejecución). No hay pistas en esta versión: `help_used` se acepta en la ruta y anula la evidencia,
pero el cliente aún no ofrece pista.

## Evidencia

- Solo `write`, con `status` `CORRECT`, sin ayuda (`help_used` 0), en el **primer** intento del ítem, y con todos los casos pasando,
  el servidor marca `evidence_eligible:true`. El cliente crea `EVIDENCE` por el registro existente (`prepareRecord` + `commitRecord`,
  rol `independent_practice`, dimensión `procedure`), con `evaluator_trust:'deterministic'`, `evaluator_version:'code-tests-v1'` y
  `production_kind:'code_tests'`.
- `predict` y `parsons` registran el resultado (correcto o no) pero **no crean evidencia de dominio** en esta versión.
- Los reintentos (otro `attempt_id` sobre el mismo ítem) se corrigen y se muestran, pero no crean evidencia ni cambian el primer
  resultado (`first_per_item`). `UNKNOWN` nunca suma.
- `attempt_id` idempotente: la misma respuesta devuelve el mismo resultado; otra distinta, `PLACEMENT_ATTEMPT_CONFLICT`.
- Aislamiento por perfil: un ítem de otro perfil o de otra meta se rechaza.

### Punto pendiente de política (no implementado)

`writtenDeterministic` en `web/70-mapa-plan-senales.js` acepta para la **confirmación diferida** solo evaluadores que empiecen por
`local-production` con `production_kind` `numeric` u `ordering` de al menos 4 pasos. La evidencia de código (`code-tests-v1`,
`code_tests`) **no** confirma lo diferido. Hacerlo exige ampliar esa regla, y eso cambia la política de evidencia más allá de este
spec: queda como decisión del dueño. Hasta entonces, la evidencia de código sigue las reglas generales de cobertura del flujo local (la dimensión debe
existir en el tema), pero no confirma dominio con retención diferida.

## Código

- `learnscience/sandbox.py`: lista blanca, ejecución, límites.
- `learnscience/codigo.py`: generación, validación, calificación y registro (`save_placement_items` / `record_placement_answer`, el
  mismo almacén que la producción local).
- `web/97-codigo.js`: pantalla («Practicar código» en el panel del tema), editor, Parsons y evidencia.
- Rutas en `learnscience/servidor.py`: `/api/code/item`, `/api/code/check`.

## Pruebas

- `node tests/code_practice.test.js`: comparación de salida, validación del orden de Parsons, sangría del editor, evidencia solo para
  `write` elegible, sin `innerHTML`, aviso de activación.
- `python tests/code_practice_sandbox.test.py`: apagado por defecto; cada construcción prohibida se rechaza con mensaje; los programas
  permitidos pasan; `while True` se corta a tiempo; salida enorme se recorta; el proceso hijo no hereda el entorno.
- `python tests/code_practice_backend.test.py` (Gemini simulado, SQLite temporal, sin red): la clave es la salida real; el código
  inválido se descarta sin guardar nada; Parsons descarta casos que no coinciden y acepta cualquier orden que pase; los casos ocultos
  no salen; la evidencia es solo para la primera respuesta, sin ayuda y con todos los casos; idempotencia y conflicto; aislamiento.
- `python tests/code_practice_mutations.test.py`: copia el repo, aplica cada defecto y comprueba que la suite lo detecta: permitir
  `import`; quitar el tiempo límite; usar la salida del modelo como clave; contar la ayuda como evidencia; revelar casos ocultos;
  contar reintentos; ignorar el apagado.

## Límites y sin verificar

- Sin modelo real (Gemini): todo el contrato del modelo se prueba con respuestas simuladas.
- Sin navegador: la pantalla se prueba en lógica de Node, no en un navegador.
- Solo Python. Casos numéricos (los argumentos y el resultado son números).
- La lista blanca es una defensa en capas: el subproceso con límites es la segunda barrera. Esto no es un sandbox de seguridad fuerte
  frente a un atacante con acceso al servidor; por eso la ejecución está apagada por defecto.
- Sin pistas escalonadas ni auditoría de contenido (`audit_content`) para estas actividades en v1.

## Rollback

Quitar `LEARNSCIENCE_CODE_RUN` apaga la función sin tocar datos. Los eventos ya guardados son `EVIDENCE` con evaluador
`code-tests-v1`; no se reescriben al revertir.
