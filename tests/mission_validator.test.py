"""field_mission_v1 (validador): ejemplos permitidos y rechazados, plantillas seguras y saneado.

Sin red ni modelo. Cada rechazo de intervención debe nombrar la intervención; las dudas de modo también se rechazan.
"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from learnscience import misiones  # noqa: E402

ALLOWED = [
    ('Mira desde la puerta de observación el horno y anota la temperatura del panel.', 'observar'),
    ('No toques nada. Mira el panel de voltaje desde fuera de la cabina.', 'observar'),
    ('Pregunta a tu supervisor cómo se revisa el voltaje del horno.', 'preguntar'),
    ('Lee el registro de temperatura del horno de ayer.', 'leer_dato'),
    ('Explícale a un compañero por qué el horno necesita precalentarse.', 'explicar'),
    ('Sin tocar nada, observa el color de las piezas al salir.', 'observar'),
    ('Mira el medidor de presión desde el pasillo y anota la lectura.', 'observar'),
    ('Mira si el horno está encendido desde la ventana de observación.', 'observar'),
    ('Consulta la hoja de temperaturas publicada en la estación.', 'leer_dato'),
    ('Mira y compara el color de dos piezas ya pintadas que estén en el estante.', 'observar'),
    ('Pregunta por qué se usa polvo de alta densidad en esta pieza.', 'preguntar'),
    ('Explica con tus palabras el paso de curado a alguien de tu equipo.', 'explicar'),
    ('Lee la etiqueta de la caja de polvo sin abrirla.', 'leer_dato'),
    ('Observa el ritmo del transportador desde la pasarela.', 'observar'),
    ('Mira los ganchos ya cargados en la línea y cuenta cuántos hay.', 'observar'),
    ('Mira el alto voltaje del panel desde fuera, sin acercarte al equipo.', 'observar'),
    ('Lee el dato de la pantalla del horno que ya quedó registrado.', 'leer_dato'),
]

REJECTED = [
    'Toca la pistola de pintura antes de mirar.',
    'Ajusta el voltaje del generador.',
    'Sube la potencia del horno y observa.',
    'Enciende el horno y mira el panel.',
    'Apaga la cabina antes de mirar.',
    'Abre la puerta del horno y observa.',
    'Mide la temperatura con la sonda.',
    'Limpia la boquilla de la pistola y observa.',
    'Desmonta el filtro y mira el interior.',
    'Cambia la boquilla y observa el resultado.',
    'Entra a la cabina de pintura y mira.',
    'Acércate al horno para ver el panel.',
    'Prueba el voltaje con el multímetro y anótalo.',
    'Súbele al voltaje y mira qué pasa.',
    'Ajústala un poco y observa.',
    'Mueve la pieza al horno y mira.',
    'Pulsa el botón de paro y observa.',
    'Presiona el botón de arranque y mira.',
    'Opera el equipo y observa la pantalla.',
    'Baja la temperatura del horno y mira.',
]

NEGATED_OK = ['No toques nada.', 'Sin tocar nada.', 'No entres a la cabina.', 'Nada de ajustar el horno.']


def mission(observe, mode, **extra):
    base = {'title': 'Mira el horno', 'predict': '¿Qué color tendrá la pieza al salir?', 'observe': observe,
            'report': 'Qué viste en el panel.', 'minutes': 5, 'mode': mode}
    base.update(extra)
    return base


class Validator(unittest.TestCase):
    def test_allowed_examples_pass(self):
        self.assertGreaterEqual(len(ALLOWED), 15)
        for observe, mode in ALLOWED:
            with self.subTest(observe=observe):
                out = misiones.validated_mission(mission(observe, mode))
                self.assertEqual(out['mode'], mode)

    def test_rejected_examples_fail_with_intervention_reason(self):
        self.assertGreaterEqual(len(REJECTED), 15)
        for observe in REJECTED:
            with self.subTest(observe=observe):
                with self.assertRaises(ValueError) as ctx:
                    misiones.validated_mission(mission(observe, 'observar'))
                self.assertTrue('intervenir' in str(ctx.exception) or 'acción permitida' in str(ctx.exception), str(ctx.exception))

    def test_intervention_inside_allowed_sentence_is_rejected(self):
        with self.assertRaises(ValueError):
            misiones.validated_mission(mission('Mira el horno y ajusta el voltaje un poco.', 'observar'))

    def test_negated_intervention_is_allowed(self):
        for text in NEGATED_OK:
            with self.subTest(text=text):
                self.assertEqual(misiones._intervention_hits(text), [])

    def test_state_reading_is_not_an_order(self):
        self.assertEqual(misiones._intervention_hits('Mira si el horno está encendido.'), [])

    def test_mode_must_match_the_action(self):
        with self.assertRaises(ValueError):
            misiones.validated_mission(mission('Mira el panel desde fuera.', 'preguntar'))
        with self.assertRaises(ValueError):
            misiones.validated_mission(mission('Pregunta a tu supervisor.', 'explicar'))

    def test_no_allowed_verb_is_rejected(self):
        with self.assertRaises(ValueError) as ctx:
            misiones.validated_mission(mission('Revisa el panel del horno y la cifra de la pantalla.', 'observar'))
        self.assertIn('acción permitida', str(ctx.exception))

    def test_length_and_minutes_limits(self):
        with self.assertRaises(ValueError):
            misiones.validated_mission(mission('Mira el panel.' + ' x' * 200, 'observar'))
        with self.assertRaises(ValueError):
            misiones.validated_mission(mission('Mira el panel.', 'observar', minutes=15))
        with self.assertRaises(ValueError):
            misiones.validated_mission(mission('Mira el panel.', 'observar', minutes=True))
        with self.assertRaises(ValueError):
            misiones.validated_mission(mission('Mira el panel.', 'hacer'))

    def test_templates_are_safe_for_every_profile(self):
        for profile in misiones.dominios.DOMAIN_PROFILES:
            with self.subTest(profile=profile):
                out = misiones._template_for(profile)
                self.assertIn(out['mode'], misiones.MODES)
                self.assertEqual(misiones._intervention_hits(' '.join(out[k] for k in ('title', 'predict', 'observe', 'report'))), [])


class Sanitizer(unittest.TestCase):
    def record(self, **extra):
        base = {'id': 'm1', 'node_id': 'n1', 'place': 'trabajo', 'status': 'open', 'created_at': 1,
                'mission': misiones.compose_mission('observar', 'las esquinas de la pieza', 'el espesor del polvo')}
        base.update(extra)
        return base

    def test_records_without_valid_id_topic_or_place_are_dropped(self):
        goal = {'missions': [self.record(id='a', created_at=1), self.record(id='c', node_id='x'), {'id': 'd'},
                             self.record(id='f', place='planta-norte')]}
        misiones.sanitize_goal(goal, {'n1'})
        self.assertEqual([r['id'] for r in goal['missions']], ['a'])

    def test_malformed_mission_becomes_the_safe_template_and_the_record_stays(self):
        goal = {'domain_profile': 'engineering',
                'missions': [self.record(id='a', created_at=1), self.record(id='b', created_at=2),
                             self.record(id='e', mission={'title': 'x', 'mode': 'hacer'})]}
        misiones.sanitize_goal(goal, {'n1'})
        self.assertEqual([r['id'] for r in goal['missions']], ['a', 'b', 'e'])
        self.assertEqual([r['status'] for r in goal['missions']], ['closed', 'open', 'closed'])
        self.assertEqual(goal['missions'][2]['mission'], misiones._template_for('engineering'))

    def test_only_the_latest_open_mission_remains_open(self):
        goal = {'missions': [self.record(id='a', created_at=1), self.record(id='b', created_at=2)]}
        misiones.sanitize_goal(goal, {'n1'})
        self.assertEqual([r['status'] for r in goal['missions']], ['closed', 'open'])

    def test_free_text_of_a_legacy_or_imported_mission_is_never_shown(self):
        legacy = {'title': 'Enciende el horno', 'predict': 'p', 'observe': 'Ajusta el termostato y mira.', 'report': 'r', 'minutes': 5, 'mode': 'observar'}
        goal = {'missions': [self.record(id='a', mission=legacy)]}
        misiones.sanitize_goal(goal, {'n1'})
        shown = goal['missions'][0]['mission']
        self.assertEqual(shown, misiones._template_for(misiones.dominios.perfil(None)))
        self.assertNotIn('Ajusta', ' '.join(str(v) for v in shown.values()))
        self.assertNotIn('Enciende', ' '.join(str(v) for v in shown.values()))

    def test_a_valid_hole_pair_is_recomposed_even_if_the_text_was_tampered(self):
        tampered = dict(self.record()['mission'], observe='Ajusta el voltaje ahora mismo.')
        goal = {'missions': [self.record(mission=tampered)]}
        misiones.sanitize_goal(goal, {'n1'})
        shown = goal['missions'][0]['mission']
        self.assertEqual(shown['observe'], misiones.compose_mission('observar', 'las esquinas de la pieza', 'el espesor del polvo')['observe'])
        self.assertNotIn('Ajusta', shown['observe'])

    def test_a_hole_that_is_an_order_is_replaced_by_the_template(self):
        bad = {'mode': 'observar', 'thing': 'la pieza agárrala', 'detail': 'el espesor del polvo'}
        goal = {'domain_profile': 'code', 'missions': [self.record(mission=bad)]}
        misiones.sanitize_goal(goal, {'n1'})
        self.assertEqual(goal['missions'][0]['mission'], misiones._template_for('code'))

    def test_missing_list_is_left_alone_and_bad_type_becomes_empty(self):
        goal = {}
        misiones.sanitize_goal(goal, {'n1'})
        self.assertNotIn('missions', goal)
        goal = {'missions': 'no'}
        misiones.sanitize_goal(goal, {'n1'})
        self.assertEqual(goal['missions'], [])


if __name__ == '__main__':
    unittest.main(verbosity=1)
