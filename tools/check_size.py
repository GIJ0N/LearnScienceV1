"""Guardia de tamaño: los archivos grandes no pueden crecer más de 15 % sobre su tamaño tras refactor_r2 (partes de web/: tras refactor_r3).

Si una función nueva hace crecer uno de estos archivos por encima del límite, debe ir en otro módulo.
"""

import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]

# Bytes tras refactor_r2 más 15 % (mínimo 40 KB por módulo). La fachada app_legacy.py conserva el
# código fijado por los tests (ver AGENTS.md); cada módulo de learnscience/ vigila su propio límite.
LIMITS = {
    # refactor_r2b: la fachada queda en ~6.7 KB; límite = tamaño + 15 %, mínimo 20 KB.
    "app_legacy.py": 20480,
    # refactor_r2b: módulos nuevos del backend, vigilados con el mínimo de 40 KB.
    "learnscience/proveedor.py": 40960,
    "learnscience/servidor.py": 40960,
    "learnscience/casos.py": 40960,
    "learnscience/retos.py": 40960,
    "learnscience/core.py": 40960,
    "learnscience/comun.py": 40960,
    "learnscience/criterio.py": 40960,
    "learnscience/perfiles.py": 40960,
    "learnscience/reparacion.py": 40960,
    "learnscience/lecciones.py": 40960,
    "learnscience/fuentes.py": 40960,
    "learnscience/mapa.py": 40960,
    "learnscience/diagnostico.py": 40960,
    "learnscience/practica.py": 40960,
    "learnscience/ejemplos.py": 40960,
    "learnscience/autentico.py": 40960,
    # domain_profiles_v1: módulo nuevo con las pautas por tipo de tema (mínimo 40 KB).
    "learnscience/dominios.py": 40960,
    # case_log_v1: bitácora de casos y debrief (módulo nuevo, mínimo 40 KB).
    "learnscience/bitacora.py": 40960,
    # app.js es el resultado de concatenar web/; el control real es por parte. Límite holgado solo como alarma de crecimiento total.
    "app.js": 900000,
    "memory_store.py": 122763,
    # refactor_r3: cada parte de web/ (app.js es su concatenación). Tamaño de la parte al dividir + 15 %, mínimo 40 KB.
    "web/00-base.js": 40960,
    "web/05-rich-math.js": 40960,
    "web/07-explorar-expresiones.js": 64737,
    "web/10-evidencia-pistas.js": 40960,
    "web/20-entrada-prerrequisitos.js": 40960,
    "web/22-dominio-meta.js": 40960,
    "web/30-lecciones-pasos-ejemplos.js": 40960,
    "web/40-ensenanza-repaso.js": 40960,
    "web/50-practica-contraste.js": 40960,
    "web/55-produccion-retos.js": 40960,
    "web/60-panel-experto.js": 40960,
    "web/65-casos-mentor.js": 46395,
    "web/70-mapa-plan-senales.js": 40960,
    "web/75-transferencia.js": 40960,
    "web/78-registro-reparacion.js": 52911,
    "web/79-confirmacion.js": 40960,
    "web/80-tutor-ruta.js": 55904,
    # expert_today_v1: parte nueva (mínimo 40 KB).
    "web/83-experto-hoy.js": 40960,
    # fast_track_v1: parte nueva (mínimo 40 KB).
    "web/84-avanzar-rapido.js": 40960,
    "web/85-sesion-diaria.js": 40960,
    "web/88-hoy-camino.js": 40960,
    "web/87-motivacion.js": 51986,
    "web/90-cierre-hosting.js": 40960,
    # case_log_v1: parte nueva de la bitácora de casos (mínimo 40 KB).
    "web/95-bitacora.js": 40960,
    # system_model_v1: módulo nuevo del modelo causal (mínimo 40 KB) y su parte de web/ (mínimo 40 KB).
    "learnscience/modelo_sistema.py": 40960,
    "web/96-modelo-sistema.js": 40960,
    # language_practice_v1: módulo nuevo de vocabulario, escritura y saneado (mínimo 40 KB) y su parte de web/ (mínimo 40 KB).
    "learnscience/idiomas.py": 40960,
    "web/97-idiomas.js": 40960,
    # motor_practice_v1: módulo nuevo del plan y registro de práctica manual, y su parte de web/ (mínimo 40 KB cada una).
    "learnscience/motor.py": 40960,
    "web/97-motor.js": 40960,
    # code_practice_v1: módulos nuevos (mínimo 40 KB cada uno) y su parte de web/.
    "learnscience/sandbox.py": 40960,
    "learnscience/codigo.py": 40960,
    "web/97-codigo.js": 40960,
    # field_mission_v1: módulo nuevo de misiones (mínimo 40 KB).
    "learnscience/misiones.py": 40960,
    "web/98-misiones.js": 40960,
    # lote 3 C: caso rápido (parte nueva, mínimo 40 KB).
    "web/99-caso-rapido.js": 40960,
}


def check_sizes(root=ROOT, limits=LIMITS):
    errors = []
    for name, limit in limits.items():
        try:
            size = (Path(root) / name).stat().st_size
        except OSError as error:
            errors.append("No se pudo medir {0}: {1}".format(name, error))
            continue
        if size > limit:
            errors.append(
                "{0} creció más de lo permitido: divide la función nueva en otro módulo "
                "(tamaño {1} bytes, límite {2}).".format(name, size, limit)
            )
    return errors


def main():
    errors = check_sizes()
    if errors:
        for line in errors:
            print(line, file=sys.stderr)
        return 1
    print("Tamaños dentro del límite: {0}.".format(", ".join(LIMITS)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
