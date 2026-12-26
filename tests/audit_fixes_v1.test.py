"""audit_fixes_v1: correcciones de la auditoría final que se verifican sobre el código fuente.

Cubre los puntos 1, 4, 9 a 15 de la auditoría. Los puntos 2, 3, 5 a 8 están en tests/latex_coverage.test.js.
No contacta ningún proveedor: lee web/, app.js, learnscience/ y los documentos.
"""
import re
import shutil
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import app_legacy as app  # noqa: E402
from learnscience import core, mapa, motor  # noqa: E402


def part(name):
    return (ROOT / 'web' / name).read_text(encoding='utf-8')


class HintRendersRich(unittest.TestCase):
    def test_hint_text_goes_through_richinto(self):
        src = part('85-sesion-diaria.js')
        self.assertIn("richInto(x,'Pista (cuenta como ayuda): '", src)
        self.assertNotIn("x.textContent='Pista (cuenta como ayuda)", src)

    def test_make_hint_prompt_carries_rich_note(self):
        calls = []
        original = app.proveedor.gemini
        app.proveedor.gemini = lambda prompt, schema, tokens: calls.append(prompt) or {'hint': 'Mira el dato de la fuerza.'}
        try:
            app.make_hint({'goal': 'Física', 'name': 'Fuerza', 'level': 1, 'question': {'prompt': 'Calcula F', 'reference': 'F=m a'}})
        finally:
            app.proveedor.gemini = original
        self.assertTrue(calls and core.RICH_NOTE.strip()[:40] in calls[0], 'el prompt de la pista lleva RICH_NOTE')


class ModelTextUsesX(unittest.TestCase):
    # Campos del modelo que deben pasar por X() (texto con $...$ interpretado). Si vuelven a E(), la regresión falla.
    MUST_USE_X = {
        '40-ensenanza-repaso.js': ["X('p',d.reason)"],
        '96-modelo-sistema.js': ["X('p',q.prompt)", "X('small',q.explanation)", "X('p',`${f.name}: ${f.symptom}`)"],
        '55-produccion-retos.js': ["X('p',t.materials.join(', '))", "X('small','Precaución: '+t.safety_note)", "X('p',c.pub.scenario)"],
        '80-tutor-ruta.js': ["X('p',node.outcome)", "X('p',relation.explanation)"],
        '70-mapa-plan-senales.js': ["X('p',t.name)", "X('small',t.review_reason)"],
        '97-idiomas.js': ["X('small',w.example)", "X('p',`${e.fragment}: ${e.type}. ${e.hint}`)"],
        '60-panel-experto.js': ["X('small',comp.criterion)"],
    }

    def test_listed_model_fields_render_through_x(self):
        for name, snippets in self.MUST_USE_X.items():
            src = part(name)
            for snippet in snippets:
                with self.subTest(file=name, snippet=snippet):
                    self.assertIn(snippet, src)

    def test_no_e_call_renders_a_model_field_directly(self):
        pattern = re.compile(r"(?<![A-Za-z_])E\('(?:p|h3|h2|small|strong|summary|li)',\s*(?:[^()]*\.)?(?:prompt|explanation|reason|outcome|scenario|symptom|safety_note|materials|review_reason)\b")
        for path in sorted((ROOT / 'web').glob('[0-9][0-9]-*.js')):
            for m in pattern.finditer(path.read_text(encoding='utf-8')):
                # El síntoma de la bitácora es el registro propio de la persona (dato del aprendiz), no texto del modelo.
                if 'rec.symptom' in m.group(0):
                    continue
                self.fail(f'{path.name} todavía pinta un campo del modelo con E(): {m.group(0)[:80]}')


class DraftsAreBound(unittest.TestCase):
    def test_language_bitacora_and_motor_drafts(self):
        self.assertIn("draftSave(langDp,langDk,text.value)", part('97-idiomas.js'))
        self.assertIn("'bitacora:answer:'+rec.id", part('95-bitacora.js'))
        self.assertIn("'bitacora:debrief:'+rec.id", part('95-bitacora.js'))
        self.assertIn("'motor:notes:'", part('97-motor.js'))


class GoalRelationLabels(unittest.TestCase):
    def test_relation_types_and_states_are_spanish(self):
        base = part('00-base.js')
        for raw, label in [('prerequisite', 'prerrequisito'), ('confirmed', 'confirmada'), ('proposed', 'propuesta')]:
            self.assertIn(f"{raw}:'{label}'", base)
        self.assertIn('goalRelationLabel(relation.type)', part('80-tutor-ruta.js'))
        self.assertNotIn('`${relation.type} · ${relation.status}`', part('80-tutor-ruta.js'))


class DashboardTools(unittest.TestCase):
    def test_motor_card_is_conditional_and_tools_are_folded(self):
        src = part('88-hoy-camino.js')  # lote 1b: las herramientas viven en Más (masView)
        self.assertIn("goal.domain_profile==='motor'", src)
        self.assertIn("'Ajustes y cuenta'", src)  # lote 1b: las herramientas viven en Más
        # lote 1b: Más lista todas las herramientas; ya no se pliegan según el perfil (ver docs/validation.md).
        self.assertIn("min.setAttribute('inputmode','decimal')", part('97-motor.js'))


class MotorDangerParity(unittest.TestCase):
    TERMS = ['electrost', 'pistola', 'solvente', 'thinner', 'disolvente', 'torno', 'fresadora', 'esmeril',
             'amoladora', 'cuchill', 'horno', 'curado', 'alta tension', 'voltaje', 'compresor', 'aire comprimido']

    def js_pattern(self):
        m = re.search(r'const MOTOR_DANGER_RE=/(.*)/;', part('97-motor.js'))
        self.assertIsNotNone(m)
        return m.group(1)

    def test_python_and_js_lists_are_identical(self):
        self.assertEqual(motor.MOTOR_DANGER_RE.pattern, self.js_pattern())

    def test_every_term_is_in_the_list(self):
        pattern = motor.MOTOR_DANGER_RE.pattern
        for term in self.TERMS:
            self.assertIn(term, pattern, term)

    def test_powder_coating_needs_the_safety_note(self):
        self.assertTrue(motor.MOTOR_DANGER_RE.search(motor._fold('pintura en polvo electrostática')))
        self.assertTrue(motor.MOTOR_DANGER_RE.search(motor._fold('recubrimiento en polvo')))
        self.assertFalse(motor.MOTOR_DANGER_RE.search(motor._fold('polvo de talco en la mesa')))


class ReadmeAndErrors(unittest.TestCase):
    def test_readme_uses_powershell_not_set(self):
        text = (ROOT / 'README.md').read_text(encoding='utf-8')
        self.assertIn('$env:LEARNSCIENCE_JUDGE_MODEL', text)
        self.assertIn('setx ', text)
        self.assertNotIn('set LEARNSCIENCE_JUDGE_MODEL', text)

    def test_non_json_messages_are_spanish(self):
        self.assertIn('no es JSON', part('07-explorar-expresiones.js'))
        server = (ROOT / 'learnscience' / 'servidor.py').read_text(encoding='utf-8')
        self.assertIn('no es JSON válido', server)

    def test_start_known_is_wrapped_as_data(self):
        self.assertIn('comun._as_data(known)', (ROOT / 'learnscience' / 'mapa.py').read_text(encoding='utf-8'))
        self.assertIn('START_KNOWN_MAX', (ROOT / 'learnscience' / 'mapa.py').read_text(encoding='utf-8'))


if __name__ == '__main__':
    unittest.main()
