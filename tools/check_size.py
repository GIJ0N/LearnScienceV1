"""Guardia de tamaño: los archivos grandes no pueden crecer más de 15 % sobre su tamaño tras refactor_r1.

Si una función nueva hace crecer uno de estos archivos por encima del límite, debe ir en otro módulo.
"""

import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]

# Bytes tras refactor_r1 (commit af86a97) más 15 %.
LIMITS = {
    "app_legacy.py": 369865,
    "app.js": 660510,
    "memory_store.py": 122763,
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
