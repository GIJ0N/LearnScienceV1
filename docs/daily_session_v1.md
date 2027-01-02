# Sesión de hoy (`daily_session_v1`)

## Propósito
Que el tutor arme la mezcla del día: repasos, una práctica mixta, una de cálculo y el siguiente paso de la ruta. Solo cliente; no hay ruta nueva.

## Plan (`buildDailyPlan(goal, at, {lowQuota})`)
Función pura y determinista (lote 2b2 B, unos 5 minutos). Bloques en orden, como máximo 3:
1. `review`: hasta 2 repasos vencidos, por fecha de vencimiento y después id. Los que sobran se cuentan en `goal.daily.extra_due` y se dicen sin culpa.
2. Un hueco de práctica, solo si hay como máximo un repaso (`due ≤ 1`):
   - `case_review` si hay repaso de caso del día (ocupa el hueco; no llama al modelo);
   - si no, en días pares (`dayNumber` par) y sin poca cuota: `mixed` (`error_hunt` si `d%3===0`, si no `composition`, si no `discrimination`); si no hay mixta, `produce` si está disponible.
   En días impares sin caso no hay hueco.
   - antes que lo anterior, si un área va avanzada: `case_stage` o `mission` (`docs/expert_today_v1.md`). `case_stage` sustituye también a `learn` ese día.
3. `learn`: siempre (salvo en un día de `case_stage`), el avance del tema (`chooseNext`).

Un tema sin enseñanza no es candidato. Con una reparación abierta (`goal.contextStack.length`) el plan es `[{kind:'resume_repair'}]` y termina cuando la reparación se cierra. Con poca cuota (`calls_today >= daily_limit-4` en `/api/health`) no hay hueco de práctica.

«Seguir otros 5 minutos» (`dailyMore`) crea una ronda nueva el mismo día: `round` aumenta, hasta 2 repasos vencidos restantes y `learn`, sin práctica extra.

## Estado
`goal.daily = {version, date:'AAAA-MM-DD', plan:[{kind, node_id?, variant?, status:'pending'|'done'|'skipped', started_at?}], index, low_quota, started_at}`.
Si la fecha cambió, se reconstruye. Evento `{type:'SESSION_PLAN', date, plan:[kinds], at}` al crearlo: el plan anterior queda en el historial.

## Avance
- `review` se marca hecho por derivación (`dailySync`): el repaso ya no está vencido.
- `learn` termina con una señal guardada en el bloque (`learn_end`): etapa por pasos terminada (`steps`), tema cerrado (`closed`), «Dejar este tema» o «Seguir y volver otro día» (`left`), o tres respuestas de aprendizaje del tema desde su inicio. Una sola respuesta no basta.
- Cuando un bloque termina (`dailyBlockEnded`) la siguiente pantalla de sesión pasa al bloque siguiente o al cierre (`dailyNext`).
- `mixed` y `produce` se marcan hechos en `endMixed` / `endProduction` solo si la práctica terminó (`status:'done'`); salir sin terminar no cuenta.
- «Saltar bloque» marca `skipped`. Al completar el plan se muestra un resumen: repasos hechos, aciertos, próxima fecha de repaso.

## Interfaz
Botón principal «Sesión de hoy» / «Continuar sesión de hoy» en el inicio de la meta; panel «Sesión de hoy» con los bloques. «Seguir aprendiendo» se conserva junto a él y el resto de botones pasan al grupo «Más práctica» (no se eliminó ninguno).

## Evidencia
Ninguna nueva. Construir, saltar o leer el plan no cambia cobertura, `verified()`, calendario de repasos ni eventos de evidencia. Cada actividad conserva su contrato.

## Reversión
El código anterior ignora `goal.daily` y los eventos `SESSION_PLAN`.

## Pruebas
`tests/daily_session.test.js`.
