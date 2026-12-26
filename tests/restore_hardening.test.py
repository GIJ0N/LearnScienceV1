"""restore_hardening_v1 (lote 6, punto 7): restaurar un respaldo con profile nulo o de otro tipo usa preferencias por
defecto (sin 500 y sin tocar nada antes de validar); al restaurar se borran las preguntas rápidas de metas que no
están en el respaldo. placement_items y excluded_items NO se borran: la actividad abierta y las preguntas
reportadas necesitan su clave. SQLite temporal, sin proveedor."""
import copy
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from memory_store import DEFAULT_PREFERENCES, DurableMemory  # noqa: E402

GOAL_A = 'meta-a'
GOAL_B = 'meta-b'


def node(node_id):
    return {'id': node_id, 'name': 'Nodo ' + node_id, 'outcome': 'Resultado', 'prerequisites': []}


class RestoreHardening(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.memory = DurableMemory(Path(self.tmp.name) / 'r.sqlite')
        self.profile = self.memory.create_profile('Origen')['profile_id']
        self.memory.set_preferences(self.profile, {'concrete_examples': True})
        self.backup = self.memory.export(self.profile)
        self.target = self.memory.create_profile('Destino')['profile_id']

    def tearDown(self):
        self.tmp.cleanup()

    def brief_row(self, profile_id, goal_id, item_id):
        with self.memory._connect() as db:
            db.execute('INSERT INTO brief_items(profile_id,goal_id,item_id,node_id,public_json,private_json,created_at,seen_at,result_json) '
                       'VALUES(?,?,?,?,?,?,1,NULL,NULL)', (profile_id, goal_id, item_id, 'n', '{}', '{}'))

    def count(self, table, profile_id):
        with self.memory._connect() as db:
            return db.execute(f'SELECT COUNT(*) FROM {table} WHERE profile_id=?', (profile_id,)).fetchone()[0]

    # 1. Profile nulo: no falla y usa las preferencias por defecto.
    def test_null_profile_restores_default_preferences(self):
        backup = copy.deepcopy(self.backup)
        backup['profile'] = None
        out = self.memory.restore(self.target, backup)
        self.assertTrue(out['restored'])
        self.assertEqual(out['preferences'], DEFAULT_PREFERENCES)
        self.assertEqual(self.memory.load(self.target)['preferences'], DEFAULT_PREFERENCES)

    # 2. Profile de otro tipo (cadena, lista) o preferencias de otro tipo: mismo resultado, sin error interno.
    def test_odd_profile_shapes_use_default_preferences(self):
        for odd in ('texto', ['a'], 7):
            backup = copy.deepcopy(self.backup)
            backup['profile'] = odd
            self.assertEqual(self.memory.restore(self.target, backup)['preferences'], DEFAULT_PREFERENCES, repr(odd))
        backup = copy.deepcopy(self.backup)
        backup['profile'] = {'preferences': ['no', 'es', 'diccionario']}
        self.assertEqual(self.memory.restore(self.target, backup)['preferences'], DEFAULT_PREFERENCES)

    # 3. Un respaldo válido sigue restaurando sus preferencias.
    def test_valid_preferences_are_still_restored(self):
        out = self.memory.restore(self.target, self.backup)
        self.assertTrue(out['preferences']['concrete_examples'])

    # 4. Preguntas rápidas: se borran las de metas que no están en el respaldo; las de metas del respaldo se quedan.
    def test_restore_drops_brief_items_of_goals_not_in_backup(self):
        self.brief_row(self.target, GOAL_A, 'brief-a1')
        self.brief_row(self.target, GOAL_B, 'brief-b1')
        backup = copy.deepcopy(self.backup)
        backup['store']['goals'] = [{'id': GOAL_A, 'name': 'A', 'nodes': [node('x')], 'events': []}]
        self.memory.restore(self.target, backup)
        with self.memory._connect() as db:
            goals = {r[0] for r in db.execute('SELECT goal_id FROM brief_items WHERE profile_id=?', (self.target,))}
        self.assertNotIn(GOAL_B, goals, 'la meta ausente del respaldo pierde sus preguntas rápidas')
        self.assertIn(GOAL_A, goals, 'la meta presente en el respaldo conserva sus preguntas')

    def test_restore_without_goals_drops_all_brief_items_of_profile(self):
        self.brief_row(self.target, GOAL_A, 'brief-a2')
        self.memory.restore(self.target, self.backup)
        self.assertEqual(self.count('brief_items', self.target), 0)

    # 5. Decisión del lote: placement_items y excluded_items no se tocan al restaurar.
    def test_restore_keeps_placement_and_excluded_items(self):
        with self.memory._connect() as db:
            db.execute('INSERT INTO excluded_items(profile_id,item_id,reason,created_at) VALUES(?,?,?,1)', (self.target, 'pregunta-reportada', 'prueba'))
            db.execute('INSERT INTO placement_items VALUES(?,?,?,?,?,?,?)', (self.target, GOAL_A, 'pregunta-abierta', 'n', '{}', '{}', 1))
        self.memory.restore(self.target, self.backup)
        with self.memory._connect() as db:
            excluded = db.execute('SELECT COUNT(*) FROM excluded_items WHERE profile_id=? AND item_id=?', (self.target, 'pregunta-reportada')).fetchone()[0]
            placed = db.execute('SELECT COUNT(*) FROM placement_items WHERE profile_id=? AND item_id=?', (self.target, 'pregunta-abierta')).fetchone()[0]
        self.assertEqual(excluded, 1, 'la pregunta reportada sigue excluida')
        self.assertEqual(placed, 1, 'la clave de la actividad abierta sigue disponible')

    # 6. Un respaldo inválido no toca nada (la validación ocurre antes de escribir).
    def test_invalid_backup_changes_nothing(self):
        self.brief_row(self.target, GOAL_B, 'brief-b2')
        before = self.memory.load(self.target)
        with self.assertRaises(ValueError):
            self.memory.restore(self.target, {'backup_version': 1, 'store': 'malo', 'profile': None})
        self.assertEqual(self.memory.load(self.target)['revision'], before['revision'])
        self.assertEqual(self.count('brief_items', self.target), 1)


if __name__ == '__main__':
    unittest.main()
