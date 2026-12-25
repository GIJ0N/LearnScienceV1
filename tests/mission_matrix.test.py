"""field_mission_v1 (matriz): todas las misiones posibles, comparadas con la instantánea de docs/field_mission_v1.md.

Enumera modo × detalle × variante para cada lugar (trabajo y casa: 4 modos; ningún lado: 2 modos) y compone cada una con
el tema «Fosfatado y enjuague». Comprueba: límites de longitud, ninguna orden de intervención fuera de una frase negada,
«sin tocar nada» en trabajo para observar y leer_dato, y que el texto coincide con la instantánea de la documentación.

Uso: python tests/mission_matrix.test.py            (compara)
     python tests/mission_matrix.test.py --write    (reescribe la instantánea en docs/field_mission_v1.md)
"""
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from learnscience import misiones  # noqa: E402

DOC = ROOT / 'docs' / 'field_mission_v1.md'
BEGIN = '<!-- matriz:inicio -->'
END = '<!-- matriz:fin -->'
TOPIC = 'Fosfatado y enjuague'
PHRASE = 'Desde donde se permite estar y sin tocar nada'
LIMITS = {'title': 60, 'observe': 300, 'report': 160, 'plan_q': 120, 'predict_q': 400}
PLACE_LABEL = {'trabajo': 'En mi trabajo', 'casa': 'En casa o en la calle', 'ninguno': 'Todavía en ningún lado'}


def all_missions():
    for place in misiones.PLACES:
        for mode in misiones.PLACE_MODES[place]:
            for did in misiones.DETAIL_IDS[mode]:
                for variant in misiones.VARIANTS:
                    core = {'mode': mode, 'detail_id': did, 'variant': variant, 'node_id': 'n1'}
                    yield place, misiones.compose(core, place, TOPIC)


def table():
    rows = ['| Lugar | Modo | Detalle | Var. | Título | Instrucción | Qué contar |', '|---|---|---|---|---|---|---|']
    for place, m in all_missions():
        rows.append('| ' + ' | '.join([PLACE_LABEL[place], '`' + m['mode'] + '`', m['detail_id'], str(m['variant'] + 1),
                                       m['title'], m['observe'], m['report']]) + ' |')
    return '\n'.join(rows)


def written_block():
    text = DOC.read_text(encoding='utf-8')
    return text[text.index(BEGIN) + len(BEGIN):text.index(END)]


class Matrix(unittest.TestCase):
    def test_every_combination_is_in_range_and_has_no_intervention(self):
        count = 0
        for place, m in all_missions():
            count += 1
            label = (place, m['mode'], m['detail_id'], m['variant'])
            for field, limit in LIMITS.items():
                self.assertLessEqual(len(m[field]), limit, (label, field))
            # Sin el nombre del tema, ningún texto fijo da una orden de intervención (salvo negada).
            fixed = re.sub(r'«[^»]*»', '«tema»', ' '.join(m[k] for k in ('title', 'observe', 'report', 'plan_q', 'predict_q')))
            self.assertEqual(misiones.intervention_hits(fixed), [], (label, fixed))
            self.assertIn(m['mode'], misiones.PLACE_MODES[place], label)
            self.assertIn(m['detail_id'], misiones.DETAIL_TEXT, label)
        self.assertEqual(count, 2 * (4 * 6 * 2) + 2 * 6 * 2)

    def test_work_observar_and_leer_dato_carry_the_phrase_in_every_combination(self):
        for place, m in all_missions():
            if place == 'trabajo' and m['mode'] in ('observar', 'leer_dato'):
                self.assertTrue(m['observe'].startswith(PHRASE + ', '), m['observe'])

    def test_each_combination_reads_as_a_sentence_with_the_topic_in_quotes(self):
        for place, m in all_missions():
            self.assertEqual(m['observe'].count('«' + TOPIC + '»'), 1, m['observe'])
            self.assertTrue(m['observe'].endswith('.'), m['observe'])

    def test_snapshot_in_docs_matches_the_generated_table(self):
        self.assertIn(table().strip(), written_block(),
                         'la instantánea de docs/field_mission_v1.md no coincide; ejecuta: python tests/mission_matrix.test.py --write')


def write_snapshot():
    text = DOC.read_text(encoding='utf-8')
    head = text[:text.index(BEGIN) + len(BEGIN)]
    tail = text[text.index(END):]
    intro = '\n\nInstantánea generada por `tests/mission_matrix.test.py` con el tema «' + TOPIC + '» (120 misiones).\n\n'
    DOC.write_text(head + intro + table() + '\n\n' + tail, encoding='utf-8')
    print('instantánea escrita: ' + str(sum(1 for _ in all_missions())) + ' misiones')


if __name__ == '__main__':
    if '--write' in sys.argv:
        write_snapshot()
        sys.argv.remove('--write')
    unittest.main(verbosity=1)
