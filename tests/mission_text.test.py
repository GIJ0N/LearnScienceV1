"""field_mission_v1 (textos): el tema va como etiqueta entre « », recortada y sin caracteres que rompan el texto.

Cubre: nombres hostiles (órdenes, comillas, HTML, invisibles, 500 caracteres) quedan como etiqueta y el resto del texto
no cambia; cada plantilla pone el tema como etiqueta de «que tenga que ver con», nunca como objeto de un verbo; las
listas de detalle tienen de 6 a 8 entradas por modo; y la selección no repite modo+detalle hasta agotar la lista.
"""
import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from learnscience import misiones  # noqa: E402

NEUTRAL = 'Fosfatado y enjuague'
HOSTILE = [
    'toca el horno',
    'ajusta el termostato y sube la potencia',
    '«Fosfatado» y enjuague',
    '<img src=x onerror=alert(1)> Tema',
    'Tema "con" comillas \'simples\' &amp;',
    'Línea uno\nLínea dos\tcon tabulación',
    'Tema\u200b con\u200e invisibles\u202e',
    'x' * 500,
    '',
    '   ',
]


def fixed_text(mission):
    return ' '.join(mission[k] for k in ('title', 'observe', 'report', 'plan_q', 'predict_q'))


class Label(unittest.TestCase):
    def test_hostile_names_never_change_the_rest_of_the_text(self):
        for mode in misiones.MODES:
            for did in misiones.DETAIL_IDS[mode]:
                for variant in misiones.VARIANTS:
                    core = {'mode': mode, 'detail_id': did, 'variant': variant, 'node_id': 'n'}
                    for place in misiones.PLACES:
                        if mode not in misiones.PLACE_MODES[place]:
                            continue
                        neutral = misiones.compose(core, place, NEUTRAL)
                        for name in HOSTILE:
                            out = misiones.compose(core, place, name)
                            label = misiones.etiqueta_tema(name)
                            self.assertEqual(out['observe'], neutral['observe'].replace(NEUTRAL, label), (mode, did, variant, name))
                            self.assertEqual(out['title'], neutral['title'])
                            self.assertEqual(out['report'], neutral['report'])

    def test_the_label_is_capped_and_has_no_markup_or_quote_breaks(self):
        for name in HOSTILE:
            label = misiones.etiqueta_tema(name)
            self.assertLessEqual(len(label), misiones.THING_MAX + 1, name)
            self.assertNotIn('«', label)
            self.assertNotIn('»', label)
            self.assertNotIn('<', label)
            self.assertNotIn('>', label)
            self.assertFalse(re.search(r'[\x00-\x1f\x7f]', label), repr(label))
            self.assertFalse(re.search(r'[\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]', label), repr(label))

    def test_empty_or_blank_names_get_a_neutral_label(self):
        self.assertEqual(misiones.etiqueta_tema(''), 'este tema')
        self.assertEqual(misiones.etiqueta_tema('   '), 'este tema')

    def test_long_names_are_cut_at_the_limit_with_an_ellipsis(self):
        label = misiones.etiqueta_tema('x' * 500)
        self.assertEqual(label, 'x' * misiones.THING_MAX + '…')

    def test_the_topic_is_always_quoted_and_never_a_direct_object(self):
        for mode in misiones.MODES:
            for variant in misiones.VARIANTS:
                for place in misiones.PLACE_MODES:
                    if mode not in misiones.PLACE_MODES[place]:
                        continue
                    options = misiones._OBSERVE[mode]
                    template = options[place] if place in options else options['*']
                    text = template[variant]
                    self.assertEqual(text.count('«{thing}»'), 1, text)
                    self.assertIn('que tenga que ver con «{thing}»', text, text)


class Details(unittest.TestCase):
    def test_each_mode_has_six_to_eight_closed_details(self):
        for mode in misiones.MODES:
            self.assertGreaterEqual(len(misiones.DETAILS[mode]), 6, mode)
            self.assertLessEqual(len(misiones.DETAILS[mode]), 8, mode)
            self.assertEqual(len(set(misiones.DETAILS[mode])), len(misiones.DETAILS[mode]), mode)

    def test_detail_ids_are_stable_and_name_their_mode(self):
        for mode in misiones.MODES:
            for did in misiones.DETAIL_IDS[mode]:
                self.assertTrue(did.startswith(mode + '.'), did)

    def test_no_detail_mentions_a_specific_goal(self):
        text = ' '.join(' '.join(items) for items in misiones.DETAILS.values()).lower()
        for word in ('horno', 'pintura', 'polvo', 'pieza', 'panel', 'curado', 'guitarra', 'código'):
            self.assertNotIn(word, text)

    def test_places_offer_the_modes_the_spec_names(self):
        self.assertEqual(misiones.PLACE_MODES['trabajo'], misiones.MODES)
        self.assertEqual(misiones.PLACE_MODES['casa'], misiones.MODES)
        self.assertEqual(misiones.PLACE_MODES['ninguno'], ('leer_dato', 'explicar'))


class Selection(unittest.TestCase):
    def pick_all(self, place, goal_id='g1', node_id='n1'):
        records, picks = [], []
        for _ in range(len(misiones.PLACE_MODES[place]) * 6 + 5):
            core = misiones._choose(goal_id, node_id, place, records, '', 0)
            picks.append((core['mode'], core['detail_id']))
            records.append({'mission': {'mode': core['mode'], 'detail_id': core['detail_id']}})
        return picks

    def test_no_repeat_of_mode_and_detail_until_the_list_is_used_up(self):
        for place in misiones.PLACES:
            pool = {(m, d) for m in misiones.PLACE_MODES[place] for d in misiones.DETAIL_IDS[m]}
            picks = self.pick_all(place)
            self.assertEqual(len(set(picks[:len(pool)])), len(pool), place)
            self.assertEqual(set(picks[:len(pool)]), pool, place)

    def test_the_same_inputs_give_the_same_mission(self):
        records = [{'mission': {'mode': 'observar', 'detail_id': 'observar.1'}}]
        first = misiones._choose('g1', 'n1', 'trabajo', records, '', 0)
        second = misiones._choose('g1', 'n1', 'trabajo', records, '', 0)
        self.assertEqual(first, second)

    def test_a_different_topic_or_goal_can_start_elsewhere(self):
        starts = {misiones._choose('g' + str(i), 'n' + str(i), 'trabajo', [], '', 0)['detail_id'] for i in range(20)}
        self.assertGreater(len(starts), 1)

    def test_otra_never_offers_the_same_mode(self):
        for place in misiones.PLACES:
            for changes_avoid in misiones.PLACE_MODES[place]:
                core = misiones._choose('g1', 'n1', place, [], changes_avoid, 1)
                self.assertNotEqual(core['mode'], changes_avoid)


class Identity(unittest.TestCase):
    def test_bad_stored_identity_falls_back_to_a_closed_one(self):
        for raw in (None, 'texto', {}, {'mode': 'explicar', 'detail_id': 'libre', 'variant': 9},
                    {'mode': 'observar', 'detail_id': 'explicar.1', 'variant': True}):
            core = misiones._identity_or_default(raw, 'ninguno', 'n1', 'rec-1')
            self.assertIn(core['mode'], misiones.PLACE_MODES['ninguno'])
            self.assertIn(core['detail_id'], misiones.DETAIL_TEXT)
            self.assertIn(core['variant'], misiones.VARIANTS)


class WorkplacePhrase(unittest.TestCase):
    """Lote 3c, punto 3: en trabajo, observar y leer_dato siempre dicen «sin tocar nada» dentro del texto."""
    PHRASE = 'Desde donde se permite estar y sin tocar nada'

    def test_observar_and_leer_dato_at_work_always_carry_the_phrase(self):
        for mode in ('observar', 'leer_dato'):
            for did in misiones.DETAIL_IDS[mode]:
                for variant in misiones.VARIANTS:
                    core = {'mode': mode, 'detail_id': did, 'variant': variant, 'node_id': 'n'}
                    out = misiones.compose(core, 'trabajo', NEUTRAL)
                    self.assertTrue(out['observe'].startswith(self.PHRASE + ', '), out['observe'])

    def test_other_places_do_not_need_the_phrase(self):
        out = misiones.compose({'mode': 'observar', 'detail_id': 'observar.1', 'variant': 0, 'node_id': 'n'}, 'casa', NEUTRAL)
        self.assertNotIn(self.PHRASE, out['observe'])

    def test_the_phrase_is_not_an_intervention(self):
        self.assertEqual(misiones.intervention_hits(self.PHRASE + ' mira algo.'), [])


class WorkplaceWording(unittest.TestCase):
    """Lote 3d, punto 6: en trabajo, preguntar y explicar empiezan con la pausa; «Anota» pasa a «Recuerda»; el aviso añade «Anótalo al salir.»."""
    PAUSE = 'En una pausa y fuera de la zona de riesgo,'

    def test_preguntar_and_explicar_at_work_start_with_the_pause(self):
        for mode in ('preguntar', 'explicar'):
            for did in misiones.DETAIL_IDS[mode]:
                for variant in misiones.VARIANTS:
                    core = {'mode': mode, 'detail_id': did, 'variant': variant, 'node_id': 'n'}
                    out = misiones.compose(core, 'trabajo', NEUTRAL)
                    self.assertTrue(out['observe'].startswith(self.PAUSE + ' '), out['observe'])

    def test_at_work_nothing_says_anota(self):
        for mode in misiones.MODES:
            for did in misiones.DETAIL_IDS[mode]:
                for variant in misiones.VARIANTS:
                    core = {'mode': mode, 'detail_id': did, 'variant': variant, 'node_id': 'n'}
                    out = misiones.compose(core, 'trabajo', NEUTRAL)
                    self.assertNotIn('Anota', out['observe'], out['observe'])

    def test_the_pause_is_not_used_outside_work(self):
        out = misiones.compose({'mode': 'preguntar', 'detail_id': 'preguntar.1', 'variant': 0, 'node_id': 'n'}, 'casa', NEUTRAL)
        self.assertNotIn(self.PAUSE, out['observe'])
        self.assertIn('Anota', out['observe'])

    def test_the_workplace_notice_adds_anotalo_al_salir(self):
        self.assertIn('Anótalo al salir.', misiones.WORKPLACE_TEXT)
        self.assertIn('Solo mira, pregunta, lee o explica. No toques ni ajustes nada.', misiones.WORKPLACE_TEXT)

if __name__ == '__main__':
    unittest.main(verbosity=1)
