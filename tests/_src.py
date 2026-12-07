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
    return '\n'.join(path.read_text(encoding='utf-8').split('\nHTML = ')[0] for path in backend_files())
