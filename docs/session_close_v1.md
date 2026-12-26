# Cierre de sesión (`session_close_v1`)

## Propósito
Que toda sesión termine en una pantalla que dice qué se logró, con qué prueba, qué viene mañana y cuándo volver. Solo cliente; no llama al modelo, no califica y no crea evidencia ni exposición.

## Cuándo se llega
- `page='session_close'` (web/86, `sessionClosePage`): pantalla de estudio sin barra de pestañas. Se llega desde `dailyNext` cuando el plan de hoy no tiene bloques pendientes (ver `daily_session_v1.md`).
- Hoy (tarjeta principal) muestra «Listo por hoy ✓», lo de mañana y «Seguir otros 5 minutos» cuando el plan del día está completo.

## Contenido, de arriba abajo
1. **Lo recordaste N días después**: solo si hoy hubo un repaso acertado sin ayuda con `delay_ms_from_last_exposure` ≥ 3 días. N son días completos.
2. **Lo que ya puedes hacer**: temas acertados hoy, con «✓ … · sin ayuda». **Vas avanzando en**: los acertados con apoyo, con «· con apoyo». Máximo tres. Sin aciertos: «Hoy trabajaste en X. Mañana lo retomamos desde otra pregunta.»
3. Prueba honesta al pie: «sin ayuda» / «con apoyo» / «falta confirmarlo otro día».
4. **Mañana**: el repaso programado NUNCA muestra su pregunta (sería la prueba de memoria); se nombra su tema («repasamos «X»»). Si el siguiente tema tiene una predicción guardada, se usa esa; si no, «seguimos con X».
5. Repasos que sobran (`extra_due`): «Quedan N repasos para otro día».
6. **¿Cuándo?**: con recordatorio ya configurado, «Te aviso a las HH:MM». Sin él: «¿A qué hora vuelves?» con 13:00, 20:00, «Otra hora» (hora libre) y «Ahora no». «Ahora no» deja de insistir 7 días. Si no se puede guardar el recordatorio: «Pon la alarma en tu teléfono».
7. Botones: «Hasta mañana» (vuelve a Hoy) y «Seguir otros 5 minutos» (`dailyMore`: ronda 2 del día).

## Evidencia
Ninguna. Leer el cierre no cambia eventos ni cobertura. «Mañana» no cuenta como exposición.

## Día cerrado
`markSessionClosed` se llama al llegar al cierre solo si hay al menos una respuesta propia hoy. Abrir la página sin haber contestado no cuenta.

## Pruebas
- `tests/session_close.test.js`: separación sin ayuda / con apoyo, recuerdo (≥3 días, sin ayuda), «Mañana» sin pregunta de repaso, solo lectura.
- `tests/browser_flow.test.js` (día siguiente): cierre con «Sesión de hoy: cerrada», elegir hora, «Listo por hoy ✓» en Hoy.

## Reversión
El código anterior muestra el resumen de Hoy y no conoce `session_close` ni `closeAchievements`. No hay datos nuevos.
