#!/usr/bin/env python3
"""artifact_v1: arma la carpeta que se publica como artifact de Claude a partir del mismo código del repositorio.

Uso: python tools/build_artifact.py SALIDA --engine CARPETA_PYODIDE
CARPETA_PYODIDE es la carpeta `package` del paquete npm `pyodide` de la versión que nombra artifact/bridge.js.
"""
import argparse
import base64
import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ROOT_MODULES = ('memory_store.py', 'hosting.py', 'backup.py', 'explore_expr.py')
# Textos de la app que hablan del servidor de la PC. Cada uno debe existir: si cambia en web/, la construcción avisa.
TEXTS = {
    'No es una cuenta ni un control de acceso.': 'Se guardan en tu cuenta de Claude.',
    'separados en este equipo': 'separados',
    'Perfiles locales': 'Perfiles',
    'No se pudo contactar al servidor local.': 'No se pudo completar la acción.',
    'La solicitud tardó demasiado; revisa el servidor antes de repetir.': 'La solicitud tardó demasiado; inténtalo otra vez.',
    'Se guarda en tu servidor.': 'Se guarda en tu cuenta de Claude.',
    'La práctica de código está apagada en este servidor.': 'La práctica de código no está disponible en esta versión.',
    'Ejecuta código en tu PC: actívalo solo si eres el único que usa este servidor. Para activarlo, el dueño del servidor define LEARNSCIENCE_CODE_RUN=1 al arrancarlo.': 'Para practicar código usa la app de tu PC.',
    'Hoy ya se usó el límite gratis de la IA; mañana se renueva.': 'Ya usaste tu tope de consultas de hoy; puedes subirlo en Más → Ajustes.',
    'Por hoy ya no hay llamadas; vuelve mañana.': 'Ya usaste tu tope de consultas de hoy; vuelve mañana o súbelo en Más → Ajustes.',
}


def server_sources():
    files = {p.name: p for p in [ROOT / n for n in ROOT_MODULES]}
    files.update({'learnscience/' + p.name: p for p in sorted((ROOT / 'learnscience').glob('*.py'))})
    files['bridge.py'] = ROOT / 'artifact' / 'bridge.py'
    out = {name: path.read_text('utf-8') for name, path in files.items()}
    out['app.js'] = ''  # servidor.py lo lee al importar; aquí la página ya lo carga aparte
    return out


def app_text():
    text = (ROOT / 'app.js').read_text('utf-8')
    for old, new in TEXTS.items():
        if old not in text:
            raise SystemExit('Texto no encontrado en app.js: ' + old)
        text = text.replace(old, new)
    return text


def shell():
    source = (ROOT / 'learnscience' / 'servidor.py').read_text('utf-8')
    literal = re.search(r"^HTML_TEMPLATE = (.+)$", source, re.M).group(1)
    import ast
    template = ast.literal_eval(literal)
    css = re.search(r'<style>(.*?)</style>', template, re.S).group(1)
    body = re.search(r'<body>(.*?)<script>', template, re.S).group(1)
    body = body.replace('<main>', '<main><div id="nube" role="alert" hidden></div>', 1)
    page = (ROOT / 'artifact' / 'shell.html').read_text('utf-8')
    return page.replace('@@APP_CSS@@', css).replace('@@APP_BODY@@', body)


def build(out, engine):
    out = Path(out)
    (out / 'engine').mkdir(parents=True, exist_ok=True)
    (out / 'index.html').write_text(shell(), 'utf-8')
    (out / 'app.js').write_text(app_text(), 'utf-8')
    for name in ('bridge.js', 'overrides.js'):
        shutil.copyfile(ROOT / 'artifact' / name, out / name)
    (out / 'engine' / 'server.json').write_text(json.dumps(server_sources(), ensure_ascii=False, indent=0), 'utf-8')
    if engine:
        for name in ('pyodide.asm.wasm', 'pyodide-lock.json'):
            shutil.copyfile(Path(engine) / name, out / 'engine' / name)
        # Los .zip no se sirven dentro de un artifact: la biblioteca viaja como texto.
        (out / 'engine' / 'python_stdlib.json').write_text(json.dumps({'b64': base64.b64encode((Path(engine) / 'python_stdlib.zip').read_bytes()).decode()}), 'utf-8')
        # Los dos programas del motor, con extensión .js para que se sirvan como script desde el propio artifact.
        loader = (Path(engine) / 'pyodide.mjs').read_text('utf-8')
        if 'pyodide.asm.mjs' not in loader:
            raise SystemExit('pyodide.mjs no carga pyodide.asm.mjs: revisa la versión del motor.')
        loader = re.sub(r'\n//# sourceMappingURL=.*', '', loader.replace('pyodide.asm.mjs', 'pyodide.asm.js'))
        (out / 'engine' / 'pyodide.js').write_text(loader, 'utf-8')
        shutil.copyfile(Path(engine) / 'pyodide.asm.mjs', out / 'engine' / 'pyodide.asm.js')
    return sorted(str(p.relative_to(out)) + ' ' + str(p.stat().st_size) for p in out.rglob('*') if p.is_file())


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('out')
    parser.add_argument('--engine')
    args = parser.parse_args()
    print('\n'.join(build(args.out, args.engine)))
    sys.exit(0)
