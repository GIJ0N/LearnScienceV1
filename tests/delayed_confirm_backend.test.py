"""Lote 2f 4: «Confirmar otro día» llega al servidor. El cliente envía purpose 'delayed' (web/55) y el servidor lo
rechazaba. Ahora 'delayed' se trata como una práctica de ancla: banda estándar y 4 pasos si es de orden. La política
decide si confirma (docs/delayed_mastery_v1.md): el propósito no concede nada por sí mismo.
Proveedor controlado; SQLite temporal fuera del repo."""
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app_legacy as app
from memory_store import DurableMemory

NODE = {'id': 'n1', 'name': 'Espesor de película', 'outcome': 'Calcular espesor'}
NUMERIC = {'applicable': True, 'prompt': 'Se aplican 120 g de polvo de manera uniforme sobre 2 m² de superficie. ¿Cuál es la masa aplicada por unidad de área, en g/m²?', 'solution': 'Masa entre área: 120/2.', 'value': 60, 'unit': 'g/m²'}
STEPS = ['Limpiar y desengrasar la pieza antes de pintar', 'Colgar la pieza y asegurar el contacto de tierra', 'Aplicar el polvo con la pistola electrostática', 'Curar la pieza en el horno a la temperatura indicada']
ORDERING = {'applicable': True, 'prompt': 'Preparas una pieza nueva para recubrirla.', 'solution': 'Cada paso depende del anterior.', 'steps': STEPS}
CLEAN = {'issues': [], 'checked': True}


class DelayedPurpose(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.mem = DurableMemory(Path(self.tmp.name) / 'd.sqlite')
        self.old = (app._MEMORY, app._TEST_MEMORY)
        app.set_memory_for_tests(self.mem)
        self.pid = self.mem.create_profile('Prueba')['profile_id']

    def tearDown(self):
        app._MEMORY, app._TEST_MEMORY = self.old
        self.tmp.cleanup()

    def produce(self, raw, kind, purpose, **extra):
        data = {'profile_id': self.pid, 'goal_id': 'g1', 'goal': 'Pintura en polvo', 'node': NODE, 'kind': kind, 'purpose': purpose, **extra}
        with patch.object(app, 'gemini', return_value=raw), patch.object(app, 'audit_content', return_value=CLEAN):
            return app.make_production_item(data)

    def test_delayed_purpose_is_accepted_and_published(self):
        item = self.produce(NUMERIC, 'numeric', 'delayed')
        self.assertEqual(item['purpose'], 'delayed', 'el servidor debe aceptar y publicar la confirmación de otro día')
        self.assertEqual(item['difficulty_band'], 'standard', 'la confirmación usa banda estándar, como el ancla')

    def test_delayed_ordering_needs_four_steps_like_anchor(self):
        with self.assertRaises(ValueError):
            self.produce({'applicable': True, 'prompt': 'Ordena tres pasos.', 'solution': 'x', 'steps': STEPS[:3]}, 'ordering', 'delayed')
        self.assertEqual(self.produce(ORDERING, 'ordering', 'delayed')['purpose'], 'delayed')

    def test_unknown_purpose_still_rejected(self):
        with self.assertRaises(ValueError):
            self.produce(NUMERIC, 'numeric', 'inventado')


if __name__ == '__main__':
    unittest.main()
