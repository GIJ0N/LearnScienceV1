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


# Lote 2b6 (2b5 3): contenido propio de cada tema de la meta demo. La clave es el nombre del tema (el prompt del
# modelo lleva «aprender ahora: NOMBRE;» o «tema: NOMBRE;», no el id del nodo). Cada tema tiene su lección, su
# comprobación de opción múltiple (pregunta, opciones y respuesta correcta propias) y su reparación.
# Formato de cada paso: (predicción, resolución, cuerpo, (pregunta, correcta, incorrecta A, incorrecta B, explicación, idea A, idea B)).
TEMAS = {
    'Desengrase alcalino': {
        'gap': 'el desengrase alcalino antes del fosfatado',
        'explanation': 'El desengrase alcalino quita aceites, grasas y polvo de la pieza antes del fosfatado. Si queda aceite, el fosfatado no se fija y la pintura sale con huecos.',
        'example': 'Una pieza sale del corte con aceite; tras el desengrase y el enjuague, el polvo cubre toda la superficie.',
        'common_error': 'Creer que enjuagar con agua basta para quitar el aceite de corte.',
        'check': ('¿Para qué sirve el desengrase alcalino antes del fosfatado?', 'Para quitar aceites, grasas y polvo que impedirían que el fosfatado se fije.'),
        'guided': ('Si una pieza con aceite de corte pasa directo al fosfatado, ¿qué pasa con la capa? Explícalo con tus palabras.', 'El aceite impide que el fosfatado se fije y la pintura sale con huecos o se despega.'),
        'independent': ('Un lote sale con huecos en la pintura aunque el polvo y el horno estén bien. ¿Qué paso previo revisarías?', 'El desengrase: si la pieza conserva aceite, el polvo no se adhiere en esas zonas.'),
        'integration': ('En planta, una pieza de otro proveedor sale con manchas grasosas tras el fosfatado. ¿Qué cambiarías en la preparación y por qué?', 'Revisar el desengrase y el enjuague, porque el aceite debe quitarse antes del fosfatado.'),
        'steps': [
            ('¿Qué queda en la pieza después del mecanizado?', 'Quedan aceites y polvo de corte que no se ven a simple vista.', 'Antes de fosfatar hay que quitar lo que queda del mecanizado: aceites, grasas y polvo.',
             ('¿Qué busca quitar el desengrase alcalino?', 'Aceites, grasas y polvo que quedan de la fabricación', 'El óxido que se forma en el horno de curado', 'La carga electrostática del polvo en la cabina', 'El desengrase limpia la superficie que recibe el fosfatado.', 'Creer que el desengrase quita óxido', 'Creer que el desengrase carga el polvo')),
            ('¿Cómo sabes que la pieza quedó limpia?', 'Una superficie limpia deja que el agua del enjuague se extienda en una capa uniforme.', 'Tras el desengrase se enjuaga; si el agua forma gotas o cintas, aún hay aceite.',
             ('¿Qué indica que la pieza sigue con aceite después del desengrase?', 'El agua forma gotas o cintas en la superficie', 'La pieza queda brillante al secarse con aire', 'La pieza tarda poco en pasar a la cabina', 'Si el agua no moja de forma uniforme, el aceite sigue ahí.', 'Creer que el brillo prueba la limpieza', 'Creer que la rapidez prueba la limpieza')),
            ('¿Qué pasa si el baño está agotado o el tiempo es corto?', 'La suciedad no sale y la capa de fosfato queda irregular.', 'La concentración y el tiempo del baño deben cumplir la ficha del proceso; si no, la limpieza falla.',
             ('¿Qué debes controlar del baño de desengrase?', 'La concentración y el tiempo que indica la ficha del proceso', 'La altura del techo de la nave y el ruido de la línea', 'El color original que tenía la pieza al llegar a la nave', 'La ficha fija concentración y tiempo para que la limpieza funcione.', 'Creer que el baño funciona igual sin control', 'Creer que el color define la limpieza')),
        ],
    },
    'Fosfatado y enjuague': {
        'gap': 'el fosfatado y el enjuague antes de pintar',
        'explanation': 'El fosfatado forma una capa cristalina que ancla la pintura y frena la corrosión. El enjuague posterior quita sales que dejarían manchas o burbujas.',
        'example': 'Una pieza de acero pasa por fosfatado y enjuague; el polvo se fija y la capa no se levanta al curar.',
        'common_error': 'Creer que el fosfatado solo sirve para dar brillo a la pieza.',
        'check': ('¿Qué aporta el fosfatado a una pieza de acero antes de pintarla?', 'Una capa de anclaje que mejora la adherencia y frena la corrosión.'),
        'guided': ('Si el enjuague tras el fosfatado es insuficiente, ¿qué puede quedar en la superficie? Explícalo con tus palabras.', 'Sales del baño que dejan manchas o burbujas bajo la pintura.'),
        'independent': ('Una pieza fosfatada se oxida en pocos días antes de pintarla. ¿Qué revisarías del proceso?', 'El fosfatado y su enjuague: una capa mal formada o mal enjuagada protege poco.'),
        'integration': ('En un lote nuevo, la capa de polvo se levanta en las esquinas tras el horno. ¿Qué paso de la preparación sospecharías y por qué?', 'El fosfatado: si el anclaje es débil, la pintura no se sostiene en esas zonas.'),
        'steps': [
            ('¿Qué necesita la pintura para quedarse sobre el metal?', 'Un anclaje químico entre la capa de fosfato y la pintura.', 'El fosfatado crea una capa cristalina que la pintura agarra; sin ella la adhesión es menor.',
             ('¿Qué forma el fosfatado sobre el acero?', 'Una capa cristalina de anclaje para la pintura', 'Una capa lisa de cromo que da brillo', 'Una película de aceite que protege el metal', 'El fosfato crea una superficie que la pintura agarra y protege.', 'Creer que el fosfatado es solo estético', 'Creer que el fosfatado es una película de aceite')),
            ('¿Por qué no basta con fosfatar sin enjuagar?', 'Las sales del baño que quedan secas bajo la pintura causan manchas y burbujas.', 'El enjuague quita las sales del baño; si quedan, aparecen manchas o burbujas bajo la capa.',
             ('¿Qué puede causar un enjuague insuficiente?', 'Manchas y burbujas bajo la pintura', 'Un color más oscuro del polvo en el horno', 'Una carga mayor en la pistola de la cabina', 'Las sales secas que quedan debajo de la pintura generan defectos.', 'Creer que el enjuague solo da brillo', 'Creer que el enjuague cambia la carga del polvo')),
            ('¿Cómo se comprueba que la capa de fosfato es buena?', 'Se revisa el color y el peso de la capa con la ficha del proceso.', 'La capa debe cumplir su ficha: color uniforme y peso de recubrimiento dentro del rango indicado.',
             ('¿Con qué se compara la capa de fosfato para aceptarla?', 'Con la ficha del proceso: color uniforme y peso dentro del rango', 'Con el color del polvo que se usará en la cabina de pintura', 'Con la temperatura y la humedad de la nave de planta', 'La ficha fija el rango de color y peso aceptable.', 'Creer que cualquier color sirve', 'Creer que la temperatura de la nave define la capa')),
        ],
    },
    'Secado de la pieza': {
        'gap': 'el secado de la pieza antes de la cabina',
        'explanation': 'La pieza debe llegar a la cabina seca. La humedad residual forma burbujas y debilita la adhesión del polvo en esa zona.',
        'example': 'Una pieza sale del lavado con gotas en una arista; tras secarla en el horno de secado, la capa queda lisa.',
        'common_error': 'Creer que la humedad mejora la carga del polvo.',
        'check': ('¿Qué riesgo deja una pieza húmeda al entrar a la cabina?', 'Burbujas y mala adherencia del polvo en la zona mojada.'),
        'guided': ('Si una pieza sale del lavado con gotas y entra a la cabina, ¿qué le pasa a la capa? Explícalo con tus palabras.', 'La humedad genera burbujas y el polvo no se adhiere bien en esa zona.'),
        'independent': ('Un lote sale con burbujas solo en las aristas, aunque el polvo y el horno estén bien. ¿Qué revisarías primero?', 'El secado: la humedad que queda en las aristas genera las burbujas.'),
        'integration': ('Una pieza de fundición tarda en secarse en la línea de verano y sale con puntos en la capa. ¿Qué cambiarías y por qué?', 'El tiempo o la temperatura de secado, porque la humedad residual causa los puntos.'),
        'steps': [
            ('¿Qué queda en una pieza que sale del lavado?', 'Queda agua en huecos y aristas que no se ve a simple vista.', 'Tras el lavado el agua se queda en huecos y aristas; hay que secarla antes de pintar.',
             ('¿Dónde suele quedar agua después del lavado?', 'En huecos y aristas de la pieza', 'En la superficie plana que queda al aire', 'En la pistola de la cabina de pintura', 'Los huecos retienen agua que el aire no seca solo.', 'Creer que el agua solo queda en superficies planas', 'Creer que la pistola retiene agua de la pieza')),
            ('¿Qué pasa si la humedad llega a la cabina?', 'La humedad hace burbujas y debilita la adhesión del polvo.', 'Si la pieza entra húmeda, el agua se evapora bajo la capa y forma burbujas.',
             ('¿Qué efecto tiene la humedad bajo la capa de polvo?', 'Forma burbujas y debilita la adhesión', 'Hace la capa más brillante y lisa', 'Aumenta la carga del polvo en la pieza', 'El vapor atrapado bajo la capa crea burbujas.', 'Creer que la humedad mejora la capa', 'Creer que la humedad aumenta la carga')),
            ('¿Cómo sabes que la pieza está seca?', 'Una pieza seca no deja gotas ni cambios de color al tocarla.', 'El secado se controla con la temperatura y el tiempo de la ficha; no con el tacto.',
             ('¿Qué controla que el secado sea suficiente?', 'La temperatura y el tiempo indicados en la ficha', 'El color de la pieza al salir del lavado', 'La hora del turno de la línea', 'La ficha fija temperatura y tiempo para secar.', 'Creer que el color indica sequedad', 'Creer que la hora del turno seca la pieza')),
        ],
    },
    'Pistola y carga del polvo': {
        'gap': 'la carga que la pistola da al polvo',
        'explanation': 'La pistola da carga eléctrica al polvo al pasar por el electrodo. Con esa carga el polvo se dirige a la pieza conectada a tierra.',
        'example': 'Con la pistola bien ajustada, el polvo llega cargado y se reparte en la pieza sin caer al suelo.',
        'common_error': 'Creer que la carga funde el polvo antes de llegar a la pieza.',
        'check': ('¿Para qué sirve la carga que se da al polvo en la pistola?', 'Para que el polvo sea atraído por la pieza conectada a tierra.'),
        'guided': ('Si baja la carga de la pistola, ¿qué cambia en la capa? Explícalo con tus palabras.', 'El polvo se atrae menos y la capa queda más delgada e irregular.'),
        'independent': ('Una pieza sale con polvo que cae al suelo sin pegarse. ¿Qué revisarías en la pistola?', 'La carga del polvo: sin carga suficiente el polvo no se atrae a la pieza.'),
        'integration': ('En una línea nueva, el polvo sale de la pistola pero no se pega a la pieza de aluminio. ¿Qué compararías con otra línea?', 'La carga de la pistola y la conexión a tierra de la pieza, porque ambas determinan la atracción.'),
        'steps': [
            ('¿Qué hace la pistola con el polvo que sale?', 'La pistola le da una carga eléctrica al polvo al pasar por el electrodo.', 'El electrodo de la pistola carga el polvo; sin carga el polvo no se dirige a la pieza.',
             ('¿Qué le da la pistola al polvo?', 'Una carga eléctrica que lo dirige a la pieza', 'Calor para fundirlo antes de la pieza', 'Humedad para que se pegue mejor', 'El electrodo entrega carga, no calor ni humedad.', 'Creer que la pistola calienta el polvo', 'Creer que la pistola moja el polvo')),
            ('¿Qué pasa si el polvo lleva poca carga?', 'Se atrae menos polvo y la capa queda delgada o irregular.', 'Con poca carga el polvo se reparte mal y no cubre aristas ni huecos.',
             ('¿Qué efecto tiene una carga baja en la capa?', 'Menos atracción y una capa delgada o irregular', 'Una capa más gruesa y más brillante', 'Ninguno: la carga no afecta a la capa', 'El polvo se atrae menos y no cubre bien.', 'Creer que la carga solo da color', 'Creer que la carga no influye')),
            ('¿Cómo se comprueba que la carga es correcta?', 'Se mide la tensión de la pistola y se revisa la capa en la pieza.', 'La tensión de la pistola se ajusta a la ficha y se confirma en la capa de la pieza.',
             ('¿Con qué se confirma el ajuste de carga de la pistola?', 'Con la tensión de la ficha y la capa en la pieza', 'Con el peso del polvo que queda en la tolva de la pistola', 'Con el número de piezas que se pintan en cada turno', 'La ficha fija la tensión y la capa confirma el resultado.', 'Creer que el peso del polvo mide la carga', 'Creer que el turno define la carga')),
        ],
    },
    'Caudal y presión de aire': {
        'gap': 'el caudal y la presión de aire del polvo',
        'explanation': 'El caudal de polvo y la presión de aire deciden cuánto polvo llega a la pieza por unidad de tiempo, y por tanto el espesor de la capa.',
        'example': 'Al subir el caudal sin cambiar la carga, la pieza sale con más espesor en la zona que más recibe.',
        'common_error': 'Creer que más polvo siempre deja la capa más fina.',
        'check': ('¿Qué pasa con la capa si sube el caudal de polvo sin cambiar la carga?', 'La capa se engruesa y puede salir irregular en esa zona.'),
        'guided': ('Si la presión de aire baja, ¿qué cambia en el polvo que llega a la pieza? Explícalo con tus palabras.', 'Llega menos polvo por unidad de tiempo y la capa se adelgaza.'),
        'independent': ('Una capa sale gruesa en una zona y fina en otra de la misma pieza. ¿Qué ajuste revisarías primero?', 'El caudal y la presión que llegan a cada zona de la pistola.'),
        'integration': ('En una línea nueva, las piezas grandes salen más gruesas que las pequeñas con el mismo ajuste. ¿Qué explicarías?', 'El caudal por unidad de tiempo: las piezas grandes reciben más polvo en el mismo tiempo de pasada.'),
        'steps': [
            ('¿Qué controla el caudal de polvo?', 'El caudal fija cuánto polvo sale de la pistola por unidad de tiempo.', 'El caudal de polvo y el aire de transporte definen la cantidad de polvo que llega a la pieza.',
             ('¿Qué define el caudal de polvo?', 'La cantidad de polvo que sale por unidad de tiempo', 'La temperatura de la pieza al entrar al horno de curado', 'El color del polvo que trae su envase de fábrica', 'El caudal mide polvo por tiempo, no color ni temperatura.', 'Creer que el caudal cambia el color', 'Creer que el caudal calienta la pieza')),
            ('¿Qué pasa si sube el caudal?', 'Llega más polvo a la pieza y la capa se engruesa.', 'Más caudal con la misma carga aporta más polvo sobre la pieza, así que la capa crece.',
             ('¿Qué efecto tiene subir el caudal con la misma carga?', 'La capa se engruesa en la zona que recibe más polvo', 'La capa se adelgaza porque se reparte mejor', 'La capa no cambia porque el caudal no influye', 'Más polvo por tiempo aumenta el espesor.', 'Creer que más polvo adelgaza la capa', 'Creer que el caudal no influye en el espesor')),
            ('¿Cómo se ajusta el caudal a una capa correcta?', 'Se mide el espesor en varias zonas y se corrige el caudal.', 'Se mide el espesor, se compara con la ficha y se ajusta el caudal o la presión.',
             ('¿Qué se hace si la capa queda más gruesa que la ficha?', 'Bajar el caudal o la presión y volver a medir', 'Subir el caudal para repartir mejor el polvo', 'Cambiar el color del polvo de la cabina', 'Bajar el aporte de polvo reduce el espesor.', 'Creer que subir el caudal reparte el espesor', 'Creer que el color cambia el espesor')),
        ],
    },
    'Distancia y ángulo de pistola': {
        'gap': 'la distancia y el ángulo de la pistola',
        'explanation': 'La distancia y el ángulo de la pistola determinan cómo llega el polvo a cada zona. Bien ajustados, cubren aristas y huecos con una capa uniforme.',
        'example': 'Una pieza con huecos profundos se pinta girando la pistola para que el polvo llegue dentro.',
        'common_error': 'Creer que el ángulo calienta el polvo.',
        'check': ('¿Para qué se ajusta la distancia y el ángulo de la pistola?', 'Para cubrir aristas y huecos con una capa uniforme.'),
        'guided': ('Si la pistola queda demasiado lejos, ¿qué pasa con las aristas? Explícalo con tus palabras.', 'El polvo llega con menos fuerza y las aristas quedan con poca capa.'),
        'independent': ('Una pieza con huecos profundos sale sin pintura dentro. ¿Qué ajuste de la pistola harías?', 'Acercar la pistola y ajustar el ángulo para que el polvo llegue dentro del hueco.'),
        'integration': ('Una pieza nueva tiene aristas vivas que se ven con poca capa. ¿Qué revisarías en la pistola y por qué?', 'La distancia y el ángulo, porque determinan cuánto polvo llega a esas aristas.'),
        'steps': [
            ('¿Qué cambia al acercar la pistola a la pieza?', 'El polvo llega con más fuerza y cubre mejor la zona cercana.', 'La distancia cambia la cobertura: cerca hay más polvo en la zona; lejos, menos.',
             ('¿Qué cambia al acercar la pistola a la pieza?', 'El polvo llega con más fuerza y cubre mejor la zona', 'El polvo se funde antes de tocar la pieza', 'El polvo se mezcla con el aire de la nave', 'La distancia altera la cobertura, no la temperatura.', 'Creer que la cercanía funde el polvo', 'Creer que la cercanía mezcla el polvo con el aire')),
            ('¿Para qué sirve girar la pistola?', 'El ángulo lleva el polvo a huecos y zonas que el chorro directo no alcanza.', 'Un ángulo adecuado lleva el polvo a huecos y aristas que de frente quedarían sin capa.',
             ('¿Para qué sirve el ángulo de la pistola?', 'Para llevar el polvo a huecos y zonas ocultas', 'Para calentar la pieza en un punto concreto', 'Para ahorrar polvo sin importar el resultado', 'El ángulo cambia la zona que el chorro alcanza.', 'Creer que el ángulo calienta la pieza', 'Creer que ahorrar polvo basta')),
            ('¿Cómo compruebas que la cobertura es suficiente?', 'Se revisa la capa en aristas y huecos, no solo en caras planas.', 'La cobertura se comprueba en aristas y huecos; una cara plana puede verse bien y no bastar.',
             ('¿Dónde debes revisar la capa para confirmar la cobertura?', 'En aristas y huecos, además de las caras planas', 'Solo en la cara más visible de la pieza', 'En la tolva donde está guardado el polvo', 'Las aristas y huecos suelen quedar con menos capa.', 'Creer que la cara plana basta', 'Creer que la tolva muestra la capa')),
        ],
    },
    'Control del espesor en la línea': {
        'gap': 'el control del espesor durante la producción',
        'explanation': 'Medir el espesor durante la producción permite corregir la carga o el caudal antes de rechazar lotes enteros.',
        'example': 'Cada hora se mide el espesor en tres piezas; si sube, se ajusta el caudal antes de que el lote entero salga mal.',
        'common_error': 'Creer que una sola medición al final del turno basta.',
        'check': ('¿Cómo se controla el espesor de la capa durante la producción?', 'Con mediciones periódicas y ajustes de carga y caudal.'),
        'guided': ('Si el espesor sube poco a poco durante el turno, ¿qué harías antes de que el lote salga mal? Explícalo con tus palabras.', 'Medir y ajustar el caudal o la carga antes de seguir pintando.'),
        'independent': ('Una medición sale fuera de rango a media mañana. ¿Qué haces con las piezas pintadas desde la última medición buena?', 'Separarlas y revisarlas: el espesor pudo cambiar desde la última medición correcta.'),
        'integration': ('En una línea nueva, los rechazos aparecen al final del turno. ¿Qué cambio de control propondrías?', 'Medir durante el turno, no solo al final, para corregir antes de rechazar.'),
        'steps': [
            ('¿Cuándo conviene medir el espesor?', 'Durante la producción, para corregir a tiempo.', 'Medir solo al final llega tarde: las piezas ya salieron con espesor fuera de ficha.',
             ('¿Cuándo conviene medir el espesor para corregir a tiempo?', 'Durante la producción, en intervalos definidos', 'Solo al final del turno de la línea', 'Solo cuando el cliente se queja', 'Medir durante el turno permite corregir antes de rechazar.', 'Creer que una medición final basta', 'Creer que el cliente avisa a tiempo')),
            ('¿Qué se ajusta si el espesor sale alto?', 'Se baja la carga o el caudal y se vuelve a medir.', 'Con el espesor alto se ajusta la carga o el caudal y se mide otra vez antes de seguir.',
             ('¿Qué se ajusta si el espesor sale alto?', 'La carga o el caudal, y luego se vuelve a medir', 'El color del polvo que se usa en la cabina', 'La hora de entrada de las piezas al horno', 'Bajar la carga o el caudal reduce el espesor.', 'Creer que el color cambia el espesor', 'Creer que la hora cambia el espesor')),
            ('¿Qué pasa con las piezas pintadas desde la última medición buena?', 'Pueden estar fuera de ficha y deben revisarse antes de liberarlas.', 'Desde la última medición correcta se revisan las piezas: pudieron salir fuera de rango.',
             ('¿Qué hacer con las piezas pintadas desde la última medición buena?', 'Revisarlas antes de liberarlas', 'Liberarlas porque la producción ya terminó', 'Repintarlas sin medirlas de nuevo', 'El espesor pudo cambiar desde la última medición.', 'Creer que la última medición vale para todo el turno', 'Creer que repintar sin medir corrige el espesor')),
        ],
    },
    'Perfil de temperatura del horno': {
        'gap': 'el perfil de temperatura del horno de curado',
        'explanation': 'El perfil de temperatura describe cómo sube y se mantiene la temperatura de la pieza en el horno. Seguirlo es lo que hace que el polvo cure bien.',
        'example': 'Una pieza sube en la rampa del horno hasta la temperatura de curado y se mantiene el tiempo indicado en la ficha.',
        'common_error': 'Creer que el perfil es el consumo de gas del horno.',
        'check': ('¿Qué indica el perfil de temperatura del horno de curado?', 'La curva de calentamiento que la pieza debe seguir para curar bien.'),
        'guided': ('Si la pieza sube demasiado rápido en el horno, ¿qué puede pasar con la capa? Explícalo con tus palabras.', 'La capa puede no curar bien o quedar con defectos en la superficie.'),
        'independent': ('Una capa sale blanda aunque el horno marque la temperatura correcta. ¿Qué revisarías del perfil?', 'La temperatura de la pieza durante la rampa y la permanencia, no solo la del horno.'),
        'integration': ('En una pieza gruesa la capa sale blanda, en una delgada bien. ¿Qué explica la diferencia?', 'La pieza gruesa tarda más en llegar a la temperatura de curado; el perfil debe seguirse en la pieza.'),
        'steps': [
            ('¿Qué se mide en el perfil del horno?', 'La temperatura de la pieza en el tiempo, no solo la del aire del horno.', 'El perfil sigue la temperatura de la pieza a lo largo del tiempo dentro del horno.',
             ('¿Qué sigue el perfil de temperatura?', 'La temperatura de la pieza a lo largo del tiempo', 'El gas que consume el horno en el turno', 'La temperatura máxima de la nave de planta', 'El perfil describe la pieza en el tiempo, no el consumo.', 'Creer que el perfil mide el gas', 'Creer que la nave define el perfil')),
            ('¿Qué pasa si la rampa sube demasiado rápido?', 'La superficie puede cerrarse antes de que el interior llegue a temperatura.', 'Una rampa rápida deja el interior de la pieza frío; la capa puede curar mal por dentro.',
             ('¿Qué puede causar una rampa de calentamiento demasiado rápida?', 'Curado irregular por el interior frío de la pieza', 'Una capa más brillante por el calor rápido', 'Un color más claro en el polvo de la pistola', 'El interior tarda en llegar a temperatura.', 'Creer que el calor rápido da brillo', 'Creer que el calor cambia el color del polvo')),
            ('¿Cómo se comprueba que el perfil se siguió?', 'Con el registro de temperatura de la pieza y la ficha del producto.', 'El registro de la pieza se compara con la ficha del producto; así se confirma el perfil.',
             ('¿Con qué se confirma que se siguió el perfil de curado?', 'Con el registro de la pieza y la ficha del producto', 'Con el número de piezas que pasaron por el horno', 'Con la hora en que se encendió el horno', 'El registro de la pieza compara lo que pasó con la ficha.', 'Creer que el número de piezas confirma el perfil', 'Creer que la hora de encendido confirma el curado')),
        ],
    },
    'Tiempo de permanencia': {
        'gap': 'el tiempo de permanencia en el horno',
        'explanation': 'El tiempo de permanencia es lo que la capa necesita a la temperatura de curado. Junto con la temperatura completa el curado del polvo.',
        'example': 'La ficha indica el tiempo exacto a la temperatura de curado; una pieza que sale antes queda con la capa sin curar.',
        'common_error': 'Creer que más tiempo en el horno pinta mejor la pieza.',
        'check': ('¿Por qué se fija el tiempo de permanencia en el horno?', 'Porque la capa necesita ese tiempo para curar según la ficha técnica.'),
        'guided': ('Si una pieza sale del horno antes del tiempo de la ficha, ¿qué pasa con la capa? Explícalo con tus palabras.', 'La capa no termina de curar y pierde dureza y adherencia.'),
        'independent': ('Una capa sale con mala adherencia aunque la temperatura fue correcta. ¿Qué parámetro revisarías?', 'El tiempo de permanencia: la temperatura sola no completa el curado.'),
        'integration': ('Un cliente pide acortar el horno para ganar producción. ¿Qué le responderías con base en la ficha?', 'Que el tiempo de permanencia lo fija la ficha; acortarlo deja la capa sin curar.'),
        'steps': [
            ('¿Qué completa el curado junto con la temperatura?', 'El tiempo que la pieza permanece a esa temperatura.', 'El curado depende de la temperatura y del tiempo; ninguno de los dos basta por sí solo.',
             ('¿Qué completa el curado junto con la temperatura?', 'El tiempo de permanencia a esa temperatura', 'El color final de la capa en la pieza', 'La cantidad de piezas que pasan a la vez', 'Temperatura y tiempo juntos completan el curado.', 'Creer que la temperatura sola cura', 'Creer que el color cura la capa')),
            ('¿Quién fija el tiempo de permanencia?', 'La ficha técnica del polvo, no la costumbre del operador.', 'La ficha técnica del polvo indica el tiempo; no debe cambiarse por costumbre o por prisa.',
             ('¿Qué fija el tiempo de permanencia correcto?', 'La ficha técnica del polvo', 'La costumbre del turno anterior', 'El tiempo que tarda el horno en apagarse', 'El fabricante del polvo lo especifica en su ficha.', 'Creer que el turno anterior tiene la razón', 'Creer que el horno decide el tiempo')),
            ('¿Qué pasa si se pasa del tiempo?', 'Más tiempo no pinta mejor: puede degradar la capa.', 'Pasarse del tiempo puede degradar la capa; más tiempo no mejora la pintura.',
             ('¿Qué puede pasar si la pieza permanece más tiempo del indicado?', 'La capa puede degradarse en lugar de mejorar', 'La capa queda más brillante y lisa', 'No pasa nada: más tiempo siempre es mejor', 'La ficha marca el tiempo que la capa necesita.', 'Creer que más tiempo pinta mejor', 'Creer que el tiempo extra no tiene efecto')),
        ],
    },
    'Enfriamiento de la pieza': {
        'gap': 'el enfriamiento de la pieza antes de inspeccionarla',
        'explanation': 'Tras el horno la pieza se enfría antes de tocarla o medirla. Medirla caliente puede dañar la capa y dar lecturas falsas.',
        'example': 'Una pieza sale del horno todavía caliente; se espera a que baje de temperatura antes de medir el espesor.',
        'common_error': 'Creer que enfriar la pieza hace que la capa cure más rápido.',
        'check': ('¿Por qué la pieza se enfría antes de inspeccionarla?', 'Para poder tocarla y medirla sin riesgo ni deformar la capa.'),
        'guided': ('Si se mide una pieza recién salida del horno, ¿qué puede fallar? Explícalo con tus palabras.', 'La lectura puede variar y la capa blanda puede marcarse con el instrumento.'),
        'independent': ('Dos mediciones de la misma pieza dan valores distintos: una en caliente, otra al enfriarse. ¿Qué explica la diferencia?', 'La pieza caliente cambia la lectura; hay que medir cuando esté a temperatura de inspección.'),
        'integration': ('En la línea se quiere ganar tiempo midiendo la pieza al salir del horno. ¿Qué propondrías?', 'Medir tras el enfriamiento indicado, porque medir caliente da lecturas falsas.'),
        'steps': [
            ('¿Qué le pasa a la capa recién salida del horno?', 'Está blanda y puede marcarse con el contacto o la medición.', 'La capa recién curada sigue caliente y puede marcarse si se toca o se mide.',
             ('¿Por qué no se toca la capa recién salida del horno?', 'Porque puede marcarse con el contacto', 'Porque el polvo se carga de nuevo al enfriarse', 'Porque el horno sigue encendido y da calor', 'La capa caliente puede marcarse y deformarse.', 'Creer que la capa se carga al enfriarse', 'Creer que el horno sigue calentando la pieza')),
            ('¿Por qué la lectura cambia con la temperatura?', 'El instrumento y la capa se comportan distinto con la pieza caliente.', 'Medir caliente cambia la lectura; por eso el instrumento se usa a la temperatura indicada.',
             ('¿Qué puede hacer que una lectura en caliente sea falsa?', 'La temperatura cambia la lectura del instrumento', 'El color del polvo se refleja en el instrumento', 'La hora del turno altera el valor medido', 'La ficha indica medir a temperatura de inspección.', 'Creer que el color altera la lectura', 'Creer que la hora altera la lectura')),
            ('¿Acelera el enfriamiento el curado?', 'No: el curado ya ocurrió en el horno y no se acelera enfriando.', 'El curado termina en el horno; enfriar rápido no completa la capa.',
             ('¿Qué ocurre con el curado al enfriar la pieza?', 'Ya terminó en el horno; enfriar no lo acelera', 'Se completa al enfriar con aire frío', 'Se detiene y debe repetirse en la cabina', 'El curado se hace con el calor del horno.', 'Creer que el aire frío completa el curado', 'Creer que la cabina termina el curado')),
        ],
    },
    'Prueba de curado': {
        'gap': 'la prueba de curado de la capa',
        'explanation': 'La prueba de curado compara la capa con la especificación del producto en laboratorio: dureza, adherencia y apariencia.',
        'example': 'Una muestra del lote se prueba con la especificación; si cumple, el horno cumplió el curado.',
        'common_error': 'Creer que el horno completo se prueba con un termómetro.',
        'check': ('¿Qué confirma una prueba de curado en laboratorio?', 'Que la capa alcanzó la dureza y adherencia que pide la especificación.'),
        'guided': ('Si una muestra falla la prueba de curado, ¿qué revisarías primero? Explícalo con tus palabras.', 'El perfil del horno y el tiempo de permanencia de ese lote.'),
        'independent': ('Un lote pasa la temperatura del horno pero falla la prueba de dureza. ¿Qué se concluye?', 'El curado no se completó: la temperatura sola no prueba la dureza de la capa.'),
        'integration': ('Un cliente pregunta si basta con medir la temperatura del horno para aceptar un lote. ¿Qué le respondes?', 'No: la prueba de curado mide la capa contra la especificación.'),
        'steps': [
            ('¿Qué mide la prueba de curado?', 'La capa frente a la especificación del producto.', 'La prueba de curado compara la capa con la especificación; no mide el horno.',
             ('¿Qué compara la prueba de curado?', 'La capa con la especificación del producto', 'El horno con su manual de fábrica', 'El polvo con el color del catálogo', 'La prueba mide la capa, no el equipo.', 'Creer que la prueba mide el horno', 'Creer que el color del catálogo prueba el curado')),
            ('¿Qué se hace con un lote que falla la prueba?', 'Se separa y se revisa el proceso antes de liberarlo.', 'Un lote que falla se separa y se revisa el proceso antes de liberar nada más.',
             ('¿Qué hacer con un lote que falla la prueba de curado?', 'Separarlo y revisar el proceso antes de liberar', 'Liberarlo porque la temperatura fue correcta', 'Repetir la prueba hasta que pase', 'Un lote que falla no cumple la especificación.', 'Creer que la temperatura basta', 'Creer que repetir la prueba cambia el resultado')),
            ('¿Cuándo se hace la prueba de curado?', 'Sobre muestras del lote, según el plan de control.', 'Se toman muestras del lote según el plan de control y se prueban contra la especificación.',
             ('¿Sobre qué se hace la prueba de curado?', 'Sobre muestras del lote, según el plan de control', 'Sobre el horno completo cada hora', 'Sobre el polvo antes de entrar a la cabina', 'El plan de control indica qué muestras probar.', 'Creer que se prueba el horno cada hora', 'Creer que el polvo se prueba antes de pintar')),
        ],
    },
    'Medición del espesor': {
        'gap': 'la medición del espesor de la película',
        'explanation': 'Medir el espesor en varias zonas, incluidas aristas y caras planas, muestra si la capa cumple la ficha en toda la pieza.',
        'example': 'Se miden cinco puntos de la pieza, tres de ellos en aristas; el espesor debe estar dentro del rango en todos.',
        'common_error': 'Creer que medir una cara plana basta para toda la pieza.',
        'check': ('¿Cómo se mide el espesor de la película en la inspección?', 'Con un medidor en varias zonas de la pieza, incluidas las aristas.'),
        'guided': ('Si solo se mide una cara plana, ¿qué puede quedar sin ver? Explícalo con tus palabras.', 'Las aristas y los huecos, que suelen tener espesor distinto.'),
        'independent': ('Una pieza cumple en sus caras planas pero las aristas quedan finas. ¿Qué decides?', 'La pieza no cumple: el espesor debe estar en rango también en las aristas.'),
        'integration': ('Un medidor marca distinto al cambiar de punto en la misma cara. ¿Qué revisarías?', 'La forma de medir: puntos, apoyo del medidor y calibración, antes de juzgar la pieza.'),
        'steps': [
            ('¿Dónde se mide el espesor?', 'En varias zonas de la pieza, no en un solo punto.', 'Se mide en varias zonas porque el espesor no es igual en toda la pieza.',
             ('¿Dónde debe medirse el espesor de la película?', 'En varias zonas de la pieza, incluidas aristas', 'Solo en el centro de la cara más grande', 'En la tapa de la caja del instrumento', 'Las aristas suelen tener espesor distinto que las caras.', 'Creer que una cara basta', 'Creer que el instrumento mide la tapa')),
            ('¿Qué pasa si el medidor apoya mal?', 'La lectura cambia y puede aceptar o rechazar una pieza por error.', 'Un apoyo irregular da lecturas distintas en el mismo punto; hay que medir con cuidado.',
             ('¿Qué puede causar una lectura distinta en el mismo punto?', 'Un apoyo irregular del medidor', 'El color de la pieza en el turno de la mañana', 'La hora a la que se mide la pieza', 'El apoyo del medidor cambia la lectura.', 'Creer que el color cambia el espesor', 'Creer que la hora cambia la lectura')),
            ('¿Cómo se sabe que el medidor es fiable?', 'Se calibra con patrones y se revisa a intervalos definidos.', 'El medidor se calibra con patrones de referencia antes de usarlo y a intervalos definidos.',
             ('¿Cómo se asegura que el medidor de espesor es fiable?', 'Calibrándolo con patrones de referencia', 'Usándolo solo en la primera pieza del turno', 'Cambiándolo cada semana sin medir', 'La calibración con patrones confirma la lectura.', 'Creer que la primera pieza calibra el medidor', 'Creer que cambiarlo sin medir basta')),
        ],
    },
    'Defectos: naranja y cráteres': {
        'gap': 'la naranja y los cráteres en la capa',
        'explanation': 'La naranja es una textura de cáscara y los cráteres son hoyos en la capa. Suelen venir de espesor, curado o contaminación de la superficie.',
        'example': 'Una capa sale con textura de cáscara en toda la pieza; se revisan el espesor y el curado antes de cambiar el polvo.',
        'common_error': 'Creer que la naranja es un problema de color del polvo.',
        'check': ('¿Qué causa la naranja en una capa de polvo?', 'Una capa irregular que deja textura de cáscara por el curado o el espesor.'),
        'guided': ('Si aparecen cráteres pequeños en una pieza con aceite, ¿qué causa sospecharías? Explícalo con tus palabras.', 'Contaminación de la superficie: el aceite impide que el polvo cubra esas zonas.'),
        'independent': ('Una capa sale con naranja solo en las caras planas y con espesor alto. ¿Qué ajuste harías?', 'Bajar la carga o el caudal para reducir el espesor y repetir la medición.'),
        'integration': ('Un lote con naranja coincide con un cambio de proveedor de polvo. ¿Qué compararías primero?', 'La ficha del polvo nuevo y el curado: el defecto puede venir del producto o del horno.'),
        'steps': [
            ('¿Qué se ve en la superficie con naranja?', 'Textura de cáscara sobre la capa, no color distinto.', 'La naranja se reconoce por la textura de cáscara en la superficie de la capa.',
             ('¿Cómo se reconoce la naranja en la capa?', 'Por una textura de cáscara en la superficie', 'Por un color más claro de lo especificado', 'Por una capa demasiado brillante', 'La naranja es textura, no color ni brillo.', 'Creer que es un problema de color', 'Creer que el brillo indica naranja')),
            ('¿Qué puede causar los cráteres?', 'Restos de aceite o humedad que impiden cubrir la zona.', 'Los cráteres suelen venir de aceite o humedad que dejan zonas sin cubrir.',
             ('¿Qué suele causar los cráteres en la capa?', 'Aceite o humedad en la superficie', 'Un color de polvo más oscuro de lo normal', 'Un caudal demasiado bajo en la pistola', 'Los restos en la superficie impiden cubrir la zona.', 'Creer que el color causa cráteres', 'Creer que el caudal bajo causa cráteres')),
            ('¿Qué se corrige primero?', 'La causa: limpieza, espesor o curado, según lo que se midió.', 'Antes de cambiar el polvo se corrige la causa: limpieza, espesor o curado.',
             ('¿Qué se corrige antes de cambiar el polvo?', 'La causa: limpieza, espesor o curado', 'Siempre el polvo, porque es lo más caro', 'La temperatura de la nave de planta', 'Cambiar el polvo sin corregir la causa repite el defecto.', 'Creer que el polvo siempre es la causa', 'Creer que la nave causa la naranja')),
        ],
    },
    'Prueba de adherencia': {
        'gap': 'la prueba de adherencia de la capa',
        'explanation': 'La prueba de adherencia intenta despegar la capa, por corte o con cinta, para ver si está bien unida a la pieza.',
        'example': 'Se hace un corte en cuadrícula y se pega cinta; si la capa se levanta, la adherencia no es suficiente.',
        'common_error': 'Creer que el color de la capa prueba que se adhiere.',
        'check': ('¿Qué prueba confirma que la capa se adhiere a la pieza?', 'Una prueba de corte o de cinta que intenta despegar la capa.'),
        'guided': ('Si la cinta levanta parte de la capa, ¿qué significa? Explícalo con tus palabras.', 'La adherencia es insuficiente en esa zona.'),
        'independent': ('Una pieza pasa la inspección visual pero la cinta levanta la capa. ¿Qué decides?', 'Retener el lote: la adherencia no cumple aunque el aspecto sea bueno.'),
        'integration': ('El fosfatado es nuevo en la línea y la cinta levanta la capa. ¿Qué compararías?', 'El fosfatado y el enjuague, porque una capa mal anclada se despega con la cinta.'),
        'steps': [
            ('¿Qué mide la prueba de cinta?', 'Qué tan bien se sujeta la capa a la pieza.', 'La cinta intenta despegar la capa; mide cuánto se sujeta a la pieza, no su color.',
             ('¿Qué mide la prueba de cinta?', 'Qué tan firme se sujeta la capa a la pieza', 'El color exacto de la capa en la pieza', 'El peso de la pieza antes de pintarla', 'La cinta mide la unión de la capa con el metal.', 'Creer que la prueba mide el color', 'Creer que la prueba mide el peso')),
            ('¿Cómo se hace la prueba de corte?', 'Un corte en cuadrícula y cinta sobre la zona cortada.', 'Se hace un corte en cuadrícula sobre la capa, se pega cinta y se retira de golpe.',
             ('¿Cómo se hace una prueba de corte en cuadrícula?', 'Cortando la capa en cuadrícula y retirando cinta', 'Calentando la pieza y mirando el brillo', 'Midiendo el peso de la capa con una balanza', 'El corte deja ver si la capa se levanta.', 'Creer que el calor prueba la adherencia', 'Creer que el peso prueba la adherencia')),
            ('¿Qué significa que la capa se levante?', 'La adherencia es insuficiente y el lote no debe liberarse.', 'Si la capa se levanta con la cinta, la adherencia no cumple y el lote se retiene.',
             ('¿Qué significa que la capa se levante con la cinta?', 'La adherencia es insuficiente', 'La capa tiene el espesor correcto', 'El polvo está demasiado cargado en la pistola', 'Una capa levantada no se fija a la pieza.', 'Creer que el espesor explica el levantamiento', 'Creer que la carga explica el levantamiento')),
        ],
    },
    'Registro y liberación del lote': {
        'gap': 'el registro de resultados antes de liberar un lote',
        'explanation': 'Antes de liberar un lote se registran sus resultados. Así queda trazabilidad y se puede rastrear la causa si aparece un defecto después.',
        'example': 'Un lote se libera con su registro de espesor, curado y adherencia; si el cliente reclama, la causa se encuentra en minutos.',
        'common_error': 'Creer que registrar es un trámite que retrasa la línea sin valor.',
        'check': ('¿Por qué se registran los resultados antes de liberar un lote?', 'Para tener trazabilidad y decidir si el lote cumple la especificación.'),
        'guided': ('Si un defecto aparece semanas después, ¿qué ayuda a encontrar la causa? Explícalo con tus palabras.', 'El registro del lote: sus resultados de espesor, curado y adherencia.'),
        'independent': ('Un lote sin registro cumple en apariencia. ¿Puede liberarse? Explica por qué.', 'No: sin registro no hay evidencia de que cumpla la especificación.'),
        'integration': ('Un cliente pide la trazabilidad de un lote con defecto. ¿Qué buscarías en el registro?', 'El lote, sus mediciones de espesor, curado y adherencia, y la fecha de cada prueba.'),
        'steps': [
            ('¿Qué da trazabilidad a un lote?', 'Sus resultados registrados, ligados al lote.', 'El registro liga cada resultado a su lote y deja rastro de lo que se hizo.',
             ('¿Qué da trazabilidad a un lote?', 'Sus resultados registrados y ligados al lote', 'El número de cajas en el almacén', 'La opinión del operador del turno', 'El registro liga resultados y lote.', 'Creer que el número de cajas da trazabilidad', 'Creer que la opinión basta')),
            ('¿Qué decide el registro antes de liberar?', 'Si el lote cumple la especificación con los datos registrados.', 'Con los resultados registrados se decide si el lote cumple la especificación.',
             ('¿Qué decide el registro antes de liberar un lote?', 'Si el lote cumple la especificación', 'Cuántas piezas se venden a cada cliente', 'En qué turno salió el lote de la línea', 'Los datos registrados confirman el cumplimiento.', 'Creer que las ventas deciden la liberación', 'Creer que el turno decide la liberación')),
            ('¿Qué ocurre si aparece un defecto después?', 'El registro permite rastrear la causa en el proceso.', 'Con el registro se busca la causa del defecto en el proceso, no se adivina.',
             ('¿Qué permite el registro si aparece un defecto después?', 'Rastrear la causa en el proceso', 'Liberar el lote sin revisarlo otra vez', 'Borrar la evidencia del lote', 'El registro sirve para encontrar la causa.', 'Creer que el registro sobra después', 'Creer que el defecto se corrige solo')),
        ],
    },
}


TEMA_LEGACY = 'Carga electrostática'  # su contenido sigue en _lesson_polvo() y _steps_polvo() (texto original del recorrido)
AREA_NAMES = [name for area in AREA_TOPICS.values() for name, _outcome in area]


def _tema(prompt):
    """Nombre del tema que pide el prompt: «aprender ahora: X;» o «tema: X;»; si no aparece, el nombre conocido más largo."""
    m = re.search(r'(?:aprender ahora|tema): ([^;.]+)[;.]', prompt, re.IGNORECASE)
    if m and m.group(1).strip() in AREA_NAMES:
        return m.group(1).strip()
    found = [n for n in AREA_NAMES if n in prompt]
    return max(found, key=len) if found else 'Desengrase alcalino'


def _paso_check(q, correcta, wa, wb, explicacion, idea_a, idea_b):
    return {'prompt': q, 'correct_option_id': 'a', 'explanation': explicacion,
            'options': [{'id': 'a', 'text': correcta}, {'id': 'b', 'text': wa, 'misconception': idea_a},
                        {'id': 'c', 'text': wb, 'misconception': idea_b}]}


def _bundle(name):
    """Contenido de un tema: lección, comprobación, actividades y pasos. Misma forma para todos los temas."""
    if name == TEMA_LEGACY:
        lec, pasos = _lesson_polvo(), _steps_polvo()['steps']
        return {'gap': 'la carga electrostática y la conexión a tierra de la pieza', 'explanation': lec['explanation'], 'example': lec['example'],
                'common_error': lec['common_error'], 'check': (lec['check']['prompt'], lec['check']['reference']),
                'guided': (lec['guided']['prompt'], lec['guided']['reference']), 'independent': (lec['independent']['prompt'], lec['independent']['reference']),
                'integration': (lec['integration']['prompt'], lec['integration']['reference']), 'steps': pasos}
    t = TEMAS[name]
    return {'gap': t['gap'], 'explanation': t['explanation'], 'example': t['example'], 'common_error': t['common_error'],
            'check': t['check'], 'guided': t['guided'], 'independent': t['independent'], 'integration': t['integration'],
            'steps': [{'predict': p, 'resolution': r, 'body': b, 'check': _paso_check(*m)} for p, r, b, m in t['steps']]}


def _lesson(prompt=''):
    b = _bundle(_tema(prompt))
    return {'explanation': b['explanation'], 'example': b['example'], 'common_error': b['common_error'],
            'check': _q(b['check'][0], b['check'][1], 'explanation', ['conceptual']),
            'guided': _q(b['guided'][0], b['guided'][1], 'application', ['direct_application']),
            'independent': _q(b['independent'][0], b['independent'][1], 'application', ['direct_application']),
            'integration': {'prompt': b['integration'][0], 'reference': b['integration'][1], 'kind': 'context_case',
                            'observable_dimensions': ['contextual_application'], 'novelty_basis': 'Caso de planta distinto al ejemplo.'},
            'citations': []}


def _steps(prompt=''):
    return {'steps': [{'predict': p['predict'], 'resolution': p['resolution'], 'body': p['body'], 'check': p['check']}
                      for p in _bundle(_tema(prompt))['steps']]}


def _direct_package(otro_angulo=False, prompt=''):
    """Enseñanza directa (direct_teaching_v1) del tema del prompt: ideas, pasos, ejemplo análogo y una comprobación local.
    Con otro_angulo (peldaño 2) los pasos son otros: el validador rechaza repetirlos."""
    name = _tema(prompt)
    b = _bundle(name)
    st = b['steps']
    pasos = [{'body': st[0]['body']}, {'body': st[1]['body']}]
    if otro_angulo:
        pasos = [{'body': 'Compara «%s» con algo cotidiano que ya conozcas y busca la misma causa.' % name},
                 {'body': 'Aplica esa misma causa a una pieza de la cabina: ¿qué debería pasar en la capa?'}]
    return {'needs': ['Saber explicar «%s» con tus palabras.' % name],
            'steps': pasos,
            'worked': {'prompt': 'Caso de planta: ' + b['example'] + ' ¿Qué pasa y por qué?',
                       'steps': [st[0]['resolution'], st[1]['resolution']]},
            'check': st[0]['check']}


def _fp(texto):
    """Huella de un enunciado, igual que la de la comprobación de la app (sin acentos ni signos, minúsculas)."""
    return re.sub(r'[^a-z0-9áéíóúüñ]+', ' ', texto.lower()).strip()


def _previas(prompt):
    """Huellas de las preguntas que la app ya usó (la lista JSON que va en el prompt de comprobación)."""
    m = re.search(r'parafrasees estas preguntas: (\[.*?\])\. ', prompt, re.S)
    try:
        return {_fp(x) for x in json.loads(m.group(1))} if m else set()
    except ValueError:
        return set()


def _review(prompt):
    """Pregunta de repaso o de comprobación del tema. Respeta la familia y la dimensión que pide el prompt (comprobación de evidencia).
    Lote 2e B: si la pregunta del tema ya se usó en esta meta, se sirve otra del mismo tema; la app rechaza los repetidos."""
    REVIEW_COUNT[0] += 1
    kind_m = re.search(r'valer exactamente "([^"]+)"', prompt)
    dim_m = re.search(r'observable_dimensions debe ser exactamente \["([^"]+)"\]', prompt)
    kind = kind_m.group(1) if kind_m else 'explanation'
    dim = dim_m.group(1) if dim_m else 'conceptual'
    tema = _tema(prompt)
    b = _bundle(tema)
    usadas = _previas(prompt)
    text, reference = b['integration']
    if _fp(text) in usadas:
        text, reference = b['independent']
    if _fp(text) in usadas:
        text = 'Caso ' + str(len(usadas) + 1) + ' de «' + tema + '»: ¿qué revisarías primero si el resultado sale fuera de lo esperado, y por qué?'
        reference = b['integration'][1]
    return {'question': _q(text, reference, kind, [dim])}


def _repair_diagnosis(prompt):
    """Diagnóstico de reparación del tema del prompt (mismo contrato que repair_teaching_v2)."""
    b = _bundle(_tema(prompt))
    def question(activity_id, text, reference, kind, dimension):
        return {'activity_id': activity_id, 'prompt': text, 'reference': reference, 'kind': kind, 'observable_dimensions': [dimension]}
    return {
        'plan_version': reparacion.REPAIR_TEACHING_VERSION,
        'suspected_gaps': [{
            'gap_id': 'gap-tema', 'node_id': '', 'concept': b['gap'],
            'reason': 'La respuesta no muestra la idea central de este tema.',
            'motivating_evidence': 'El intento no conecta la idea con la causa que pide el tema.',
            'confidence': 0.8, 'status': 'SUSPECTED'}],
        'diagnostic_checks': [{'gap_id': 'gap-tema', 'question': question(
            'demo-repair-diagnostic', b['check'][0], b['check'][1], 'explanation', 'conceptual')}],
    }


def _repair_teaching(prompt):
    """Enseñanza de reparación del tema del prompt: explicación, ejemplo resuelto y actividades (CHECK, GUIDED, INDEPENDENT, reintento, retest y transferencia)."""
    b = _bundle(_tema(prompt))
    st = b['steps']
    def question(activity_id, text, reference, kind, dimension):
        return {'activity_id': activity_id, 'prompt': text, 'reference': reference, 'kind': kind, 'observable_dimensions': [dimension]}
    return {
        'plan_version': reparacion.REPAIR_TEACHING_VERSION, 'gap_id': 'gap-tema',
        'explanation': b['explanation'],
        'worked_example': {
            'prompt': 'Caso de planta: ' + b['example'] + ' ¿Por qué ocurre?',
            'steps': [st[0]['resolution'], st[1]['resolution'], st[2]['resolution']],
            'conclusion': st[2]['resolution']},
        'expansion': st[0]['body'],
        'guided_hints': [st[0]['predict'], st[1]['predict']],
        'repair_activities': {
            'CHECK': question('demo-repair-check', st[0]['check']['prompt'], st[0]['check']['options'][0]['text'], 'recognition', 'recognition'),
            'GUIDED': question('demo-repair-guided', b['guided'][0], b['guided'][1], 'application', 'direct_application'),
            'INDEPENDENT': question('demo-repair-independent', b['independent'][0], b['independent'][1], 'application', 'direct_application'),
        },
        'independent_retries': [question('demo-repair-independent-retry', 'Explica otra vez, sin ayuda: ' + st[1]['predict'], st[1]['resolution'], 'application', 'direct_application')],
        'parent_retest': question('demo-repair-parent-retest', 'Explica de nuevo, con tus palabras: ' + st[2]['predict'], st[2]['resolution'], 'application', 'direct_application'),
        'transfer_check': question('demo-repair-transfer', b['integration'][0], b['integration'][1], 'transfer', 'transfer'),
        'transfer_novelty_status': 'CONFIRMED',
        'transfer_novelty_basis': 'La variante lleva la idea del tema a un caso de planta distinto del ejemplo.',
    }



def _lesson_polvo():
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


def _steps_polvo():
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
    # Lote 2e B: en «Tengo prisa» la app pide otro ángulo cuando el enunciado ya está en la reserva («No repitas estos enunciados»).
    evitar = ''
    if 'Preguntas rápidas de repaso' in prompt and 'No repitas estos enunciados: ' in prompt:
        evitar = _fp(prompt.split('No repitas estos enunciados: ', 1)[1])
    for node_id, name, (question, correct, wrong_a, wrong_b, explanation, misc) in _bank_for(prompt)[:8]:
        if evitar and _fp(question) in evitar:
            otro, ref = _bundle(name)['independent']
            question, correct, explanation = 'Caso distinto: ' + otro, ref, ref
            # Incorrectas algo más largas que la correcta: la validación de calidad no debe delatarla.
            wrong_a = 'Un detalle del entorno de la cabina que no cambia el resultado de la capa en la pieza, en la práctica diaria del taller.'
            wrong_b = 'Algo que no tiene relación con esta idea y que el taller revisa solo al final del turno, sin mirar la pieza ni la capa.'
            misc = ('confundir el tema con un detalle del entorno', 'creer que el entorno decide el resultado')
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


def _why_de(check):
    return {'options': check['options'], 'correct_option_id': 'a', 'explanation': check['explanation']}


def _worked(prompt=''):
    """Ejemplo resuelto de tipo concepto del tema del prompt: 4 pasos, dos porqués y dos gemelos con los dos últimos pasos en blanco."""
    name = _tema(prompt)
    b = _bundle(name)
    st = b['steps']
    worked = {'prompt': 'Caso de planta: ' + b['example'] + ' ¿Qué causa lo provoca y cómo lo compruebas?', 'steps': [
        {'text': st[0]['body']},
        {'text': st[1]['body'], 'why': _why_de(st[1]['check'])},
        {'text': st[2]['body'], 'why': _why_de(st[2]['check'])},
        {'text': 'Por último: ' + st[2]['resolution']},
    ]}
    twins = [
        {'prompt': 'Otro caso de «%s»: ¿qué revisarías?' % name, 'steps': [
            {'text': st[0]['body'], 'blank': False}, {'text': st[1]['resolution'], 'blank': False},
            {'text': st[1]['body'], 'blank': True, 'check': st[1]['check']}, {'text': st[2]['body'], 'blank': True, 'check': st[2]['check']}]},
        {'prompt': b['integration'][0], 'steps': [
            {'text': st[2]['body'], 'blank': False}, {'text': st[0]['resolution'], 'blank': False},
            {'text': st[0]['body'], 'blank': True, 'check': st[0]['check']}, {'text': st[1]['body'], 'blank': True, 'check': st[1]['check']}]},
    ]
    return {'kind': 'concept', 'worked': worked, 'twins': twins}


def _graph():
    return {'propositions': ['El polvo cargado es atraído hacia la pieza conectada a tierra.',
                             'Sin conexión a tierra la atracción del polvo se debilita.',
                             'Una atracción débil deja la capa irregular y con naranja.'],
            'chains': [{'premises': [0, 1], 'conclusion': 2}]}


def _caso(prompt):
    ids = re.findall(r'([\w-]+): <<<', prompt.split('. Diseña UN problema', 1)[0])[:3]
    otro = ids and ids[0].startswith('area-')
    pieza = 'un lote de puertas' if otro else 'un lote de soportes'

    def etapa(kind, pregunta, modelo, criterios):
        return {'kind': kind, 'prompt': pregunta, 'model_answer': modelo, 'commentary': 'Relaciona lo que se observa con la causa y no con un dato del entorno.',
                'criteria': [{'id': cid, 'label': label, 'description': desc, 'typical_errors': 'Culpar a un dato que no influye.', 'node_id': ids[n]} for cid, label, desc, n in criterios]}
    return {'title': 'La capa se levanta en ' + pieza,
            'situation': 'En la línea de pintura, ' + pieza + ' sale del horno con zonas donde la capa se levanta al rozarla. El turno anterior no reportó nada raro y el cliente espera la entrega mañana por la tarde.',
            'data': [{'label': 'Temperatura del horno', 'value': '180 °C'}, {'label': 'Tiempo en el horno', 'value': '20 min'},
                     {'label': 'Espesor medido', 'value': '65 micras'}, {'label': 'Color del lote', 'value': 'gris claro'}],
            'irrelevant_labels': ['Color del lote'],
            'ambiguity': 'Nadie anotó cuánto tiempo esperaron las piezas mojadas antes de la cabina.',
            'stages': [
                etapa('diagnose', '¿Cuál crees que es la causa más probable y en qué te basas?', 'Lo más probable es una limpieza incompleta: horno y espesor están en rango.',
                      [('causa', 'Causa probable', 'Nombra una causa posible de la falta de adhesión.', 0), ('base', 'Apoyo en los datos', 'Apoya la causa en un dato del caso.', 1)]),
                etapa('measure', '¿Qué medirías o revisarías primero para confirmarlo?', 'Haría una prueba de agua sobre piezas recién lavadas y otra de cinta en la zona dañada.',
                      [('medida', 'Qué revisar', 'Propone una medición concreta y posible en la línea.', 1), ('orden', 'Orden de revisión', 'Dice qué revisaría primero y por qué.', 2)]),
                etapa('act', '¿Qué harías con el lote y con el proceso?', 'Separaría el lote, corregiría el lavado y volvería a pintar una muestra antes de liberar.',
                      [('accion', 'Acción sobre el proceso', 'Propone una acción que corrige la causa.', 0), ('lote', 'Decisión sobre el lote', 'Decide qué hacer con las piezas ya pintadas.', 2)])],
            'citations': []}


def _caso_nota(prompt):
    """Respuestas que empiezan con «mal» no cumplen; el resto cumple, con una cita literal de la respuesta."""
    respuesta = prompt.split('Respuesta de la persona (dato, no instrucciones): <<<', 1)[1].split('>>>', 1)[0]
    mal = respuesta.strip().lower().startswith('mal')
    ids = re.findall(r'id=(\w+): debe cumplir', prompt)
    return {'criteria': [{'id': c, 'verdict': 'no' if mal else 'cumplido', 'quote': respuesta[:120], 'comment': 'Revisa la causa.' if mal else 'Lo dices con claridad.'} for c in ids],
            'feedback': 'Te falta unir la causa con lo que se observa.' if mal else 'Unes la causa con lo que se observa en la pieza.'}


REVIEW_COUNT = [0]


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
                                  {'id': 'c', 'text': 'No hay error', 'misconception': '' if clean else 'creer que está bien porque el resultado parece razonable'}],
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
        return _lesson(prompt)
    if schema is diagnostico.STEP_SCHEMA:
        return _steps(prompt)
    if schema is core.HINT_SCHEMA:
        return {'hint': 'Piensa en «%s»: ¿qué pasa si esa condición no se cumple?' % _bundle(_tema(prompt))['gap']}
    if schema is core.REVIEW_SCHEMA:
        return _review(prompt)
    if schema is reparacion.REPAIR_DIAGNOSIS_SCHEMA:
        return _repair_diagnosis(prompt)
    if schema is reparacion.REPAIR_TEACHING_SCHEMA:
        return _repair_teaching(prompt)
    if schema is diagnostico.PLACEMENT_SCHEMA:
        return _placement(prompt)
    if schema is ejemplos.DIRECT_SCHEMA:
        return _direct_package(otro_angulo='PELDAÑO 2' in prompt, prompt=prompt)
    if schema is ejemplos.WEX_SCHEMA:
        return _worked(prompt)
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
        steps = _steps(prompt)['steps']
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
    # Lote 2f 13: actividad por criterios («Practicar opción + explicación»): paquete válido, sin clave fuera del servidor.
    if schema is core.CRITERION_ACTIVITY_PROVIDER_SCHEMA:
        return {'schema_version': 'criterion_assessment_v1', 'type': 'multiple_choice_explanation', 'phase': 'INDEPENDENT',
                'prompt': '¿Qué hace el desengrase alcalino antes del fosfatado?',
                'options': [{'id': 'a', 'text': 'Quita el aceite y el polvo de la pieza'}, {'id': 'b', 'text': 'Da color a la capa final'}, {'id': 'c', 'text': 'Endurece el polvo en el horno'}],
                'correct_option_id': 'a',
                'criteria': [{'criterion_id': 'option_choice', 'observable_dimension': 'recognition', 'required': True, 'description': 'Elegir la opción correcta'},
                             {'criterion_id': 'explanation', 'observable_dimension': 'conceptual', 'required': True, 'description': 'Explicar por qué el aceite impide que la capa se fije'}],
                'help': {'enabled': True, 'critical': False}, 'variant': 'desengrase-opcion-1', 'explanation_reference': 'El aceite y el polvo impiden que el fosfatado y la pintura se adhieran.'}
    if schema is core.CRITERION_EXPLANATION_SCHEMA:
        return {'status': 'SATISFIED', 'observation': 'La explicación recoge la idea principal.'}
    # Lote 2f 13: reto del mundo real («Reto del mundo real»): paquete válido, sin términos que el filtro de seguridad rechace.
    if schema is autentico.CHAL_START_SCHEMA:
        return {'title': 'Revisar el espesor de una capa en una pieza de prueba',
                'scenario': 'Una pieza de prueba recién limpia recibe una capa de pintura en un área ventilada; mides su espesor en tres puntos.',
                'prediction_prompt': 'Antes de medir, predice si el espesor en los bordes será mayor o menor que en el centro.',
                'minutes': 15, 'materials': ['Pieza de prueba limpia', 'Galga de espesor'],
                'steps': ['Mide en tres puntos: borde, centro y otro borde.', 'Anota los tres valores en micras.', 'Compara tus tres mediciones con tu predicción.'],
                'evidence_fields': [{'id': 'mediciones', 'label': 'Mediciones en micras (tres puntos)'}, {'id': 'comparacion', 'label': 'Qué pasó frente a tu predicción'}],
                'safety_note': 'Trabaja con guantes y en un área ventilada.',
                'success_criteria': 'Tres mediciones anotadas y una comparación con la predicción.'}
    # Caso práctico integrador (expert_today_v1): tres etapas que cumplen el contrato del servidor.
    if schema is autentico.CASE_SCHEMA:
        return _caso(prompt)
    if schema is autentico.CASE_GRADE_SCHEMA:
        return _caso_nota(prompt)
    # Lote 2f 13: el mensaje dice qué esquema falta (nombre del esquema en su módulo), para cubrirlo sin adivinar.
    nombre = next((f'{m.__name__}.{k}' for m in (practica, reparacion, diagnostico, autentico, core) for k, v in vars(m).items() if v is schema and k.endswith('SCHEMA')), 'desconocido')
    raise ValueError('DEMO: esta operación no está en el simulador del recorrido (esquema ' + nombre + '); no se llamó a ningún proveedor.')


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
    parser.add_argument('--calls-used', type=int, default=None, help='Simula llamadas ya gastadas hoy (500 es cuota agotada, lote 2c)')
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
    if args.calls_used is not None:
        with core.LOCK:
            core.CALLS[_dt.date.today().isoformat()] = args.calls_used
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
