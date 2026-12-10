# motor_practice_v1: práctica de habilidades manuales (D5)

Base: informe por dominio, habilidades motoras. La app no puede ver ni juzgar la ejecución física: todo dominio aquí es **autodeclarado** y nunca entra en la evidencia verificada.

## Qué es

Para un tema con componente manual (soldadura, corte, ensamble, instrumento musical, escritura a mano), el aprendiz define o acepta de 1 a 4 ejercicios. Cada ejercicio tiene una meta medible, una lista de verificación de observables y, cuando aplica, una nota de seguridad. Las sesiones se registran con su métrica y una autoevaluación de la lista. Una prueba «en frío» mide la retención tras al menos dos días sin práctica.

## Qué no es

- No crea `EVIDENCE`, cobertura, ancla, `placementStatuses`, lecciones ni calendario de temas.
- No certifica seguridad. En temas peligrosos la nota de seguridad es obligatoria y se muestra antes de empezar.
- No incluye audio en v1 (fuera de alcance).

## Dónde vive

- Servidor: `learnscience/motor.py` (plan validado y comentario de foto). Rutas `POST /api/motor/plan` y `POST /api/motor/photo`.
- Metas: `goal.motor_plans` (lista de `{node_id, exercises, created_at}`), `goal.motor_log` (máximo 1000 entradas; al pasar el límite se recortan las más antiguas), `goal.motor_reminded` (día local de la última sugerencia).
- Eventos en `goal.events`, todos con `version: 'motor_practice_v1'` y `creates_evidence: false`: `MOTOR_PLAN_SAVED`, `MOTOR_SESSION`, `MOTOR_COLD_TEST`, `MOTOR_PHOTO`, `MOTOR_REMINDER`.
- Cliente: `web/97-motor.js` (lógica pura, exportada para pruebas, y pantalla).

## Plan (A)

- `validated_plan` (servidor, autoridad): de 1 a 4 ejercicios; nombre de 3 a 80 caracteres; métrica en {`bpm`, `repeticiones`, `tiempo`, `precision`, `mm`, `si_no`}; meta numérica positiva, o `si` para `si_no`; lista de verificación de 3 a 6 puntos únicos de 8 a 140 caracteres; señales de error de 0 a 4; nota de seguridad de texto.
- Progresión fija en el servidor (el modelo no la fija): empezar en `bloque`; pasar a `variable` tras 3 sesiones seguidas que cumplen la meta.
- Tema peligroso: si el tema, un nombre o un punto de la lista contiene una palabra clave de riesgo (ver lista abajo), la nota de seguridad es obligatoria (mínimo 20 caracteres). Si falta, el plan se rechaza entero, sin guardar parcial.
- Palabras clave de riesgo (texto en minúsculas y sin acentos): `sierr`, `soldad`, `electri`, `quim`, `acido`, `altura`, `andamio`, `esmeril`, `taladr`, `rectificad`, `cortador`, `gas` (palabra completa), `horno`, `pistola de calor`, `inflamab`. Es conservadora a propósito: un falso positivo pide una nota extra; un falso negativo quitaría la advertencia.
- El aprendiz puede editar nombre, meta, lista y señales. Una edición se valida con las mismas reglas.

## Registro y resumen (B)

- Sesión: minutos de 1 a 600, modo `bloque` o `variable`, valor de la métrica, notas de máximo 400 caracteres y una autoevaluación de la lista (`si`, `a_veces` o `no` por punto). **La autoevaluación es obligatoria y se guarda antes de cualquier retroalimentación.** Sin ella, la sesión no se guarda.
- El resumen aparece solo después de guardar la sesión, y solo cuando el ejercicio tiene un múltiplo de 3 sesiones. Muestra la tendencia (última tanda de 3 frente a la anterior: `mejora`, `empeora`, `estable` o `sin_base`), los puntos marcados «no» en al menos 2 de las últimas 3 sesiones, y la sugerencia de progresión.
- Dirección de la métrica: `bpm`, `repeticiones` y `precision` mejoran al subir; `tiempo` y `mm` mejoran al bajar; `si_no` cumple con `si`.
- Sugerencia de progresión (sin modelo):
  - en `bloque`, 3 sesiones seguidas que cumplen → pasar a `variable`;
  - en `variable`, 3 sesiones seguidas que cumplen → subir la meta;
  - en `variable`, 2 sesiones seguidas que no cumplen → volver a `bloque`.
- Gráfica por ejercicio: métrica frente a fecha, dibujada por código (SVG sin modelo). Se escala con el contenedor (`max-width:100%`, `viewBox`) y lleva ejes con el valor mínimo y máximo y las fechas primera y última.

## Prueba en frío y decaimiento (C)

- La prueba en frío exige al menos 2 días naturales locales desde la última sesión del ejercicio (cualquier tipo); se cuentan días de calendario local, no horas, así que 23:00 del día 1 y 08:00 del día 3 permiten la prueba. Antes, el botón no aparece y la función lanza error. Es una sola ejecución, sin calentamiento, sin lista de verificación.
- Si la última prueba en frío cumple la meta, el ejercicio figura como «Retenido (autodeclarado)». Si no, «No retenido». Ambos textos van separados de cualquier dominio verificado.
- Recordatorio: un ejercicio retenido cuya última sesión tiene 30 o más días recibe una sugerencia de prueba en frío en la sesión diaria. Pintar la sugerencia es solo lectura: no cambia el estado ni registra evento. Solo una acción explícita lo registra y fija `goal.motor_reminded` con el día local: «Hacer prueba en frío» (abre la prueba) o «Descartar». Después de la acción, la sugerencia deja de mostrarse ese día.

## Foto opcional (D)

- Solo se envía al modelo si el aprendiz pulsa «Pedir comentario». Usa la validación de fotos de `autentico._challenge_photos` (máximo 2, JPEG, PNG o WEBP, 1 MB cada una).
- El servidor no guarda los bytes. Devuelve solo la huella sha256, que el cliente guarda en `MOTOR_PHOTO`.
- El prompt pide comentar solo lo visible frente a la lista de verificación y decir qué no se puede juzgar por foto (medidas, interior, función). Respuesta válida: `comment` y `cannot_judge`, ambos no vacíos.

## Seguridad en el cliente

- En un ejercicio de riesgo, la nota de seguridad se muestra antes de cualquier acción. Sin «Leí la nota de seguridad», no aparecen registrar sesión, prueba en frío, comentario de foto ni editar.
- Al editar, el riesgo original se conserva aunque el nombre o la lista cambien. Un ejercicio de riesgo sin nota no se guarda, ni en el cliente ni en el servidor.

## Panel de la meta

- «Práctica registrada» (sesiones y minutos), «Retenido (autodeclarado)» y «Dominio verificado: no cambia con la práctica manual», en líneas separadas.

## Evidencia y compatibilidad

- Ninguna ruta ni evento cambia `coverage`, `EVIDENCE`, `placementStatuses`, `learner`, `lessons`, `session`, `reviews` ni el calendario de temas. Las pruebas lo comprueban con una huella del estado.
- `validate_store` descarta planes o entradas malformados sin rechazar la meta, y fuerza `creates_evidence: false` en los eventos `MOTOR_*`.
- Las metas sin campos motor siguen funcionando: los campos son opcionales.

## Límites de rollback

- Quitar la función deja `motor_plans`, `motor_log` y los eventos en la meta, inertes para el resto de la app.
- Un registro ya guardado no se puede convertir en evidencia en ninguna versión.

## Sin verificar

- Modelo real (Gemini) para planes y comentarios de foto: solo respuestas simuladas.
- Flujo completo en navegador: solo la prueba de humo existente.
- Dominio verificado por el tutor: no existe por diseño; la app no puede comprobar la ejecución física.
