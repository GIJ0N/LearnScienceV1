# Informe de uso v1 (`usage_report_v1`)

Objetivo: leer el uso real (Fase 3) sin revisar eventos a mano.

## Reglas
- Solo lectura. No crea, borra ni reinterpreta evidencia.
- Se calcula en el cliente a partir de `goal.events`, `goal.reviews` y `goal.flagged_content`.
- Lo provisional (Beto, retos, corrección escrita) se muestra aparte y marcado «provisional».
- Retención: solo repasos (`EVIDENCE` con `phase:'REVIEW'`) sin ayuda, agrupados por el
  tiempo transcurrido desde la última exposición.
- Calibración: reutiliza `calibrationSummary` (misma lógica que «Nivel experto»).
- La descarga JSON contiene solo los agregados, nunca respuestas escritas ni la meta completa
  de otros perfiles.

- Tiempo por tema (`mastery`): del primer estudio (el diagnóstico no cuenta) a la primera respuesta con la que la cobertura
  bastaba, y a la confirmación de otro día. Se deriva con `deriveCoverage` sobre el historial; no guarda nada nuevo, así que
  también cubre temas anteriores. Minutos activos: suma de huecos de hasta 10 minutos que terminan en ese tema. Solo temas
  que hoy conservan evidencia suficiente; sin fecha en algún registro, el tema se omite.

## Límites
- Los minutos son una estimación por huecos entre registros, no un cronómetro.
- Con pocos datos los porcentajes no significan nada: se muestran solo con n ≥ 3.
