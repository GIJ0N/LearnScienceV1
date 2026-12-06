#!/usr/bin/env python3
"""Reconstruye app.js concatenando las partes de web/ en orden de nombre.

web/NN-<area>.js se concatena tal cual (sin cabeceras ni separadores). app.js es el resultado
y sigue versionado: el servidor lo lee al arrancar y los tests lo leen como texto.

Uso:
  python tools/build_app_js.py          reescribe app.js
  python tools/build_app_js.py --check  falla si app.js no es la concatenación de web/
"""

import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
PART_DIR = ROOT / "web"
OUTPUT = ROOT / "app.js"
PART_PATTERN = "[0-9][0-9]-*.js"


def parts(part_dir=None):
    part_dir = PART_DIR if part_dir is None else part_dir
    names = sorted(path for path in Path(part_dir).glob(PART_PATTERN) if path.is_file())
    if not names:
        raise SystemExit("No hay partes en {0}".format(part_dir))
    return names


def build_text(part_dir=None):
    return b"".join(path.read_bytes() for path in parts(part_dir)).decode("utf-8")


def main(argv):
    text = build_text()
    if "--check" in argv:
        current = OUTPUT.read_bytes().decode("utf-8") if OUTPUT.exists() else ""
        if current != text:
            print(
                "app.js está desactualizado: edita web/ y corre python tools/build_app_js.py",
                file=sys.stderr,
            )
            return 1
        print("app.js coincide con la concatenación de {0} partes.".format(len(parts())))
        return 0
    OUTPUT.write_bytes(text.encode("utf-8"))
    print("app.js escrito desde {0} partes ({1} bytes).".format(len(parts()), len(text.encode("utf-8"))))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
