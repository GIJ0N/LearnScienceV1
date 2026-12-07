"""refactor_r2b: parches sobre fachadas cargadas con importlib.

1) Un fake con firma reducida (prompt, schema, max_tokens=2000, images=None) debe recibir
   exactamente los argumentos de la llamada original, como en main.
2) Si dos copias cargadas aparte tienen parche, gana la más reciente.
"""
import importlib.util
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import app_legacy as app  # noqa: E402
from learnscience import core  # noqa: E402


def load_copy(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / 'app_legacy.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def judged(label):
    def fake(prompt, schema, max_tokens=2000, images=None):
        return {'status': 'CORRECT', 'feedback': label, 'error_type': 'none', 'hint': ''}
    return fake


class FacadePatchSignature(unittest.TestCase):
    def test_reduced_signature_fake_receives_the_original_arguments(self):
        other = load_copy('facade_patch_signature_copy')
        with patch.object(other, 'gemini', side_effect=judged('firma reducida')):
            result = other.evaluate({'question': {'prompt': 'Q?', 'reference': 'R'}, 'answer': 'una idea'})
        self.assertEqual(result['feedback'], 'firma reducida')

    def test_newest_registered_copy_wins_over_a_stale_patch(self):
        older = load_copy('facade_patch_older')
        newer = load_copy('facade_patch_newer')
        older.__dict__['gemini'] = judged('copia antigua sin restaurar')  # parche que nadie restauró
        try:
            with patch.object(newer, 'gemini', side_effect=judged('copia nueva')):
                result = newer.evaluate({'question': {'prompt': 'Q?', 'reference': 'R'}, 'answer': 'una idea'})
            self.assertEqual(result['feedback'], 'copia nueva')
        finally:
            older.__dict__.pop('gemini', None)


if __name__ == '__main__':
    unittest.main()
