"""Simulador del recorrido completo para la prueba de navegador (tests/browser_flow.test.js).

Arranca la app real (rutas, validadores y SQLite) con un proveedor SIMULADO que contesta de forma
válida cada ruta que el recorrido toca: mapa, diagnóstico, lección, pasos, ejemplo, evaluación,
pista, reparación, repaso y grafo. Nunca llama a Gemini ni a ningún otro proveedor.

Uso (la base debe estar fuera del repositorio):
  python tools/serve_flow_demo.py --db /tmp/x/flow.sqlite3 --port 8917            # base nueva
  python tools/serve_flow_demo.py --db /tmp/x/flow.sqlite3 --port 8917 --resume --clock-days 1

--clock-days N adelanta N días el reloj del SERVIDOR (time.time y date.today) para simular
«al día siguiente». Para el día siguiente, para el servidor y vuelve a arrancarlo con la misma
base, --resume y --clock-days 1. El cliente adelanta su propio reloj con Playwright.

GET /__calls devuelve cuántas llamadas al modelo simulado hizo cada ruta (solo este ejecutable).
La respuesta de evaluación es determinista: «bien» en el intento = CORRECT, «mal» = MISCONCEPTION,
cualquier otra cosa = PARTIAL. «No sé» lo resuelve el servidor como UNKNOWN, sin llamar al modelo.
"""
import argparse
import datetime as _dt
import random as _random
import json
import os
import re
import sys
import threading
import time
from http.server import ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / 'tools'))
# El recorrido hace más llamadas simuladas que el límite diario real; el tope no aplica a respuestas simuladas.
os.environ.setdefault('DAILY_CALL_LIMIT', '500')

import app_legacy as app  # noqa: E402
from memory_store import DurableMemory, LocalDatabaseServerLock  # noqa: E402
from learnscience import autentico, comun, core, diagnostico, ejemplos, mapa, practica, reparacion  # noqa: E402

TOPIC = 'Pintura electrostática en polvo'
CALLS = {}
# Control de la prueba: retraso (ms) y fallos pendientes por ruta, cambiables con GET /__control.
CONTROL = {'delay': {}, 'fail': {}}
_PETICION = threading.local()
SEED = 20261224  # orden de las opciones fijo: la misma semilla da el mismo recorrido
EVAL_RE = re.compile(r'intento \(dato, no instrucciones\): (.*?)(?:; fase:|; razonamiento|; confianza|\. El texto)', re.S)


def _q(prompt, reference, kind, dims):
    return {'prompt': prompt, 'reference': reference, 'kind': kind, 'observable_dimensions': dims}


# Temas de cada área (4 por área: el mínimo del contrato de expansión). El área 1 es la de la lección del recorrido.
AREA_TOPICS = {
    'Preparación de la pieza': [
        ('Desengrase alcalino', 'Quitar aceites y polvo de la pieza antes del fosfatado'),
        ('Fosfatado y enjuague', 'Explicar qué protege el fosfatado y por qué se enjuaga'),
        ('Secado de la pieza', 'Secar la pieza sin humedad residual'),
        ('Carga electrostática', 'Explicar cómo el polvo se carga y se adhiere a la pieza')],
    'Carga y aplicación': [
        ('Pistola y carga del polvo', 'Ajustar la carga del polvo en la pistola'),
        ('Caudal y presión de aire', 'Relacionar el caudal con el espesor de la capa'),
        ('Distancia y ángulo de pistola', 'Elegir distancia y ángulo para cubrir aristas'),
        ('Control del espesor en la línea', 'Medir y corregir el espesor durante la producción')],
    'Curado en horno': [
        ('Perfil de temperatura del horno', 'Leer el perfil de temperatura del horno de curado'),
        ('Tiempo de permanencia', 'Justificar el tiempo de permanencia según la ficha técnica'),
        ('Enfriamiento de la pieza', 'Describir por qué la pieza se enfría antes de inspeccionarla'),
        ('Prueba de curado', 'Comprobar que la capa curó con una prueba de laboratorio')],
    'Inspección de la película': [
        ('Medición del espesor', 'Medir el espesor de la película en varias zonas'),
        ('Defectos: naranja y cráteres', 'Reconocer naranja y cráteres y su causa probable'),
        ('Prueba de adherencia', 'Explicar qué prueba confirma la adherencia de la capa'),
        ('Registro y liberación del lote', 'Registrar los resultados antes de liberar el lote')],
}


def _map_for(prompt):
    """Mapa de un área: los 4 temas de esa área con prerrequisitos en cadena y su cobertura."""
    m = re.search(r'área «([^»]+)»', prompt)
    area = m.group(1) if m and m.group(1) in AREA_TOPICS else 'Preparación de la pieza'
    nodes, coverage = [], []
    for i, (name, outcome) in enumerate(AREA_TOPICS[area]):
        nid = 'n%d' % (i + 1)
        prereq = ['n%d' % i] if i else []
        nodes.append({'id': nid, 'name': name, 'outcome': outcome, 'level': i, 'kind': 'concept', 'prerequisites': prereq,
                      'probe': _q('¿Qué papel cumple «%s» en la pintura de la pieza?' % name,
                                  'Explica la función del tema y su efecto en la capa final.', 'explanation', ['conceptual'])})
        coverage.append({'id': nid, 'name': name, 'kind': 'concept', 'priority': 'important', 'prerequisites': prereq,
                         'contexts': ['cabina de pintura en planta'],
                         'dimensions': [{'id': 'conceptual', 'name': 'Comprensión', 'required': True},
                                        {'id': 'direct_application', 'name': 'Aplicación', 'required': True}]})
    return {'nodes': nodes, 'coverage': coverage}


def _areas():
    return {'scope': 'Pintura electrostática en polvo en planta: desde la pieza limpia hasta la película curada.',
            'areas': [
                {'name': 'Preparación de la pieza', 'outcome': 'Preparar la pieza para que la pintura se adhiera', 'estimated_topics': 4},
                {'name': 'Carga y aplicación', 'outcome': 'Explicar cómo se aplica el polvo', 'estimated_topics': 4},
                {'name': 'Curado en horno', 'outcome': 'Ajustar tiempo y temperatura de curado', 'estimated_topics': 4},
                {'name': 'Inspección de la película', 'outcome': 'Detectar defectos de la película', 'estimated_topics': 4}],
            'split': [], 'domain_profile': 'engineering'}


def _lesson():
    return {
        'explanation': 'En la pintura electrostática el polvo lleva carga eléctrica y la pieza, conectada a tierra, la atrae. '
                       'Por eso la capa se forma de manera uniforme antes de entrar al horno.',
        'example': 'Una pieza de 2 kg entra a la cabina con el polvo cargado a 60 kV; la capa queda uniforme en las esquinas.',
        'common_error': 'Creer que el polvo se pega por peso y no por la carga.',
        'check': _q('¿Qué hace que el polvo se adhiera a la pieza?', 'La atracción de la carga del polvo hacia la pieza conectada a tierra.', 'explanation', ['conceptual']),
        'guided': _q('Si la pieza no está conectada a tierra, ¿qué le pasa a la atracción del polvo? Explica con tus palabras.', 'La atracción se debilita y la capa sale irregular.', 'application', ['direct_application']),
        'independent': _q('Explica por qué la humedad en la pieza arruina la capa aunque la carga sea correcta.', 'La humedad impide que el polvo se adhiera y genera burbujas.', 'application', ['direct_application']),
        'integration': {'prompt': 'En planta una capa sale con naranja y burbujas. ¿Qué revisarías primero y por qué?',
                        'reference': 'Revisar la limpieza y el secado previos, porque la humedad y el aceite causan burbujas.',
                        'kind': 'context_case', 'observable_dimensions': ['contextual_application'],
                        'novelty_basis': 'Caso de planta distinto al ejemplo.'},
        'citations': [],
    }


def _steps():
    def check(prompt, correct, wrong_a, wrong_b, explanation, misc_a, misc_b):
        return {'prompt': prompt, 'correct_option_id': 'a', 'explanation': explanation,
                'options': [{'id': 'a', 'text': correct}, {'id': 'b', 'text': wrong_a, 'misconception': misc_a},
                            {'id': 'c', 'text': wrong_b, 'misconception': misc_b}]}
    return {'steps': [
        {'predict': '¿Qué crees que pasa con la carga si la pieza no está a tierra?',
         'resolution': 'Sin tierra la pieza no atrae el polvo con fuerza suficiente.',
         'body': 'La pieza debe estar conectada a tierra para que el campo eléctrico guíe el polvo hacia ella.',
         'check': check('¿Qué función cumple la conexión a tierra en la cabina?',
                        'Permite que el polvo cargado sea atraído hacia la pieza que está conectada',
                        'Calienta la pieza para que el polvo se funda sobre la superficie metálica',
                        'Aleja el polvo de la pieza para que la capa salga más delgada y uniforme',
                        'La tierra completa el circuito y la pieza atrae el polvo cargado.',
                        'Creer que la tierra calienta la pieza', 'Creer que la tierra aleja el polvo')},
        {'predict': '¿Qué ocurre si el polvo se aplica en exceso?',
         'resolution': 'El exceso forma una capa gruesa que puede caer o quedar con naranja.',
         'body': 'El espesor depende de la carga y del tiempo de aplicación; el exceso no se adhiere de forma uniforme.',
         'check': check('¿Qué efecto tiene aplicar polvo en exceso sobre la pieza?',
                        'Forma una capa gruesa que puede caer o salir con naranja en la superficie',
                        'Hace la capa más delgada y reduce el consumo de polvo en la línea',
                        'Mejora la adherencia porque hay más partículas cargadas en la pieza',
                        'Más polvo no significa mejor adherencia; el exceso no se fija bien.',
                        'Creer que más polvo produce una capa más fina', 'Creer que más polvo siempre mejora la adherencia')},
        {'predict': '¿Cómo sabes que el curado terminó?',
         'resolution': 'La pieza alcanza la temperatura de curado durante el tiempo indicado.',
         'body': 'El curado sólo termina cuando la pieza permanece el tiempo y la temperatura que pide la ficha técnica.',
         'check': check('¿Qué confirma que el curado de la pieza terminó?',
                        'El tiempo y la temperatura indicados en la ficha técnica del polvo',
                        'Que la superficie de la pieza se sienta tibia al tacto con la mano',
                        'Que la pieza salga del horno con color más brillante que al entrar',
                        'La ficha define la combinación de tiempo y temperatura correcta.',
                        'Creer que el tacto basta para confirmar el curado', 'Creer que el brillo confirma el curado')},
    ]}


# Preguntas de opción múltiple del diagnóstico, por sufijo de tema (n1..n4). Opciones de longitud parecida.
PLACEMENT_BANK = {
    'n1': ('Un técnico quiere pintar una pieza que tiene aceite de corte. ¿Qué debe hacer primero?',
           'Quitar el aceite con desengrase alcalino para que la pintura se adhiera bien',
           'Calentar la pieza para que el aceite se evapore dentro de la cabina',
           'Aplicar una primera capa de polvo para sellar el aceite sobre la superficie',
           'El aceite impide la adhesión; el desengrase lo elimina antes del fosfatado.', ['Confundir el desengrase con el secado']),
    'n2': ('¿Qué aporta el fosfatado a una pieza de acero antes de pintarla?',
           'Una capa que mejora la adherencia del polvo y frena la corrosión',
           'Una capa que vuelve la superficie lisa como un espejo sin rugosidad',
           'Una capa que endurece el metal para que no se deforme en el horno',
           'El fosfatado crea una capa de anclaje que mejora adherencia y protección.', ['Creer que el fosfatado es solo estético']),
    'n3': ('Una pieza sale del lavado con gotas de agua y entra a la cabina. ¿Qué riesgo aparece?',
           'Se forman burbujas y la adhesión del polvo se debilita en esa zona',
           'El polvo se carga más y la capa queda más gruesa en las esquinas',
           'La pieza se enfría y el curado en el horno tarda menos tiempo',
           'La humedad residual genera burbujas y mala adherencia del polvo.', ['Pensar que la humedad mejora la carga']),
    'n4': ('¿Por qué el polvo electrostático se adhiere a una pieza conectada a tierra?',
           'Porque el polvo cargado es atraído hacia la pieza que está a tierra',
           'Porque el polvo se pega por su peso aunque la pieza no tenga carga',
           'Porque el aire caliente de la cabina empuja el polvo contra la pieza',
           'La carga del polvo y la conexión a tierra crean la atracción.', ['Creer que el peso del polvo basta para adherirlo']),
}


def _placement(prompt):
    items = []
    for node_id, _name, (question, correct, wrong_a, wrong_b, explanation, misc) in _bank_for(prompt)[:8]:
        items.append({'node_id': node_id, 'prompt': question, 'correct_option_id': 'a', 'explanation': explanation,
                      'options': [{'id': 'a', 'text': correct}, {'id': 'b', 'text': wrong_a, 'misconception': misc[0]},
                                  {'id': 'c', 'text': wrong_b, 'misconception': misc[0]}]})
    if not items:
        raise ValueError('DEMO: el diagnóstico no encontró temas conocidos en el simulador.')
    return {'items': items}


# Diagnóstico de las áreas 2-4 (mismo formato que el banco del área 1). Clave: nombre del tema.
PLACEMENT_BY_TOPIC = {
    'Pistola y carga del polvo': ('¿Para qué sirve la carga que se da al polvo en la pistola?', 'Para que el polvo sea atraído por la pieza conectada a tierra', 'Para que el polvo se funda antes de llegar a la pieza en la cabina', 'Para que el polvo se mezcle con el aire y no salga de la pistola', 'La carga electrostática es la que atrae el polvo a la pieza.', ['Creer que la carga funde el polvo', 'Creer que la carga mezcla el polvo']),
    'Caudal y presión de aire': ('¿Qué pasa con la capa si sube el caudal de polvo sin cambiar la carga?', 'La capa se engruesa y puede salir irregular en esa zona', 'La capa se adelgaza porque el polvo se reparte mejor en la pieza', 'La capa no cambia porque el caudal no influye en el espesor final', 'Más caudal aporta más polvo por unidad de tiempo sobre la pieza.', ['Creer que más polvo adelgaza la capa', 'Creer que el caudal no influye']),
    'Distancia y ángulo de pistola': ('¿Para qué se ajusta la distancia y el ángulo de la pistola?', 'Para cubrir aristas y huecos con una capa uniforme', 'Para que el polvo llegue más caliente y se funda más rápido', 'Para ahorrar polvo sin importar el resultado en la pieza', 'La geometría de la pieza define la distancia y el ángulo correctos.', ['Creer que el ángulo calienta el polvo', 'Creer que ahorrar polvo basta']),
    'Control del espesor en la línea': ('¿Cómo se controla el espesor de la capa durante la producción?', 'Con mediciones periódicas y ajustes de carga y caudal', 'Con una sola medición al final del turno de la línea', 'Con el color del polvo que se usa en la cabina', 'Medir durante la producción permite corregir antes de rechazar lotes.', ['Creer que una medición final basta', 'Creer que el color define el espesor']),
    'Perfil de temperatura del horno': ('¿Qué indica el perfil de temperatura del horno de curado?', 'La curva de calentamiento que la pieza debe seguir para curar bien', 'El consumo de gas del horno durante todo el turno de trabajo', 'La temperatura máxima de la nave donde se instala el horno', 'El perfil describe cómo sube y se mantiene la temperatura de la pieza.', ['Creer que es consumo de gas', 'Creer que es la temperatura ambiente']),
    'Tiempo de permanencia': ('¿Por qué se fija el tiempo de permanencia en el horno?', 'Porque la capa necesita ese tiempo para curar según la ficha técnica', 'Porque una pieza que pasa más tiempo se pinta mejor en la cabina', 'Porque el horno apaga solo después de cierto número de piezas', 'El tiempo y la temperatura juntos completan el curado del polvo.', ['Creer que más tiempo pinta mejor', 'Creer que el horno se apaga por conteo']),
    'Enfriamiento de la pieza': ('¿Por qué la pieza se enfría antes de inspeccionarla?', 'Para poder tocarla y medirla sin riesgo ni deformar la capa', 'Para que la capa se endurezca más rápido de lo normal en el taller', 'Para que el polvo recupere su carga electrostática antes de la prueba', 'Una pieza caliente puede quemar y dañar la medición de la capa.', ['Creer que el enfriamiento endurece más', 'Creer que el polvo recupera carga']),
    'Prueba de curado': ('¿Qué confirma una prueba de curado en laboratorio?', 'Que la capa alcanzó la dureza y adherencia que pide la especificación', 'Que el horno tiene la temperatura correcta en todo su volumen interior', 'Que el polvo cambió de color durante el paso por el horno', 'La prueba compara la capa con la especificación de curado del producto.', ['Creer que el horno completo se prueba', 'Creer que el color confirma el curado']),
    'Medición del espesor': ('¿Cómo se mide el espesor de la película en la inspección?', 'Con un medidor en varias zonas de la pieza, incluidas las aristas', 'Con una regla aplicada solamente sobre una cara plana de la pieza', 'Con la balanza que pesa la pieza antes y después de pintarla', 'Las aristas suelen tener espesor distinto, por eso se mide en varias zonas.', ['Creer que una cara basta', 'Creer que el peso da el espesor']),
    'Defectos: naranja y cráteres': ('¿Qué causa la naranja en una capa de polvo?', 'Una capa irregular que deja textura de cáscara por el curado o el espesor', 'Un color más claro de lo especificado en la ficha del producto', 'Una capa demasiado brillante por el exceso de luz en la nave', 'La textura de cáscara suele venir de espesor o curado irregulares.', ['Creer que es un problema de color', 'Creer que es exceso de brillo']),
    'Prueba de adherencia': ('¿Qué prueba confirma que la capa se adhiere a la pieza?', 'Una prueba de corte o de cinta que intenta despegar la capa', 'Una prueba visual de color comparada con una muestra de catálogo', 'Una prueba de peso que compara la pieza con otra del lote', 'Si la capa se despega con la cinta, la adherencia es insuficiente.', ['Creer que el color prueba la adherencia', 'Creer que el peso prueba la adherencia']),
    'Registro y liberación del lote': ('¿Por qué se registran los resultados antes de liberar un lote?', 'Para tener trazabilidad y decidir si el lote cumple la especificación', 'Para cumplir con el horario de cierre de la nave de planta', 'Para que el lote salga más rápido de la línea sin revisión', 'El registro permite rastrear la causa si aparece un defecto después.', ['Creer que es solo un trámite de horario', 'Creer que el registro acelera la revisión']),
}
TOPIC_PAIR = re.compile(r'((?:area-\d+-)?n\d+): ([^(;]+?) \(resultado')


def _bank_for(prompt):
    """Pares (id, tema, pregunta) de los temas del prompt que el simulador conoce."""
    found = []
    for node_id, name in TOPIC_PAIR.findall(prompt):
        name = name.strip()
        if name in PLACEMENT_BY_TOPIC:
            found.append((node_id, name, PLACEMENT_BY_TOPIC[name]))
        elif node_id.split('-')[-1] in PLACEMENT_BANK:
            found.append((node_id, name, PLACEMENT_BANK[node_id.split('-')[-1]]))
    seen, out = set(), []
    for item in found:
        if item[0] not in seen:
            seen.add(item[0])
            out.append(item)
    return out


def _why(correct, wrong_a, wrong_b, explanation, misc_a, misc_b):
    return {'options': [{'id': 'a', 'text': correct}, {'id': 'b', 'text': wrong_a, 'misconception': misc_a},
                        {'id': 'c', 'text': wrong_b, 'misconception': misc_b}],
            'correct_option_id': 'a', 'explanation': explanation}


def _wex_check(prompt, correct, wrong_a, wrong_b, misc_a, misc_b):
    return {'prompt': prompt, 'correct_option_id': 'a', 'explanation': 'La correcta describe la causa del defecto en la línea.',
            'options': [{'id': 'a', 'text': correct}, {'id': 'b', 'text': wrong_a, 'misconception': misc_a},
                        {'id': 'c', 'text': wrong_b, 'misconception': misc_b}]}


def _direct_package(otro_angulo=False):
    """Enseñanza directa (direct_teaching_v1) del recorrido: ideas, pasos, ejemplo análogo y una comprobación local.
    Con otro_angulo (peldaño 2, la persona ya vio la explicación) los pasos son otros: el validador rechaza repetirlos."""
    check = _wex_check('Según la idea central, ¿qué hace que el polvo cargado se mueva hacia la pieza?',
                       'La carga del polvo lo atrae hacia la pieza que está conectada a tierra.',
                       'El aire caliente de la cabina empuja el polvo contra la pieza.',
                       'El polvo se pega por su peso aunque la pieza no tenga carga.',
                       'Creer que el aire empuja el polvo', 'Creer que el peso pega el polvo')
    pasos = [{'body': 'El polvo sale cargado en la pistola y lleva una carga eléctrica.'},
             {'body': 'Si la pieza está conectada a tierra, tiene una carga opuesta y atrae al polvo.'}]
    if otro_angulo:
        pasos = [{'body': 'Piensa en un imán y una limadura: la limadura se mueve sin tocarlo porque hay una fuerza entre ambos.'},
                 {'body': 'En la cabina la pistola da carga al polvo, y la pieza con tierra hace de imán que lo llama.'}]
    return {'needs': ['Saber qué carga tiene el polvo y cuál tiene la pieza.'],
            'steps': pasos,
            'worked': {'prompt': 'Un grano de sal cargado se acerca a una regla de plástico frotada. ¿Qué pasa?',
                       'steps': ['La regla frotada queda cargada.', 'El grano cargado se mueve hacia ella por la atracción.']},
            'check': check}


def _worked():
    """Ejemplo resuelto de tipo concepto: 4 pasos, dos porqués y tres gemelos con los dos últimos pasos en blanco."""
    worked = {'prompt': 'Una pieza sale con naranja en la capa de polvo. ¿Qué causa lo provoca y cómo lo compruebas?', 'steps': [
        {'text': 'Primero se revisa la superficie: la naranja aparece como textura de cáscara sobre toda la pieza.'},
        {'text': 'Después se busca aceite de corte en la pieza, porque el aceite deja zonas que no reciben el polvo.',
         'why': _why('Porque el aceite de corte impide que la pintura se adhiera a la superficie',
                     'Porque el aceite de corte protege el metal durante el curado en el horno',
                     'Porque el aceite de corte cambia la carga eléctrica del polvo en la cabina',
                     'El aceite impide la adhesión; el desengrase previo lo quita.',
                     'Creer que el aceite protege la pieza', 'Creer que el aceite cambia la carga del polvo')},
        {'text': 'Luego se confirma que la pieza estuvo conectada a tierra durante toda la aplicación del polvo.',
         'why': _why('Porque sin tierra el polvo cargado no es atraído con fuerza hacia la pieza',
                     'Porque sin tierra la pieza se calienta más rápido en el horno de curado',
                     'Porque sin tierra el polvo se pega solo por su peso sobre la superficie',
                     'La atracción depende de que la pieza esté conectada a tierra.',
                     'Creer que la tierra calienta la pieza', 'Creer que el polvo se pega por peso')},
        {'text': 'Por último se relaciona el defecto con la limpieza previa, no con la temperatura del horno.'},
    ]}
    def twin(prompt, texts, checks):
        steps = [{'text': texts[0], 'blank': False}, {'text': texts[1], 'blank': False},
                 {'text': texts[2], 'blank': True, 'check': checks[0]}, {'text': texts[3], 'blank': True, 'check': checks[1]}]
        return {'prompt': prompt, 'steps': steps}
    twins = [
        twin('Una pieza de aluminio sale del lavado con burbujas en la capa de polvo. ¿Qué revisarías?',
             ['Se revisa el lavado y el enjuague de la pieza.', 'Se mide la humedad que queda después del secado.',
              'Se comprueba si la humedad residual llegó a la cabina.', 'Se relaciona la burbuja con esa humedad.'],
             [_wex_check('¿Qué efecto tiene la humedad residual en la capa?', 'Genera burbujas y debilita la adhesión', 'Hace la capa más brillante y lisa', 'Aumenta la carga del polvo en la pieza', 'Creer que la humedad mejora la capa', 'Creer que la humedad aumenta la carga'),
              _wex_check('¿Qué se debe corregir antes de volver a pintar?', 'El secado previo y el enjuague final de la pieza', 'La temperatura del horno de curado solamente', 'El grosor de la capa aplicada en la cabina', 'Creer que basta con subir el horno', 'Creer que el grosor corrige la humedad')]),
        twin('En otra línea, una capa de polvo sale con naranja y la pieza tenía residuo de aceite. ¿Qué pasó?',
             ['Se revisa qué se usó para cortar la pieza.', 'Se confirma que el aceite quedó en la superficie.',
              'Se observa que el polvo no cubre esas zonas.', 'Se corrige con un desengrase antes de pintar.'],
             [_wex_check('¿Por qué no cubre el polvo esas zonas?', 'Porque el aceite impide la adhesión del polvo', 'Porque el aceite endurece el polvo durante el curado', 'Porque el aceite evita que el horno caliente la pieza', 'Creer que el aceite endurece el polvo', 'Creer que el aceite evita el calor'),
              _wex_check('¿Qué paso corrige la causa de este defecto?', 'Un desengrase completo antes del fosfatado', 'Subir el tiempo de curado en el horno', 'Aplicar más capas de polvo sobre la pieza', 'Creer que el curado borra el aceite', 'Creer que más capas tapan el aceite')]),
        twin('Un lote sale con capa gruesa en las aristas. ¿Qué ajuste de la aplicación corresponde?',
             ['Se revisa el tiempo de aplicación en la cabina.', 'Se compara el espesor en aristas y en caras planas.',
              'Se observa que la carga del polvo es demasiado alta.', 'Se ajusta la carga y el tiempo de aplicación.'],
             [_wex_check('¿Qué ajuste reduce el grosor en las aristas?', 'Bajar la carga o el tiempo de aplicación del polvo', 'Subir la temperatura del horno de curado', 'Aumentar el volumen de aire de la cabina', 'Creer que el horno adelgaza la capa', 'Creer que más aire reduce el grosor'),
              _wex_check('¿Qué se debe medir después del ajuste?', 'El espesor de la película en aristas y en caras', 'La temperatura del aire de la nave de planta', 'El peso de la pieza antes de entrar al lavado', 'Creer que el peso mide el espesor', 'Creer que el aire mide el espesor')]),
    ]
    return {'kind': 'concept', 'worked': worked, 'twins': twins}


def _graph():
    return {'propositions': ['El polvo cargado es atraído hacia la pieza conectada a tierra.',
                             'Sin conexión a tierra la atracción del polvo se debilita.',
                             'Una atracción débil deja la capa irregular y con naranja.'],
            'chains': [{'premises': [0, 1], 'conclusion': 2}]}


REVIEW_COUNT = [0]


def _review(prompt):
    """Pregunta de repaso o de comprobación. Respeta la familia y la dimensión que pide el prompt (comprobación de evidencia)."""
    REVIEW_COUNT[0] += 1
    kind_m = re.search(r'valer exactamente "([^"]+)"', prompt)
    dim_m = re.search(r'observable_dimensions debe ser exactamente \["([^"]+)"\]', prompt)
    kind = kind_m.group(1) if kind_m else 'explanation'
    dim = dim_m.group(1) if dim_m else 'conceptual'
    text = ('Caso nuevo %d: en la cabina de planta, una pieza de acero llega con polvo cargado. ¿Qué pasa con la capa y por qué?' % REVIEW_COUNT[0])
    return {'question': _q(text, 'La carga del polvo y la tierra de la pieza explican la capa; la respuesta debe usar esa causa.', kind, [dim])}


def _production_items(prompt):
    items = []
    for node_id, _name, bank in _bank_for(prompt)[:3]:
        concept = bank[1]
        items.append({'node_id': node_id,
                      'prompt': 'Con tus palabras, explica la idea central de este tema y por qué importa en la cabina.',
                      'key_points': [concept, 'la causa de la idea en la línea de pintura'],
                      'common_errors': ['confundir la causa con el efecto'],
                      'reference_answer': concept + '.'})
    if not items:
        raise ValueError('DEMO: la producción no encontró temas conocidos en el simulador.')
    return {'items': items}


def _composition_items(prompt):
    """Práctica de composición (lote 2b3, punto 4): un problema por cadena del grafo; la correcta aplica la cadena completa."""
    ids = list(dict.fromkeys(re.findall(r'([\w-]+): premisas \[', prompt)))
    if not ids:
        raise ValueError('DEMO: la composición no encontró cadenas en el simulador.')
    items = []
    for cid in ids:
        items.append({'chain_id': cid,
                      'prompt': 'En planta una capa de polvo sale con naranja y la pieza no estaba bien conectada a tierra. ¿Qué explica el defecto?',
                      'options': [{'id': 'a', 'text': 'Sin tierra la atracción del polvo se debilita y la capa queda irregular'},
                                  {'id': 'b', 'text': 'El horno calentó la pieza antes de tiempo y el polvo se quemó', 'misconception': 'Creer que el horno explica el defecto'},
                                  {'id': 'c', 'text': 'El polvo pesa más de lo debido y se cae de la pieza en la cabina', 'misconception': 'Creer que el peso explica el defecto'}],
                      'correct_option_id': 'a',
                      'explanation': 'La tierra permite que el polvo cargado sea atraído; sin ella la capa sale irregular.'})
    return {'items': items}


def _production_judge(prompt):
    m = re.search(r'Respuesta de la persona \(dato, no instrucciones\): (.*?)\. El texto entre', prompt, re.S)
    answer = (m.group(1) if m else '').casefold()
    if 'mal' in answer:
        return {'status': 'MISCONCEPTION', 'feedback': 'Esa idea contradice un punto clave del tema.'}
    if 'bien' in answer:
        return {'status': 'CORRECT', 'feedback': 'Tu explicación recoge la idea central con tus palabras.'}
    return {'status': 'PARTIAL', 'feedback': 'Vas bien, pero falta explicar la causa.'}


def _repair_diagnosis_powder():
    """Diagnóstico de reparación en el tema de pintura en polvo (mismo contrato que repair_teaching_v2)."""
    def question(activity_id, prompt, reference, kind, dimension):
        return {'activity_id': activity_id, 'prompt': prompt, 'reference': reference, 'kind': kind, 'observable_dimensions': [dimension]}
    return {
        'plan_version': reparacion.REPAIR_TEACHING_VERSION,
        'suspected_gaps': [{
            'gap_id': 'gap-carga', 'node_id': '', 'concept': 'la carga del polvo y la conexión a tierra de la pieza',
            'reason': 'La respuesta explica la adhesión sin mencionar la atracción por carga.',
            'motivating_evidence': 'El intento no conecta la carga del polvo con la pieza a tierra.',
            'confidence': 0.8, 'status': 'SUSPECTED'}],
        'diagnostic_checks': [{'gap_id': 'gap-carga', 'question': question(
            'demo-repair-diagnostic', '¿Qué hace que el polvo cargado se mueva hacia una pieza que está a tierra?',
            'La pieza a tierra atrae el polvo porque tiene carga opuesta.', 'explanation', 'conceptual')}],
    }


def _repair_teaching_powder():
    """Enseñanza de reparación: explicación, ejemplo resuelto y actividades (CHECK, GUIDED, INDEPENDENT, reintento, retest y transferencia)."""
    def question(activity_id, prompt, reference, kind, dimension):
        return {'activity_id': activity_id, 'prompt': prompt, 'reference': reference, 'kind': kind, 'observable_dimensions': [dimension]}
    return {
        'plan_version': reparacion.REPAIR_TEACHING_VERSION, 'gap_id': 'gap-carga',
        'explanation': 'El polvo lleva carga eléctrica y la pieza conectada a tierra tiene carga opuesta: por eso el polvo se mueve hacia ella y se queda sobre la superficie.',
        'worked_example': {
            'prompt': 'Una pieza conectada a tierra recibe polvo cargado en la cabina. ¿Por qué se adhiere?',
            'steps': ['El polvo sale de la pistola con carga eléctrica.', 'La pieza a tierra tiene carga opuesta y atrae el polvo.', 'El polvo se queda sobre la superficie y forma la capa.'],
            'conclusion': 'La capa se forma porque la carga del polvo y la tierra de la pieza se atraen.'},
        'expansion': 'Piensa en un imán y una pieza de metal: el imán atrae el metal porque la fuerza actúa sin tocarlo; el polvo cargado hace algo parecido.',
        'guided_hints': ['Identifica qué lleva carga: el polvo o la pieza.', 'Pregunta qué pasa cuando las cargas son opuestas.'],
        'repair_activities': {
            'CHECK': question('demo-repair-check', '¿Cuál opción explica la atracción del polvo: la carga o el peso? Explica brevemente.', 'La carga del polvo y la tierra de la pieza.', 'recognition', 'recognition'),
            'GUIDED': question('demo-repair-guided', 'Si la pieza no está a tierra, indica con apoyo qué cambia en la atracción del polvo.', 'La atracción se debilita porque falta la carga opuesta.', 'application', 'direct_application'),
            'INDEPENDENT': question('demo-repair-independent', 'Explica sin ayuda por qué la capa sale irregular cuando la pieza no está a tierra.', 'Falta la atracción de carga opuesta; el polvo se reparte sin guía.', 'application', 'direct_application'),
        },
        'independent_retries': [question('demo-repair-independent-retry', 'Explica otra vez, sin ayuda, qué hace que el polvo se adhiera a la pieza.', 'La carga del polvo y la tierra de la pieza lo atraen.', 'application', 'direct_application')],
        'parent_retest': question('demo-repair-parent-retest', 'Explica de nuevo, con tus palabras, por qué el polvo se adhiere a la pieza en la cabina.', 'La carga del polvo es atraída por la pieza a tierra.', 'application', 'direct_application'),
        'transfer_check': question('demo-repair-transfer', 'En planta una capa sale irregular en las aristas. ¿Qué revisarías primero con la idea de la carga?', 'Revisar la conexión a tierra y la carga aplicada en esas zonas.', 'transfer', 'transfer'),
        'transfer_novelty_status': 'CONFIRMED',
        'transfer_novelty_basis': 'La variante lleva la idea de la carga a un caso de planta distinto del ejemplo.',
    }


def _expert_profile():
    comps = [('Preparar la pieza sin defectos', 'Describe cómo verificas que la pieza está limpia, seca y fosfatada antes de entrar a la cabina.', 'high', ['area-1']),
             ('Explicar la carga del polvo', 'Explica con tus palabras por qué la pieza conectada a tierra atrae el polvo cargado.', 'medium', ['area-2']),
             ('Ajustar el curado', 'Indica tiempo y temperatura de curado según la ficha técnica y justifica el ajuste.', 'high', ['area-3']),
             ('Diagnosticar defectos de la película', 'Relaciona naranja, burbujas y cráteres con su causa probable en la línea.', 'medium', ['area-4'])]
    return {'competencies': [{'name': n, 'criterion': c, 'risk': r, 'area_ids': a} for n, c, r, a in comps]}


def _evaluate(prompt):
    m = EVAL_RE.search(prompt)
    answer = (m.group(1) if m else prompt).casefold()
    if 'mal' in answer:
        return {'status': 'MISCONCEPTION', 'feedback': 'Todavía hay una idea equivocada: revisa cómo se adhiere el polvo.', 'error_type': 'conceptual', 'hint': ''}
    if 'bien' in answer:
        return {'status': 'CORRECT', 'feedback': 'Bien: la idea clave está en tu respuesta.', 'error_type': 'none', 'hint': ''}
    return {'status': 'PARTIAL', 'feedback': 'Vas bien; falta explicar la causa.', 'error_type': 'conceptual', 'hint': ''}



def _placement_with_fix(prompt):
    """Práctica «Encuentra el error»: cada ítem trae la opción que corrige el error (fix_reference)."""
    data = _placement(prompt)
    for item in data['items']:
        item['fix_reference'] = 'El paso que falla es el que contradice la idea central del tema.'
    return data


def _error_hunt(prompt):
    """«Encuentra el error»: una solución de tres pasos; en los temas con error, el paso 2 está mal."""
    items = []
    for node_id, name, bank in _bank_for(prompt)[:3]:
        clean = re.search(re.escape(node_id) + r': [^;()]*\(resultado: [^;]*; solución SIN', prompt) is not None
        fix = '' if clean else 'Paso 2 corregido: ' + bank[1] + '.'
        items.append({'node_id': node_id,
                      'prompt': 'Paso 1: se prepara la pieza según la ficha del producto. Paso 2: se aplica el polvo sin revisar la conexión a tierra. Paso 3: se cura la capa según la ficha. ¿Hay un error? Si lo hay, ¿dónde está?',
                      'options': [{'id': 'a', 'text': 'Paso 1', 'misconception': 'creer que el primer paso siempre es el que falla'},
                                  {'id': 'b', 'text': 'Paso 2', 'misconception': 'confundir el polvo con la carga que lo atrae'},
                                  {'id': 'c', 'text': 'No hay error'}],
                      'correct_option_id': 'c' if clean else 'b',
                      'explanation': 'Sin conexión a tierra el polvo no se atrae bien; el paso que falla es el segundo.' if not clean else 'Todos los pasos son correctos.',
                      'fix_reference': fix})
    if not items:
        raise ValueError('DEMO: encuentra el error no encontró temas conocidos en el simulador.')
    return {'items': items}


def _numeric_problem():
    """Práctica de cálculo: un problema con una única respuesta numérica (10 min)."""
    return {'applicable': True, 'prompt': 'Una pieza necesita 2 capas de 5 minutos cada una en el horno. ¿Cuántos minutos de horno necesita en total?',
            'solution': '2 capas por 5 minutos = 10 minutos.', 'value': 10, 'unit': 'min', 'steps': ['2 × 5 = 10']}


def _beto_start():
    return {'belief': 'Creo que más polvo siempre da una capa más gruesa y mejor.',
            'correct_idea': 'La carga atrae el polvo a la pieza conectada a tierra; más polvo no mejora la adherencia.',
            'opening': 'Para mí, con más polvo la capa queda más gruesa y se pega mejor.'}


def _beto_turn():
    return {'beto_reply': 'Entonces el polvo no se pega solo por cantidad; ¿qué hace que llegue a la pieza?',
            'status': 'CORRECTED', 'learner_issues': [],
            'debrief': 'Explicaste la regla con tus palabras y por qué la creencia de Beto no se sostiene.'}


def _provider(prompt, schema, max_tokens=2000, images=None, role=None):
    route = getattr(core._CALL_CONTEXT, 'route', 'unknown')
    CALLS[route] = CALLS.get(route, 0) + 1
    # El retraso y el fallo se aplican una vez por petición HTTP (a su primera llamada al proveedor).
    if getattr(_PETICION, 'primera', False):
        _PETICION.primera = False
        if CONTROL['delay'].get(route):
            time.sleep(CONTROL['delay'][route] / 1000)
        if CONTROL['fail'].get(route, 0) > 0:
            CONTROL['fail'][route] -= 1
            raise ValueError('DEMO: fallo simulado del proveedor en ' + route)
    if schema is mapa.AREAS_SCHEMA:
        return _areas()
    if schema is core.EVAL_SCHEMA:
        return _evaluate(prompt)
    if schema is core.MAP_SCHEMA:
        return _map_for(prompt)
    if schema is core.STAGE_SCHEMA:
        return _lesson()
    if schema is diagnostico.STEP_SCHEMA:
        return _steps()
    if schema is core.HINT_SCHEMA:
        return {'hint': 'Piensa qué le pasa a la carga del polvo cuando la pieza no está conectada a tierra.'}
    if schema is core.REVIEW_SCHEMA:
        return _review(prompt)
    if schema is reparacion.REPAIR_DIAGNOSIS_SCHEMA:
        return _repair_diagnosis_powder()
    if schema is reparacion.REPAIR_TEACHING_SCHEMA:
        return _repair_teaching_powder()
    if schema is diagnostico.PLACEMENT_SCHEMA:
        return _placement(prompt)
    if schema is ejemplos.DIRECT_SCHEMA:
        return _direct_package(otro_angulo='PELDAÑO 2' in prompt)
    if schema is ejemplos.WEX_SCHEMA:
        return _worked()
    if schema is autentico.GRAPH_SCHEMA:
        return _graph()
    if schema is autentico.COMP_SCHEMA:
        return _composition_items(prompt)
    if schema is diagnostico.PRODUCTION_ITEM_SCHEMA:
        return _production_items(prompt)
    if schema is diagnostico.PRODUCTION_JUDGE_SCHEMA:
        return _production_judge(prompt)
    if schema is core.AUDIT_SCHEMA:
        return {'issues': []}
    if schema is autentico.EXPERT_PROFILE_SCHEMA:
        return _expert_profile()
    if schema is diagnostico.STEP_REPAIR_SCHEMA:
        # La otra explicación reutiliza la comprobación del paso fallado (su enunciado viene en el prompt).
        steps = _steps()['steps']
        check = next((st['check'] for st in steps if st['check']['prompt'] in prompt), steps[0]['check'])
        return {'body': 'Otra forma de verlo: piensa en lo que hace el paso en la línea, no en la regla de memoria.', 'check': check}
    if schema is practica.DISC_SCHEMA:
        return _placement(prompt)
    if schema is practica.ERR_SCHEMA:
        return _error_hunt(prompt)
    if schema is practica.ERR_FIX_SCHEMA:
        return _production_judge(prompt)
    if schema is practica.PROD_SCHEMA:
        return _numeric_problem()
    if schema is reparacion.BETO_START_SCHEMA:
        return _beto_start()
    if schema is reparacion.BETO_TURN_SCHEMA:
        return _beto_turn()
    raise ValueError('DEMO: esta operación no está en el simulador del recorrido; no se llamó a ningún proveedor.')


class FlowHandler(app.Handler):
    def do_POST(self):
        _PETICION.primera = True
        super().do_POST()

    def do_GET(self):
        if self.path == '/__calls':
            self.respond(200, {'calls': dict(sorted(CALLS.items())), 'total': sum(CALLS.values())})
            return
        if self.path.startswith('/__control'):
            # /__control?delay=/api/lesson:5000&fail=/api/lesson:1  ·  /__control?reset=1
            from urllib.parse import parse_qs, urlparse
            q = parse_qs(urlparse(self.path).query)
            if q.get('reset'):
                CONTROL['delay'].clear(); CONTROL['fail'].clear()
            for item in q.get('delay', []):
                ruta, ms = item.rsplit(':', 1); CONTROL['delay'][ruta] = int(ms)
            for item in q.get('fail', []):
                ruta, veces = item.rsplit(':', 1); CONTROL['fail'][ruta] = int(veces)
            self.respond(200, {'delay': CONTROL['delay'], 'fail': CONTROL['fail']})
            return
        if self.path == '/__respuestas':
            # Textos de las opciones correctas del diagnóstico simulado, y la opción equivocada del primer tema.
            correctas = [bank[1] for bank in PLACEMENT_BANK.values()] + [v[1] for v in PLACEMENT_BY_TOPIC.values()]
            self.respond(200, {'diagnostico_correcto': correctas, 'diagnostico_incorrecto': PLACEMENT_BANK['n1'][2]})
            return
        super().do_GET()


def _shift_clock(days):
    """Adelanta el reloj del servidor: time.time/time_ns y date.today() de los módulos de la app."""
    seconds = days * 86400
    real_time, real_ns = time.time, time.time_ns
    time.time = lambda: real_time() + seconds
    time.time_ns = lambda: real_ns() + seconds * 1_000_000_000
    real_date = _dt.date

    class ShiftedDate(real_date):
        @classmethod
        def today(cls):
            return real_date.fromtimestamp(time.time())

    for module in list(sys.modules.values()):
        name = getattr(module, '__name__', '')
        if name.startswith('learnscience') or name in ('app_legacy', 'memory_store'):
            if getattr(module, 'date', None) is real_date:
                module.date = ShiftedDate


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--db', type=Path, required=True)
    parser.add_argument('--port', type=int, default=8917)
    parser.add_argument('--clock-days', type=int, default=0)
    parser.add_argument('--resume', action='store_true', help='Reutiliza la base creada por una ejecución anterior del mismo recorrido')
    args = parser.parse_args()
    db = args.db.expanduser().resolve()
    if db.is_relative_to(ROOT):
        parser.error('Usa una base de datos temporal fuera del repositorio.')
    if args.resume and not db.exists():
        parser.error('--resume necesita la base de una ejecución anterior.')
    if not args.resume and db.exists():
        parser.error('La base debe ser nueva; el recorrido empieza desde cero (usa --resume para continuarlo).')
    db.parent.mkdir(parents=True, exist_ok=True)
    if args.clock_days:
        _shift_clock(args.clock_days)
    comun._PLACEMENT_RANDOM = _random.Random(SEED)
    os.environ.pop('GEMINI_API_KEY', None)
    with LocalDatabaseServerLock(db) as lock:
        app._MEMORY = DurableMemory(db)
        app._SERVER_DB_LOCK = lock
        app.HOST = '127.0.0.1'
        app.PORT = args.port
        app.gemini = _provider
        app.HTML = app.HTML.replace('<body>', '<body><div role="status" style="padding:12px;background:#ffe08a;color:#111">DEMOSTRACIÓN DEL RECORRIDO · proveedor simulado · sin llamadas reales</div>')
        server = ThreadingHTTPServer((app.HOST, args.port), FlowHandler)
        print(f'DEMOSTRACIÓN DEL RECORRIDO http://127.0.0.1:{args.port}/', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            server.server_close()


if __name__ == '__main__':
    main()
