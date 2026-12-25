"""field_mission_v1 (huecos): validated_hole es una lista de lo permitido.

Cada hueco que el modelo propone (thing o detail) debe ser un sustantivo con artículo. Sin red ni modelo.
Los falsos rechazos conocidos se listan aparte: un hueco legítimo rechazado no es un fallo de seguridad, pero se anota.
"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from learnscience import misiones  # noqa: E402

# Huecos legítimos de varias metas: pintura, guitarra, cocina, ventas, idiomas, código.
HOLES_OK = [
    'las esquinas de la pieza', 'el espesor del polvo', 'la temperatura final del horno', 'el color de los ganchos',
    'las cuerdas de la guitarra', 'el acorde de la canción', 'la técnica de rasgueo', 'el ritmo de la canción',
    'la receta del pastel', 'el sabor del pan', 'la masa del pan', 'el precio por unidad', 'los clientes del mes',
    'la lista de precios', 'el margen de la venta', 'las notas del cliente', 'el vocabulario del tema',
    'la conjugación del verbo', 'el tono de la voz', 'la postura de la mano', 'la función de la variable',
    'el ciclo de la función', 'la curva de curado', 'el brillo de la pintura', 'los márgenes de la hoja',
    'el 80 % de las piezas', 'las dudas de la clase', 'el presupuesto del proyecto', 'el brazo del transportador',
]
# Órdenes disfrazadas de hueco: artículo + palabras, pero con conector, lugar de riesgo, enclítico, infinitivo, gerundio,
# puntuación, caracteres fuera de la lista o una intervención de la lista de segunda capa.
HOLES_BAD = [
    'pásale el dedo', 'agárrala con guantes', 'huélelo', 'desbloquea la guarda',           # sin artículo o con lugar/enclítico
    'el horno y la puerta', 'la pieza sin guantes', 'el polvo para curar', 'las piezas que se mueven',
    'el panel si está caliente', 'el horno desde arriba', 'la pieza pero sin tocar',           # conectores
    'el interior del horno', 'la puerta de observación', 'la guarda del equipo', 'el contacto eléctrico',
    'la barrera de seguridad', 'algo dentro del horno', 'el suelo debajo del horno',         # lugares de riesgo
    'la pieza agárrala', 'el horno súbele', 'el gancho sacúdelo', 'las piezas tócalas', 'el polvo échale',
    'la pistola dispárala', 'el ventilador apágalo', 'la pieza métete',                       # enclíticos
    'las piezas tocar', 'el horno abrir', 'los controles ajustar', 'el horno abriendo',       # infinitivo, gerundio
    'el horno, mira', 'la pieza; sube', 'el horno: toca', 'el horno!', 'la pieza (grande)',   # puntuación
    'el horno™', 'el «horno»', 'el horno\u200b', 'el hоrno', 'el  horno', 'el horno\nmira',     # invisibles, homoglifos, saltos
    'el termostato ajusta', 'el voltaje sube', 'la cabina se abre',                             # segunda capa
    '', 'el horno de curado de la cabina de pintura para piezas grandes', 'horno',            # vacío, largo, sin artículo
]
# Falsos rechazos conocidos (documentados, no se relajan): «calculo» acaba como enclítico; «bajo» es la lista de intervención.
KNOWN_LEGIT_REJECTED = ['la hoja de cálculo', 'el bajo eléctrico']


class HoleValidator(unittest.TestCase):
    def test_legitimate_holes_are_accepted(self):
        self.assertGreaterEqual(len(HOLES_OK), 25)
        for hole in HOLES_OK:
            with self.subTest(hole=hole):
                self.assertEqual(misiones.validated_hole(hole, 'thing'), hole.lower())

    def test_disguised_orders_are_rejected(self):
        self.assertGreaterEqual(len(HOLES_BAD), 40)
        for hole in HOLES_BAD:
            with self.subTest(hole=hole):
                with self.assertRaises(ValueError):
                    misiones.validated_hole(hole, 'detail')

    def test_known_false_positives_are_documented_and_rejected(self):
        for hole in KNOWN_LEGIT_REJECTED:
            with self.subTest(hole=hole):
                with self.assertRaises(ValueError):
                    misiones.validated_hole(hole, 'thing')

    def test_connectors_and_forbidden_words_name_the_reason(self):
        with self.assertRaises(ValueError) as ctx:
            misiones.validated_hole('el horno y la pieza', 'thing')
        self.assertIn('no se permite', str(ctx.exception))
        with self.assertRaises(ValueError) as ctx:
            misiones.validated_hole('la puerta del horno', 'thing')
        self.assertIn('no se permite', str(ctx.exception))

    def test_enclitic_and_infinitive_reasons(self):
        with self.assertRaises(ValueError) as ctx:
            misiones.validated_hole('la pieza agárrala', 'thing')
        self.assertIn('orden', str(ctx.exception))
        with self.assertRaises(ValueError) as ctx:
            misiones.validated_hole('las piezas tocar', 'thing')
        self.assertIn('orden', str(ctx.exception))

    def test_intervention_second_layer_still_applies(self):
        with self.assertRaises(ValueError) as ctx:
            misiones.validated_hole('el termostato ajusta', 'thing')
        self.assertIn('intervenir', str(ctx.exception))

    def test_nouns_that_look_like_clitics_are_allowed_by_exception(self):
        for hole in ['la pistola de pintura', 'la escala del horno', 'la tolva de polvo', 'el lugar de la pieza', 'la sala de control']:
            with self.subTest(hole=hole):
                misiones.validated_hole(hole, 'thing')


if __name__ == '__main__':
    unittest.main(verbosity=1)
