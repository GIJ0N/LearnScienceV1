"""domain_profiles_v1: perfil de dominio por meta (tipo de tema).

Solo añade pautas de prompt. Nunca cambia evidencia, cobertura, placementStatuses, teachingSupport, calendario
ni los esquemas de salida. Este módulo no importa otros módulos de learnscience/ (evita ciclos).
"""

DOMAIN_VERSION = 'domain_profiles_v1'
DOMAIN_PROFILES = ('math', 'science', 'engineering', 'code', 'language', 'motor', 'conceptual', 'general')

DOMAIN_LABELS = {
    'math': 'Matemáticas e ideas abstractas',
    'science': 'Física y ciencias',
    'engineering': 'Ingeniería y procesos',
    'code': 'Programación',
    'language': 'Idiomas',
    'motor': 'Instrumentos, oficios y habilidades manuales',
    'conceptual': 'Humanidades, negocios y habilidades blandas',
    'general': 'General',
}

# Pautas del servidor (no del aprendiz). General no tiene pauta: comportamiento actual.
DOMAIN_TEACHING = {
    'math': ('Intercala tipos de problema distintos en vez de bloques del mismo tipo. Compara dos métodos, uno familiar, '
             'antes de elegir. Pide el principio antes del cálculo. Usa ejemplos y contraejemplos. Pide encontrar el hueco en un argumento incompleto.'),
    'science': ('Pide predecir antes de explicar, con opciones que sean concepciones erróneas conocidas. Clasifica los problemas por principio '
                'y no por su apariencia. Trabaja unidades y orden de magnitud.'),
    'engineering': ('Parte de un caso o síntoma real. Construye un modelo causal: qué causa qué y qué cambia si X cambia. '
                    'Sigue hipótesis, prueba y diagnóstico. Señala el costo y el riesgo de cada prueba.'),
    'code': ('Trazar antes de escribir: pide predecir la salida y llevar una tabla de variables. Usa ejemplos con subobjetivos con nombre. '
             'Completa o reordena antes de escribir desde cero. Nunca des la solución completa por defecto.'),
    'language': ('Usa vocabulario por frecuencia y frases cortas en contexto. Pide autocorrección antes de dar la forma correcta. '
                 'Ajusta al nivel MCER del aprendiz. Avisa que la escucha y el habla no se verifican sin audio.'),
    'motor': ('Separa el componente conceptual (qué, por qué, señales de error, seguridad) de la ejecución. Propone rutinas de práctica '
              'por bloques con metas medibles. Ofrece autoevaluación con lista de verificación. Nunca afirmes que la app verificó la ejecución física.'),
    'conceptual': ('Compara 2 o 3 casos antes de nombrar el principio. Escribe relaciones explícitas «A → relación → B». '
                   'Pide aplicar a un caso nuevo. Usa una rúbrica con anclas observables.'),
}

# Lo que la app no puede comprobar por texto (solo etiqueta; no cambia cobertura ni evidencia).
DOMAIN_VERIFY = {
    'motor': 'la ejecución física',
    'language': 'la escucha, el habla y la pronunciación',
    'conceptual': 'la conducta en situaciones reales',
}


def perfil(value):
    """Perfil válido de la lista cerrada; cualquier otro valor (ausente, mal escrito, con texto extra) es general."""
    return value if isinstance(value, str) and value in DOMAIN_PROFILES else 'general'


def secundario(value, principal):
    """Perfil secundario opcional: uno de la lista, distinto del principal y de general; si no, None."""
    if not isinstance(value, str) or value in ('', 'general', principal) or value not in DOMAIN_PROFILES:
        return None
    return value


def linea_de(profile):
    """Pauta para un perfil ya validado. Vacía para general o perfiles sin pauta."""
    if profile not in DOMAIN_TEACHING:
        return ''
    return f'Pauta por tipo de tema ({DOMAIN_LABELS[profile]}): {DOMAIN_TEACHING[profile]} '


def linea(data):
    """Pauta para una petición: el perfil se toma del campo domain_profile y se valida aquí."""
    return linea_de(perfil(data.get('domain_profile') if isinstance(data, dict) else None))
