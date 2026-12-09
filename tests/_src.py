"""Fuente del backend para los tests que leen el código como texto o AST (refactor_r2b).

El backend vive en app_legacy.py (fachada) y en learnscience/*.py. El orden es estable:
app_legacy.py primero y luego los módulos en orden alfabético.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def backend_files():
    return [ROOT / 'app_legacy.py'] + sorted((ROOT / 'learnscience').glob('*.py'))


def backend_source():
    return '\n'.join(path.read_text(encoding='utf-8') for path in backend_files())


def backend_source_without_template():
    """Texto del backend sin la plantilla HTML: el corte se hace archivo por archivo, así no depende del orden."""
    # Cada archivo termina con un def centinela: así el cuerpo de su última función no se extiende al siguiente archivo.
    parts = [path.read_text(encoding='utf-8').split('\nHTML = ')[0] + '\n\ndef _fin_de_archivo():\n    pass\n' for path in backend_files()]
    return '\n'.join(parts)
