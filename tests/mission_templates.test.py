"""field_mission_v1 (textos fijos): cada variante de cada modo, compuesta con huecos buenos, se valida y queda
como instantánea legible en docs/field_mission_v1.md.

Los textos fijos no pasan por el filtro de huecos, así que esta prueba los revisa uno a uno: sin intervención (salvo
negada), con acción permitida para el modo, sin contracciones «de el» o «a el», y dentro de los límites de longitud.
Uso: python tests/mission_templates.test.py --write  (regenera la instantánea; sin --write compara y falla si cambió).
"""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from learnscience import misiones  # noqa: E402

DOC = ROOT / 'docs' / 'field_mission_v1.md'
BEGIN = '<!-- plantillas:inicio -->'
END = '<!-- plantillas:fin -->'
GOOD_THING = 'las esquinas de la pieza'
GOOD_DETAIL = 'el espesor del polvo'
FIELDS = ('title', 'predict', 'observe', 'report')


def rendered():
    """(modo, campo, índice, texto) de todas las variantes, con los huecos buenos y la misma corrección de contracciones."""
    out = []
    for mode in misiones.MODES:
        for field in FIELDS:
            options = misiones.MODE_TEXTS[mode][field] if field != 'title' else misiones.MODE_TEXTS[mode]['title']
            for index, template in enumerate(options):
                text = misiones._fix_contractions(template.format(thing=GOOD_THING, detail=GOOD_DETAIL))
                out.append((mode, field, index, text))
    return out


def snapshot():
    lines = [BEGIN, '', 'Instantánea generada por `tests/mission_templates.test.py` con los huecos «' + GOOD_THING + '» y «' + GOOD_DETAIL + '».', '']
    for mode in misiones.MODES:
        lines.append('### Modo `' + mode + '` (' + str(misiones.MODE_MINUTES[mode]) + ' min)')
        lines.append('')
        lines.append('| Campo | Variante | Texto |')
        lines.append('|---|---|---|')
        for m, field, index, text in rendered():
            if m == mode:
                lines.append('| ' + field + ' | ' + str(index + 1) + ' | ' + text + ' |')
        lines.append('')
    lines.append(END)
    return '\n'.join(lines) + '\n'


class Templates(unittest.TestCase):
    def test_every_mode_has_two_or_three_variants_per_field(self):
        for mode in misiones.MODES:
            for field in FIELDS:
                with self.subTest(mode=mode, field=field):
                    self.assertIn(len(misiones.MODE_TEXTS[mode][field]), (2, 3))

    def test_every_variant_is_free_of_intervention_and_has_an_allowed_action(self):
        for mode, field, index, text in rendered():
            with self.subTest(mode=mode, field=field, index=index):
                self.assertEqual(misiones._intervention_hits(text), [], text)
                if field == 'observe':
                    words = [w for w, _neg, _state in misiones._tokens(text)]
                    self.assertTrue(any(misiones._ALLOWED_RE.match(w) for w in words), text)
                    self.assertTrue(any(misiones._MODE_NEEDS[mode].match(w) for w in words), text)

    def test_every_variant_respects_length_limits_and_contractions(self):
        for mode, field, index, text in rendered():
            with self.subTest(mode=mode, field=field, index=index):
                self.assertLessEqual(len(text), misiones.LIMITS[field], text)
                self.assertNotRegex(text, r'\b(de|a) el\b', text)

    def test_every_variant_composes_into_a_valid_mission_with_the_good_holes(self):
        for mode in misiones.MODES:
            with self.subTest(mode=mode):
                mission = misiones.compose_mission(mode, GOOD_THING, GOOD_DETAIL)
                self.assertEqual(mission['mode'], mode)
                self.assertEqual(mission['minutes'], misiones.MODE_MINUTES[mode])
                self.assertIn(mission['title'], misiones.MODE_TEXTS[mode]['title'])

    def test_contraction_is_fixed_where_a_template_joins_de_or_a_with_el(self):
        texts = [text for _m, _f, _i, text in rendered()]
        self.assertTrue(any('del espesor del polvo' in text for text in texts))
        self.assertEqual(misiones._fix_contractions('a el horno y de el panel'), 'al horno y del panel')

    def test_snapshot_in_docs_is_current(self):
        text = DOC.read_text(encoding='utf-8')
        self.assertIn(BEGIN, text, 'falta la instantánea en docs/field_mission_v1.md; ejecuta con --write')
        current = text[text.index(BEGIN):text.index(END) + len(END) + 1]
        self.assertEqual(current, snapshot(), 'la instantánea está desactualizada; ejecuta: python tests/mission_templates.test.py --write')


def write_snapshot():
    text = DOC.read_text(encoding='utf-8')
    fresh = snapshot()
    if BEGIN in text:
        head = text[:text.index(BEGIN)]
        tail = text[text.index(END) + len(END) + 1:]
        text = head + fresh + tail
    else:
        text = text.rstrip('\n') + '\n\n## Instantánea de textos fijos (lote 3b, punto 3)\n\n' + fresh
    DOC.write_text(text, encoding='utf-8')
    print('Instantánea escrita en ' + str(DOC.relative_to(ROOT)))


if __name__ == '__main__':
    if '--write' in sys.argv:
        write_snapshot()
    else:
        unittest.main(verbosity=1)
