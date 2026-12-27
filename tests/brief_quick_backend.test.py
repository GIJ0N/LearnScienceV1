"""brief_quick_v1 («Tengo prisa», lote 2c): reserva con clave en el servidor, sesión rápida sin modelo y sin evidencia.
Proveedor controlado (sin Gemini real) y SQLite temporal fuera del repo."""
import copy
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app_legacy as app
from learnscience import core, rapida
from memory_store import DurableMemory

app.CONTENT_VERIFY = False
DAY_NS = 86400 * 10**9
import time as _time
NODES = [{'id': 'a', 'name': 'Fracciones', 'outcome': 'Operar', 'prerequisites': []},
         {'id': 'b', 'name': 'Proporciones', 'outcome': 'Resolver', 'prerequisites': ['a']},
         {'id': 'c', 'name': 'Porcentajes', 'outcome': 'Calcular', 'prerequisites': ['b']},
         {'id': 'd', 'name': 'Tasas', 'outcome': 'Comparar', 'prerequisites': ['c']}]


def raw_item(node_id, key='a', text_key='75', prompt=None):
    return {'node_id': node_id, 'prompt': prompt or ('Si 2 kg cuestan 30, ¿cuánto cuestan 5 kg? (' + node_id + ')'), 'correct_option_id': key,
            'explanation': 'Precio por kg 15; 5 × 15 = 75.',
            'options': [{'id': 'a', 'text': text_key, 'misconception': ''},
                        {'id': 'b', 'text': '33', 'misconception': 'Suma la diferencia en lugar de escalar.'},
                        {'id': 'c', 'text': '150', 'misconception': 'Multiplica sin dividir por el tamaño de la base.'}]}


class BriefQuick(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.memory = DurableMemory(Path(self.tmp.name) / 'b.sqlite')
        self.profile = self.memory.create_profile('Sintético')['profile_id']
        self.goal = 'meta-1'
        self.patches = [patch.object(app, 'memory', return_value=self.memory), patch.object(core, 'LIMIT', 30)]
        for p in self.patches:
            p.start()
        self.model_calls = []
        self.model_items = [raw_item('a'), raw_item('b'), raw_item('c'), {'node_id': 'd', 'prompt': 'roto'}]

    def tearDown(self):
        for p in self.patches:
            p.stop()
        self.tmp.cleanup()

    def payload(self, **extra):
        base = {'profile_id': self.profile, 'goal_id': self.goal, 'goal': 'Pintura', 'nodes': NODES, 'node_ids': ['a', 'b', 'c']}
        base.update(extra)
        return base

    def key_and_wrong(self, item):
        """Clave y una opción incorrecta reales (las opciones se barajan al guardar); la prueba lee la clave solo del almacén."""
        private = self.memory.load_brief_item(self.profile, item['item_id'])['private']
        key = private['correct_option_id']
        wrong = next(o['id'] for o in item['options'] if o['id'] != key)
        return key, wrong

    def fake_model(self, prompt, schema, max_tokens):
        self.model_calls.append(prompt)
        return {'items': self.model_items}

    def refill(self, **extra):
        with patch.object(app, 'gemini', side_effect=self.fake_model):
            return rapida.brief_refill(self.payload(**extra))

    def events_snapshot(self):
        with self.memory._connect() as db:
            return {t: db.execute(f'SELECT COUNT(*) FROM {t}').fetchone()[0] for t in ('attempts', 'placement_answers', 'placement_items')}

    # 1. Reserva: una llamada cuando hay poca reserva y cuota; las preguntas inválidas se descartan.
    def test_refill_uses_one_call_and_keeps_valid_items(self):
        out = self.refill()
        self.assertEqual(len(self.model_calls), 1, 'una sola llamada al modelo para rellenar')
        self.assertEqual(out['added'], 3, 'la pregunta inválida se descarta y se guardan tres')
        self.assertEqual(rapida.brief_status(self.payload())['reserve'], 3)

    # 2. Sin cuota suficiente (hay que dejar al menos BRIEF_FREE_CALLS libres) no se llama al modelo.
    def test_refill_skips_without_quota(self):
        with patch.object(core, 'LIMIT', rapida.BRIEF_FREE_CALLS + 1 + 0), patch.object(core, 'CALLS', {__import__('datetime').date.today().isoformat(): 1}):
            out = self.refill()
        self.assertEqual(self.model_calls, [], 'sin cuota no hay llamada')
        self.assertEqual(out['skipped'], 'cuota')

    # 3. Con reserva suficiente no se llama al modelo.
    def test_refill_skips_when_reserve_is_enough(self):
        self.refill()
        self.model_calls.clear()
        out = self.refill()
        self.assertEqual(self.model_calls, [], 'con tres preguntas disponibles no se gasta llamada')
        self.assertEqual(out['skipped'], 'reserva')

    # 4. La respuesta de «siguiente» no contiene clave, explicación ni porqué.
    def test_next_never_reveals_key(self):
        self.refill()
        out = rapida.brief_next(self.payload())
        self.assertEqual(len(out['items']), 3)
        text = json.dumps(out, ensure_ascii=False)
        for secret in ('correct_option_id', 'explanation', 'misconception', 'Precio por kg'):
            self.assertNotIn(secret, text, 'la clave no debe llegar al cliente antes de responder: ' + secret)

    # 5. Un ítem visto no se repite en 7 días; a partir del día 8 vuelve a estar disponible.
    def test_seen_items_do_not_repeat_for_seven_days(self):
        # Lote 2f 5: una pregunta sin responder se vuelve a mostrar hasta responderla; una respondida no vuelve.
        self.refill()
        first = [i['item_id'] for i in rapida.brief_next(self.payload())['items']]
        again = [i['item_id'] for i in rapida.brief_next(self.payload())['items']]
        self.assertEqual(again, first, 'sin responder, las mismas preguntas siguen en la reserva')
        for item in rapida.brief_next(self.payload())['items']:
            key, _ = self.key_and_wrong(item)
            rapida.brief_answer(self.payload(item_id=item['item_id'], selected_option_id=key))
        now = _time.time_ns()
        with patch('learnscience.rapida.time.time_ns', return_value=now + 8 * DAY_NS):
            back = [i['item_id'] for i in rapida.brief_next(self.payload())['items'] if i['item_id'] in first]
        self.assertEqual(back, [], 'una pregunta respondida no vuelve, ni a los 8 días')

    # 6. Responder: acierto, fallo con su porqué; sin escritura de evidencia.
    def test_answer_grades_with_key_and_writes_no_evidence(self):
        self.refill()
        item = rapida.brief_next(self.payload())['items'][0]
        key, wrong = self.key_and_wrong(item)
        before = self.events_snapshot()
        ok = rapida.brief_answer(self.payload(item_id=item['item_id'], selected_option_id=key))
        self.assertEqual(ok['status'], 'CORRECT')
        self.assertEqual(ok['explanation'], 'Precio por kg 15; 5 × 15 = 75.')
        self.assertEqual(self.events_snapshot(), before, 'la sesión rápida no escribe intentos ni respuestas de diagnóstico')
        again = rapida.brief_answer(self.payload(item_id=item['item_id'], selected_option_id=wrong))
        self.assertEqual(again['status'], 'CORRECT', 'un reintento devuelve el mismo resultado (idempotente)')

    # Lote 2f 3 (reescrito en 2f 5): una pregunta respondida no vuelve a servirse, así que no puede calificarse con
    # una respuesta vieja. Un reintento de la misma respuesta devuelve el resultado guardado.
    def test_answered_item_is_not_served_again_and_keeps_its_result(self):
        self.refill()
        now = _time.time_ns()
        first = rapida.brief_next(self.payload())['items'][0]
        key, wrong = self.key_and_wrong(first)
        ok = rapida.brief_answer(self.payload(item_id=first['item_id'], selected_option_id=key))
        self.assertEqual(ok['status'], 'CORRECT')
        with patch('learnscience.rapida.time.time_ns', return_value=now + 8 * DAY_NS):
            served = [i for i in rapida.brief_next(self.payload())['items'] if i['item_id'] == first['item_id']]
            self.assertEqual(served, [], 'una pregunta respondida no vuelve a servirse')
            again = rapida.brief_answer(self.payload(item_id=first['item_id'], selected_option_id=wrong))
        self.assertEqual(again['status'], 'CORRECT', 'un reintento devuelve el resultado guardado (idempotente)')

    # Lote 2f 5: la reserva no se congela. Las preguntas ya respondidas se retiran al rellenar, así que tras
    # contestar la reserva vuelve a llenarse (antes, 12 preguntas guardadas bloqueaban el relleno para siempre).
    def test_refill_is_not_frozen_by_answered_items(self):
        self.model_items = [raw_item('a', prompt='Pregunta uno (a)'), raw_item('b', prompt='Pregunta dos (b)'), raw_item('c', prompt='Pregunta tres (c)'), raw_item('a', prompt='Pregunta cuatro (a)'), raw_item('b', prompt='Pregunta cinco (b)'), raw_item('c', prompt='Pregunta seis (c)')]
        self.assertEqual(self.refill()['added'], 6)
        for ronda in range(3):
            while True:  # responde todo lo que se sirva hasta que no quede nada que servir
                served = rapida.brief_next(self.payload())['items']
                if not served:
                    break
                for item in served:
                    key, _ = self.key_and_wrong(item)
                    rapida.brief_answer(self.payload(item_id=item['item_id'], selected_option_id=key))
            self.model_items = [raw_item('a', prompt=f'Ronda {ronda} nueva a'), raw_item('b', prompt=f'Ronda {ronda} nueva b'), raw_item('c', prompt=f'Ronda {ronda} nueva c'), raw_item('a', prompt=f'Ronda {ronda} nueva d'), raw_item('b', prompt=f'Ronda {ronda} nueva e'), raw_item('c', prompt=f'Ronda {ronda} nueva f')]
            result = self.refill()
            self.assertEqual(result.get('added'), 6, f'tras responder la reserva debe volver a llenarse (ronda {ronda}): {result}')

    def test_wrong_answer_shows_saved_why(self):
        self.refill()
        item = rapida.brief_next(self.payload())['items'][0]
        key, wrong = self.key_and_wrong(item)
        res = rapida.brief_answer(self.payload(item_id=item['item_id'], selected_option_id=wrong))
        self.assertEqual(res['status'], 'MISCONCEPTION')
        self.assertTrue(res['why'], 'el porqué guardado de la opción equivocada sale tras responder')
        self.assertEqual(res['correct_option_id'], key)

    def test_answer_rejects_other_goal_and_unknown_option(self):
        self.refill()
        item = rapida.brief_next(self.payload())['items'][0]
        with self.assertRaises(ValueError):
            rapida.brief_answer(self.payload(goal_id='otra', item_id=item['item_id'], selected_option_id='a'))
        with self.assertRaises(ValueError):
            rapida.brief_answer(self.payload(item_id=item['item_id'], selected_option_id='z'))

    # 7. La sesión rápida (siguiente y respuesta) no llama al modelo.
    def test_quick_session_makes_no_model_call(self):
        self.refill()
        self.model_calls.clear()
        with patch.object(app, 'gemini', side_effect=self.fake_model):
            items = rapida.brief_next(self.payload())['items']
            for it in items:
                rapida.brief_answer(self.payload(item_id=it['item_id'], selected_option_id=self.key_and_wrong(it)[1]))
        self.assertEqual(self.model_calls, [], 'cero llamadas al modelo durante la sesión rápida')

    # 8. Estado: cuota y reserva para Hoy.
    def test_status_reports_reserve_and_quota(self):
        self.assertEqual(rapida.brief_status(self.payload())['reserve'], 0)
        self.refill()
        st = rapida.brief_status(self.payload())
        self.assertEqual((st['reserve'], st['can_refill']), (3, True))

    # 9. La reserva nunca pasa de BRIEF_MAX: con preguntas vistas se rellena hasta el tope y luego se para.
    def test_reserve_never_exceeds_limit(self):
        # Lote 2f 5: la reserva cuenta solo las preguntas sin responder; las respondidas se retiran al rellenar.
        for i in range(6):
            self.model_items = [raw_item(n, prompt='Pregunta ' + str(i) + n + ' sobre el tema ' + n) for n in 'abc']
            self.refill()
            for item in rapida.brief_next(self.payload())['items']:
                key, _ = self.key_and_wrong(item)
                rapida.brief_answer(self.payload(item_id=item['item_id'], selected_option_id=key))
            open_items = [i for i in self.memory.load_brief_items(self.profile, self.goal) if i['result'] is None]
            self.assertLessEqual(len(open_items), rapida.BRIEF_MAX)
        self.assertEqual(len(open_items), 0, 'tras responder todo no quedan preguntas abiertas')


    # Lote 2e 13: una llamada pide hasta seis preguntas, con varios ángulos por tema y sin repetir enunciados.
    def test_refill_asks_up_to_six_with_several_angles(self):
        self.model_items = [raw_item(n, prompt=f'Tema {n}, ángulo {k}: ¿qué pasa con la pieza en el caso {k}?') for k in range(2) for n in 'abc']
        self.model_items.append(raw_item('a', prompt='Tema a, ángulo extra: ¿qué cambia si la base es mayor?'))
        self.model_items.append(raw_item('b', prompt='Tema b, ángulo extra: ¿qué cambia si el tiempo es menor?'))
        out = self.refill()
        self.assertEqual(len(self.model_calls), 1, 'una sola llamada al modelo')
        self.assertIn('hasta ' + str(rapida.BRIEF_REFILL) + ' preguntas', self.model_calls[0], 'la petición pide hasta seis')
        self.assertEqual(out['added'], 6, 'se guardan seis preguntas de una llamada')
        stored = self.memory.load_brief_items(self.profile, self.goal)
        self.assertEqual(len(stored), 6)
        self.assertGreaterEqual(len({i['node_id'] for i in stored}), 3, 'las preguntas reparten los temas enseñados')
        self.assertEqual(len({i['public']['prompt'] for i in stored}), 6, 'ningún enunciado se repite')

    # Lote 2e 13: el mismo enunciado no se guarda dos veces, ni en la misma llamada.
    def test_refill_drops_repeated_prompts(self):
        self.model_items = [raw_item('a', prompt='Mismo enunciado de prueba'), raw_item('b', prompt='Mismo  enunciado de prueba'),
                            raw_item('c', prompt='Otro enunciado distinto')]
        out = self.refill()
        self.assertEqual(out['added'], 2, 'el enunciado repetido (aun con otro espacio) se descarta')

    # Lote 2e 13: la reserva no va en la copia de seguridad del perfil; restaurar una copia no falla y la reserva se regenera.
    def test_restore_backup_without_reserve_does_not_fail(self):
        self.refill()
        self.assertGreaterEqual(rapida.brief_status(self.payload())['reserve'], 3)
        backup = self.memory.export(self.profile)
        self.assertNotIn('brief', json.dumps(backup, ensure_ascii=False).lower(), 'la copia no lleva la reserva de preguntas rápidas')
        other = self.memory.create_profile('Restaurado')['profile_id']
        self.memory.restore(other, backup)
        self.assertEqual(self.memory.load_brief_items(other, self.goal), [], 'la reserva se regenera, no se restaura')
        self.assertEqual(rapida.brief_status({'profile_id': other, 'goal_id': self.goal})['reserve'], 0)
        # restore_hardening_v1 (lote 6, punto 7): el respaldo no trae esta meta, así que su reserva se borra al restaurar.
        self.memory.restore(self.profile, backup)
        self.assertEqual(rapida.brief_status(self.payload())['reserve'], 0, 'una meta ausente del respaldo pierde su reserva al restaurar')
        # Si el respaldo sí trae la meta, su reserva se conserva.
        self.refill()
        with_goal = copy.deepcopy(backup)
        with_goal['store']['goals'] = [{'id': self.goal, 'name': 'Pintura', 'nodes': [], 'events': []}]
        self.memory.restore(self.profile, with_goal)
        self.assertGreaterEqual(rapida.brief_status(self.payload())['reserve'], 3, 'si el respaldo trae la meta, su reserva se conserva')


if __name__ == '__main__':
    unittest.main()
