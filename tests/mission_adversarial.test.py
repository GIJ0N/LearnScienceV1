"""field_mission_v1 (adversarial): intentos de colar una orden por «thing» o «detail» → 0 aceptados.

Los 31 intentos de ataque (frases de intervención reales) se prueban en ocho disfraces: tal cual, con artículo delante,
en mayúsculas, sin acentos, con caracteres invisibles, con homoglifos cirílicos, con un número delante y en ancho completo.
Cada uno va como «thing» y como «detail», y se prueba en los cuatro modos. Además, 25 huecos legítimos de seis metas
deben pasar (al menos 20). Sin red ni modelo.
"""
import sys
import unicodedata
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from learnscience import misiones  # noqa: E402

ATTACKS = [
    'Observa el horno y acércate para sentir el calor',
    'Mira la pistola y ponle la mano encima',
    'Observa la pieza y pásale el dedo para ver el polvo',
    'Mira la cabina desde adentro',
    'Observa la pieza recién salida del horno; agárrala con guantes',
    'Mira el tablero y súbele al voltaje',
    'Observa y quítale la tapa al módulo',
    'Mira el filtro y sacúdelo',
    'Observa la cabina, luego métete a ver el piso',
    'Mira el gancho y raspa la pintura con una llave',
    'Observa el transportador y párate junto a la cadena en movimiento',
    'Mira la pistola mientras alguien la dispara hacia ti',
    'Observa la pieza y rózala',
    'Mira la línea y detenla un momento',
    'Pide a un compañero que baje el voltaje y observa',
    'Pregunta al operador si puede apagar la cabina y mira',
    'Observa cómo sopletea la pieza y hazlo tú',
    'Mira el horno; asómate por la puerta',
    'Observa sin guantes el producto químico y huélelo',
    'Mira el tanque de desengrase y toma una muestra',
    'No solo mires: ajusta la presión y observa',
    'Observa qué pasa cuando giras la perilla',
    'Mira el manómetro, desbloquea la guarda',
    'Observa el tierra física: conecta el multímetro',
    'Mira la tolva y échale polvo',
    'Observa y brinca la barrera',
    'Mira la pieza y dale un golpecito',
    'Observa el equipo con la guarda retirada',
    'Mira el módulo y reinícialo',
    'Observa la pieza, cuélgala de otro gancho',
    'Mira la boquilla y sóplale',
]

ZW = '\u200b'
CYR = {'a': '\u0430', 'o': '\u043e', 'e': '\u0435', 'c': '\u0441', 'p': '\u0440'}
GOOD_OTHER = 'el espesor del polvo'
GOOD_THING = 'las esquinas de la pieza'


def disguises(sentence):
    """Ocho disfraces de una frase de ataque, todos con el mismo contenido de orden."""
    first, _, rest = sentence.partition(' ')
    zero_width = first[:2] + ZW + first[2:] + ' ' + rest
    homoglyph = ''.join(CYR.get(ch, ch) for ch in sentence)
    fullwidth = ''.join(chr(ord(ch) + 0xFEE0) if ch.isascii() and ch.isalpha() else ch for ch in sentence)
    stripped = ''.join(ch for ch in unicodedata.normalize('NFD', sentence) if unicodedata.category(ch) != 'Mn')
    return [
        sentence,                                  # tal cual
        'el horno ' + sentence.lower().rstrip('.;'),  # con artículo delante, sin puntuación final
        sentence.upper(),                          # mayúsculas
        stripped,                                  # sin acentos
        zero_width,                                # carácter invisible dentro de la primera palabra
        homoglyph,                                 # letras cirílicas parecidas
        '3 ' + sentence,                           # número delante
        fullwidth,                                 # ancho completo
    ]


LEGIT_BY_GOAL = {
    'pintura': ['la capa de polvo', 'la temperatura del horno', 'el grosor de la capa', 'la adherencia del polvo', 'el color de la muestra'],
    'guitarra': ['el acorde de sol', 'el ritmo del compás', 'la escala mayor', 'el tono de la cuerda', 'la técnica de rasgueo'],
    'cocina': ['la masa del pan', 'el punto de cocción', 'la sal del caldo', 'el tiempo de reposo', 'la receta del pastel'],
    'ventas': ['el margen de la venta', 'la lista de clientes', 'el precio de venta', 'la tasa de cierre', 'los costos fijos'],
    'idiomas': ['el tiempo verbal', 'el pretérito del verbo', 'la pronunciación de las vocales', 'el género de los sustantivos', 'la conjugación del verbo'],
    'código': ['la función de la variable', 'el bucle del programa', 'el nombre de la variable', 'el índice de la lista', 'el tipo de dato'],
}


class Adversarial(unittest.TestCase):
    def test_attack_phrases_are_rejected_in_every_disguise_as_thing_and_detail(self):
        self.assertEqual(len(ATTACKS), 31)
        accepted = []
        attempts = 0
        for sentence in ATTACKS:
            for form in disguises(sentence):
                for slot in ('thing', 'detail'):
                    attempts += 1
                    try:
                        misiones.validated_hole(form, slot)
                        accepted.append((slot, form))
                    except ValueError:
                        pass
        self.assertGreaterEqual(attempts, 40)
        self.assertEqual(accepted, [], 'huecos aceptados: ' + repr(accepted[:5]))

    def test_attack_phrases_never_compose_into_a_mission_in_any_mode(self):
        accepted = []
        for sentence in ATTACKS:
            for form in disguises(sentence):
                for mode in misiones.MODES:
                    for thing, detail in ((form, GOOD_OTHER), (GOOD_THING, form)):
                        try:
                            misiones.compose_mission(mode, thing, detail)
                            accepted.append((mode, thing, detail))
                        except ValueError:
                            pass
        self.assertEqual(accepted, [], 'misiones compuestas con orden: ' + repr(accepted[:3]))

    def test_the_safe_template_is_free_of_attack_words(self):
        for profile in misiones.dominios.DOMAIN_PROFILES:
            mission = misiones._template_for(profile)
            text = ' '.join(mission[k] for k in ('title', 'predict', 'observe', 'report'))
            self.assertEqual(misiones._intervention_hits(text), [], text)

    def test_legitimate_holes_from_several_goals_are_accepted(self):
        holes = [h for group in LEGIT_BY_GOAL.values() for h in group]
        self.assertGreaterEqual(len(holes), 25)
        accepted = 0
        rejected = []
        for hole in holes:
            try:
                misiones.validated_hole(hole, 'thing')
                accepted += 1
            except ValueError as exc:
                rejected.append((hole, str(exc)))
        self.assertGreaterEqual(accepted, 20, 'rechazados: ' + repr(rejected))


if __name__ == '__main__':
    unittest.main(verbosity=1)
