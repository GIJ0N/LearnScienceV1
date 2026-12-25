"""Tutor adaptativo v4. Python 3, sin dependencias externas.

Fachada: el código vive en el paquete learnscience/ (ver AGENTS.md).
Este módulo conserva el nombre app_legacy para el servidor, los tests y las herramientas.
"""
import sys
import types
from pathlib import Path
if str(Path(__file__).resolve().parent) not in sys.path:sys.path.insert(0,str(Path(__file__).resolve().parent))
from learnscience import autentico, bitacora, casos, codigo, comun, core, criterio, diagnostico, ejemplos, fuentes, idiomas, lecciones, mapa, misiones, modelo_sistema, motor, perfiles, practica, proveedor, reparacion, retos, servidor
from http.server import ThreadingHTTPServer
from memory_store import LocalDatabaseServerLock
from memory_store import database_path
import backup
import getpass
import hosting
import json
import os
import urllib.error
import urllib.request
_FX_MODS = (autentico, bitacora, casos, codigo, comun, core, criterio, diagnostico, ejemplos, fuentes, idiomas, lecciones, mapa, misiones, modelo_sistema, motor, perfiles, practica, proveedor, reparacion, retos, servidor,)
_FX_OWN = {}


def _fx_owner(name):
    if not _FX_OWN:
        for mod in _FX_MODS:
            for key, val in vars(mod).items():
                if key.startswith('__'):
                    continue
                prev = _FX_OWN.get(key)
                if prev is None or (getattr(val, '__module__', None) == mod.__name__ and getattr(vars(prev)[key], '__module__', None) != prev.__name__):
                    _FX_OWN[key] = mod
    return _FX_OWN.get(name)


def _fx_get(name):
    mod = _fx_owner(name)
    if mod is None:
        raise AttributeError("module 'app_legacy' has no attribute '%s'" % name)
    return getattr(mod, name)


def __getattr__(name):
    # PEP 562: lecturas cuando el módulo no está registrado en sys.modules (carga con spec_from_file_location).
    return _fx_get(name)


class _Facade(types.ModuleType):
    def __getattr__(self, name):
        return _fx_get(name)

    def __setattr__(self, name, value):
        mod = _fx_owner(name)
        if mod is None:
            types.ModuleType.__setattr__(self, name, value)
        else:
            setattr(mod, name, value)

    def __delattr__(self, name):
        mod = _fx_owner(name)
        if mod is None:
            types.ModuleType.__delattr__(self, name)
        else:
            delattr(mod, name)

    def __dir__(self):
        _fx_owner('')
        return sorted(set(vars(self)) | set(_FX_OWN))


_fx_self = sys.modules.get(__name__)
if _fx_self is not None:
    _fx_self.__class__ = _Facade
core.register_facade(globals())

def self_test():
    from unittest.mock import patch
    import io
    sample=[{'id':f'n{i+1}','name':f'Paso {i+1}','outcome':'Resolver caso','kind':'concept','level':i,'prerequisites':[f'n{i}'] if i else [],'probe':{'prompt':'Explica el concepto','reference':'Razonamiento','kind':'explanation'}} for i in range(6)]
    assert len(mapa.validated_map({'nodes':sample}))==6
    try:
        mapa.validated_map({'nodes':[dict(x,prerequisites=['n6'] if x['id']=='n1' else x['prerequisites']) for x in sample]})
        raise AssertionError('No detectó ciclo')
    except ValueError as exc:
        assert 'ciclo' in str(exc)
    assert lecciones.evaluate({'question':{'prompt':'¿Qué es un ion?'},'answer':'No sé'})['status']=='UNKNOWN'
    class FakeResponse:
        def __enter__(self):return io.BytesIO(json.dumps({'candidates':[{'content':{'parts':[{'text':json.dumps({'nodes':sample})}]}}]}).encode())
        def __exit__(self,*args):pass
    with patch.dict(os.environ,{'GEMINI_API_KEY':'FALSA_PARA_TEST'}),patch.object(urllib.request,'urlopen',return_value=FakeResponse()):
        assert len(mapa.make_map({'goal':'Aprender un proceso'})['nodes'])==6
    print('OK: mapa, prerrequisitos, nivel cero y respuesta simulada.')

def set_password_command(read=getpass.getpass,mem=None,out=print):
    """--set-password: pide la contraseña por getpass (nunca por argumento ni variable), guarda solo el hash y cierra todas las sesiones."""
    try:
        first=read('Nueva contraseña del dueño (mínimo %d caracteres): '%hosting.PASSWORD_MIN_LENGTH)
        hosting.validate_new_password(first)
        if read('Repite la contraseña: ')!=first:raise ValueError('Las contraseñas no coinciden.')
        encoded=hosting.hash_password(first)
    except ValueError as exc:
        print(str(exc),file=sys.stderr,flush=True)
        raise SystemExit(2)
    (mem or core.memory()).set_password_hash(encoded)
    out('Contraseña guardada. Se cerraron todas las sesiones abiertas.')

if __name__=='__main__':
    import sys
    if '--self-test' in sys.argv:self_test()
    elif '--set-password' in sys.argv:set_password_command()
    else:
        if core.NETWORK_ERROR or core.AUTH_ERROR or core.PROXY_ERROR:
            print(core.NETWORK_ERROR or core.AUTH_ERROR or core.PROXY_ERROR,file=sys.stderr,flush=True)
            raise SystemExit(2)
        problem=hosting.startup_problem(core.HOST,core.AUTH_MODE,True,core.ALLOW_LAN_WITHOUT_AUTH)
        if problem:
            print(problem,file=sys.stderr,flush=True)
            raise SystemExit(2)
        try:
            core.validate_role_env()
        except ValueError as exc:
            print(str(exc),file=sys.stderr,flush=True)
            raise SystemExit(2)
        try:
            core._SERVER_DB_LOCK=LocalDatabaseServerLock(database_path()).acquire()
        except RuntimeError as exc:
            print(str(exc),file=sys.stderr,flush=True)
            raise SystemExit(2)
        try:
            problem=hosting.startup_problem(core.HOST,core.AUTH_MODE,bool(perfiles.auth_password_hash()),core.ALLOW_LAN_WITHOUT_AUTH)
            if problem:
                print(problem,file=sys.stderr,flush=True)
                raise SystemExit(2)
            perfiles._seed_calls_from_memory()
            print(f'Tutor en http://{core.HOST}:{core.PORT}; proveedor {core.PROVIDER}; modelo {core.active_model()}')
            warning=hosting.cleartext_warning(core.HOST,core.AUTH_MODE,core.cookie_secure_configured(),core.TRUST_PROXY)
            if warning:print(warning,file=sys.stderr,flush=True)
            if core.AUTH_MODE=='required':print('Inicio de sesión activado: una sola contraseña de dueño (python app_legacy.py --set-password para cambiarla).',flush=True)
            elif core.HOST!='127.0.0.1':print('Aviso: el tutor acepta conexiones de otros dispositivos de esa red y no tiene inicio de sesión. Úsalo solo en una red privada (por ejemplo Tailscale).',flush=True)
            backup.start_in_background(database_path())   # hilo daemon; un fallo solo se registra y nunca impide servir
            ThreadingHTTPServer((core.HOST,core.PORT),servidor.Handler).serve_forever()
        finally:
            core._SERVER_DB_LOCK.release()
