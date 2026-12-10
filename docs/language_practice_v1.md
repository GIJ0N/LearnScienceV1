# language_practice_v1: vocabulario, escritura con autocorrección y dictado

Base: informe «Aprendizaje eficiente por dominio», idiomas (D4). Alcance: solo metas con perfil `language`
(`docs/domain_profiles_v1.md`). Ninguna de estas actividades crea `EVIDENCE`, cobertura, `placementStatuses`
ni lecciones: el dominio del tema sigue viniendo solo de la política de evidencia.

## Qué hace

- **Ajustes por meta** (`goal.language`): idioma meta (código BCP-47 corto, p. ej. `en`, `pt-BR`), lengua materna
  (por defecto `es`) y nivel MCER opcional (`A1`…`C2` o vacío). Lo malformado se descarta al guardar.
- **Palabras por frecuencia** (`POST /api/lang/words`): el modelo propone un lote de 8 a 12 palabras (la app pide 12)
  de una banda de frecuencia 1–10 para un tema. Cada palabra trae traducción, un ejemplo corto que usa la palabra tal
  cual, 0 a 3 alternativas aceptables en la lengua materna y una nota ≤80. El servidor rechaza el lote si un campo
  está vacío o excede su longitud, si el ejemplo no usa la palabra, si hay repetidos (dentro del lote o contra lo
  guardado), o si la meta llegó a 3000 palabras. Nada se guarda hasta que el aprendiz acepta el lote.
- **Repaso espaciado** (Leitner, cliente): intervalos 1, 3, 7, 14 y 30 días. Un acierto sube de nivel y programa el
  siguiente repaso; un fallo vuelve al nivel 0 (repaso a 1 día). Las fechas son días locales (`dailyDate`).
  Dos direcciones alternas: español→meta (solo la palabra) y meta→español (traducción o alternativas).
- **Calificación determinista** (cliente): ignora mayúsculas, espacios y signos. Si solo falla un acento el resultado es
  «casi»: no es acierto, no mueve la tarjeta y se vuelve a pedir. «Ver respuesta» cuenta como fallo.
- **Escritura con autocorrección** (`POST /api/lang/feedback` y `/api/lang/feedback/recheck`):
  - Paso 1: hasta 5 errores con fragmento, tipo (concordancia, tiempo verbal, preposición, vocabulario, ortografía,
    orden) y pista. El fragmento debe aparecer literal en el texto; los que no, se descartan. Una pista con flecha
    (`→`, `->`), que suele contener la forma correcta, también se descarta. El paso 1 no devuelve la forma correcta.
  - Paso 2: el aprendiz corrige sin ver la respuesta. El modelo marca cada error como resuelto o no. Solo lo no resuelto
    recibe la forma correcta (≤120). Todos los errores deben responderse una vez; ids desconocidos se rechazan.
  - El texto del aprendiz, la corrección y los errores van delimitados con `<<< >>>` como datos.
  - Formativo: no se guarda nada en el servidor salvo el evento cliente `LANG_FEEDBACK`.
- **Dictado** (cliente): `speechSynthesis` del navegador con la voz del idioma meta. Si no hay voz para ese idioma,
  la actividad se oculta y se dice. Comparación palabra por palabra con la frase de ejemplo, marcando diferencias.
  La pantalla dice: «Esto practica escucha con voz sintética; no reemplaza voces reales. La app no puede comprobar tu
  pronunciación.»

## Evidencia y métricas

- Palabra **dominada** = acertada sin ayuda en 2 repasos en días distintos, con el último al menos 7 días después del primero.
  Se muestra en la meta («dominadas: X de Y»). No alimenta cobertura ni `EVIDENCE` en v1.
- Eventos `LANG_WORDS_ADDED`, `LANG_REVIEW`, `LANG_FEEDBACK`, `LANG_DICTATION`: siempre `creates_evidence:false`.
  `validate_store` lo fuerza al guardar (`learnscience/idiomas.py: sanitize_goal`).

## Almacén y compatibilidad

- `goal.vocab`: lista, máximo 3000. Tarjetas malformadas o con palabra repetida se descartan sin rechazar la meta;
  más de 3000 se rechaza al guardar.
- Las metas sin `language` o `vocab` siguen igual. No hay migración.

## Límites y rollback

- Sin modelo real: los tests usan Gemini simulado. No se verificó con respuestas reales del modelo.
- Voz: depende de las voces instaladas en el navegador; no hay reconocimiento de voz (no se evalúa pronunciación).
- Rollback: quitar la ruta de `servidor.ROUTES` y la parte `web/97-idiomas.js`; `goal.vocab` y `goal.language`
  quedan como datos inertes que `validate_store` sigue saneando.
- Fuera de alcance v1: repaso por voz, tarjetas con imagen, integración con cobertura de temas.

## Tests

- `node tests/language_practice.test.js`: calificación y «casi», alternativas, Leitner, dominio, alta con límites,
  dictado, voz, paso 1 sin forma correcta, paso 2, y ausencia de cambios en cobertura y evidencia.
- `python tests/language_practice_backend.test.py`: validadores del lote y de la retroalimentación, límites, perfil
  ajeno rechazado antes de llamar al modelo, delimitadores, esquema sin campo de corrección, saneado del almacén.
