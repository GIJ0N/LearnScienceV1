"""Lote 5b, punto 2: el memory_store nuevo acepta los estados que guardó origin/main (b587264) y no cambia lo que
cuenta para el aprendiz: evidencia, repasos, cobertura, exposiciones, meta diaria y racha.

Los fixtures los genera tools/gen_main_fixtures.js con las funciones de main. Cada uno guarda el store crudo
(tal como main lo tiene) y la salida de validate_store de main (validated_by_main). La comparación es campo a campo
entre esa salida y la del validate_store de este worktree. No hay diferencias permitidas: si aparece una, hay que
explicarla en docs/validation.md y añadirla aquí con su motivo, nunca callarla.
Sin Gemini; el validador no toca disco salvo lo que pide. Ejecutar: python3 tests/actualizar_backend.test.py
"""
import copy
import datetime
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import memory_store  # noqa: E402

FIXTURES = sorted((ROOT / 'tests' / 'fixtures').glob('main_b587264_*.json'))
# Diferencias permitidas entre el validador de main y el de este worktree: ninguna en los cuatro estados.
EXPLICADAS = set()
MX = datetime.timezone(datetime.timedelta(hours=-6))  # America/Mexico_City desde 2022: UTC-6 fijo


def paths(a, b, base=''):
    """Rutas en las que dos valores JSON difieren; índices de lista reducidos a []."""
    if type(a) is not type(b):
        return [base or '.']
    if isinstance(a, dict):
        out = []
        for key in sorted(set(a) | set(b)):
            sub = (base + '.' + key) if base else key
            if key not in a or key not in b:
                out.append(sub)
            else:
                out.extend(paths(a[key], b[key], sub))
        return out
    if isinstance(a, list):
        if len(a) != len(b):
            return [base + '#len']
        out = []
        for x, y in zip(a, b):
            out.extend(paths(x, y, base + '[]'))
        return out
    return [] if a == b else [base or '.']


def normalizado(store):
    return json.loads(json.dumps(store, sort_keys=True, default=str))


def evidencia(store):
    out = []
    for goal in store.get('goals', []):
        for e in goal.get('events', []):
            if isinstance(e, dict) and e.get('type') == 'EVIDENCE':
                out.append((goal['id'], e.get('evidence_id'), e.get('result'), e.get('is_independent'), e.get('timestamp')))
    return out


def cobertura(store):
    return [(g['id'], c.get('id'), [(d.get('id'), len(d.get('evidence') or [])) for d in c.get('dimensions', [])])
            for g in store.get('goals', []) for c in g.get('coverage', [])]


def repasos(store):
    return [(g['id'], r.get('id'), r.get('due'), r.get('step'), len(r.get('history') or []))
            for g in store.get('goals', []) for r in g.get('reviews', [])]


def exposiciones(store):
    return [(g['id'], e.get('node_id'), e.get('at')) for g in store.get('goals', []) for e in g.get('events', [])
            if isinstance(e, dict) and e.get('type') == 'TEACHING_EXPOSURE']


def dias_de_estudio(store, minimo=3):
    """Racha de estudio, como la cuenta main: días locales con al menos `minimo` respuestas de aprendizaje
    acertadas (EVIDENCE de aprendizaje, CORRECT, no de auditoría). Sirve para comparar antes y después."""
    cuenta = {}
    for goal in store.get('goals', []):
        for e in goal.get('events', []):
            if isinstance(e, dict) and e.get('type') == 'EVIDENCE' and e.get('evidence_role') == 'learning' \
                    and e.get('result') == 'CORRECT' and e.get('audit_only') is not True and isinstance(e.get('timestamp'), (int, float)):
                dia = datetime.datetime.fromtimestamp(e['timestamp'] / 1000, MX).date().isoformat()
                cuenta[dia] = cuenta.get(dia, 0) + 1
    return sorted(d for d, n in cuenta.items() if n >= minimo)


class ActualizarBackend(unittest.TestCase):
    def test_hay_cuatro_estados_de_main(self):
        self.assertEqual([p.name for p in FIXTURES], [
            'main_b587264_a_reparacion.json', 'main_b587264_b_confirmacion.json',
            'main_b587264_c_ensenanza.json', 'main_b587264_d_sesion.json'])

    def test_validador_nuevo_igual_al_de_main_campo_a_campo(self):
        for path in FIXTURES:
            with self.subTest(fixture=path.name):
                raw = json.loads(path.read_text(encoding='utf-8'))
                store, _ = memory_store.validate_store(copy.deepcopy(raw['store']), raw['profile_id'])
                ref, now = raw['validated_by_main'], normalizado(store)
                diff = sorted(set(paths(normalizado(ref), now)))
                self.assertEqual([d for d in diff if d not in EXPLICADAS], [], 'diferencias sin explicar')
                self.assertEqual(evidencia(now), evidencia(ref), 'evidencia distinta')
                self.assertEqual(repasos(now), repasos(ref), 'repasos distintos')
                self.assertEqual(cobertura(now), cobertura(ref), 'cobertura distinta')
                self.assertEqual(exposiciones(now), exposiciones(ref), 'exposiciones de enseñanza distintas')
                self.assertEqual((now.get('motivation') or {}).get('target'), (ref.get('motivation') or {}).get('target'), 'meta diaria distinta')
                self.assertEqual(dias_de_estudio(now), dias_de_estudio(ref), 'racha distinta')

    def test_sesion_de_main_conserva_racha_meta_y_borrador(self):
        raw = json.loads((ROOT / 'tests' / 'fixtures' / 'main_b587264_d_sesion.json').read_text(encoding='utf-8'))
        store, _ = memory_store.validate_store(copy.deepcopy(raw['store']), raw['profile_id'])
        self.assertEqual(len(dias_de_estudio(normalizado(store))), 4, 'cuatro días de estudio cerrados: la racha es de 4')
        self.assertEqual(store['motivation']['target'], 10)
        self.assertEqual(store['goals'][0]['daily']['date'], '2026-12-25')
        self.assertTrue(any(k.startswith('ls-draft:') for k in raw['local_storage']), 'el borrador en texto plano va en el estado sembrado')


if __name__ == '__main__':
    unittest.main()
