"""Tutor adaptativo v4. Python 3, sin dependencias externas.

Fachada: el código vive en el paquete learnscience/ (ver AGENTS.md).
Este módulo conserva el nombre app_legacy para el servidor, los tests y las herramientas.
"""
import sys
import types
from pathlib import Path
if str(Path(__file__).resolve().parent) not in sys.path:sys.path.insert(0,str(Path(__file__).resolve().parent))
from learnscience import autentico, casos, comun, core, criterio, diagnostico, ejemplos, fuentes, lecciones, mapa, perfiles, practica, proveedor, reparacion, retos
from datetime import date
from http.server import BaseHTTPRequestHandler
from http.server import ThreadingHTTPServer
from memory_store import LocalDatabaseServerLock
from memory_store import STORE_CONFLICT_PREFIX
from memory_store import database_path
import backup
import getpass
import hosting
import json
import os
import re
import time
import urllib.error
import urllib.request
_FX_MODS = (autentico, casos, comun, core, criterio, diagnostico, ejemplos, fuentes, lecciones, mapa, perfiles, practica, proveedor, reparacion, retos,)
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

# Rutas accesibles sin sesión cuando LEARNSCIENCE_AUTH=required. Todo lo demás (cada ruta de ROUTES, /api/models, exportaciones, .ics por sesión) la exige.
PUBLIC_GET=('/','/api/health','/api/auth/status','/manifest.webmanifest','/icon.svg','/icon-192.png','/icon-512.png','/apple-touch-icon.png')
PUBLIC_POST=('/api/login','/api/logout')

ROUTES={'/api/case':casos.make_case,'/api/case/state':autentico.case_state,'/api/case/stage':casos.grade_case_stage,'/api/case/model':autentico.case_model,'/api/case/abandon':autentico.case_abandon,'/api/mentor/package':autentico.mentor_package,'/api/mentor/register':autentico.mentor_register,'/api/explore':ejemplos.make_explore,'/api/teach/direct':ejemplos.make_direct_teaching,'/api/teach/direct/answer':ejemplos.answer_direct_item,'/api/map':mapa.make_area_map,'/api/sources/add':fuentes.add_source,'/api/sources/list':fuentes.list_sources,'/api/sources/delete':fuentes.delete_source,'/api/goal/expert-profile':casos.make_expert_profile,'/api/lesson/faded':ejemplos.make_faded_example,'/api/lesson/faded/answer':ejemplos.answer_faded_item,'/api/lesson/worked':ejemplos.make_worked_set,'/api/lesson/worked/open':ejemplos.open_worked_blank_set,'/api/lesson/worked/answer':ejemplos.answer_worked_item,'/api/lesson/worked/why':ejemplos.answer_worked_why,'/api/lesson/worked/why/open':ejemplos.answer_worked_why_open,'/api/practice/produce':practica.make_production_item,'/api/practice/produce/answer':practica.answer_production_item,'/api/practice/transfer':practica.make_transfer_probe,'/api/usage/summary':perfiles.usage_summary,'/api/models':core.models_info,'/api/map/expand':mapa.expand_map,'/api/lesson':lecciones.make_lesson,'/api/confirmation':lecciones.evidence_confirmation,
        '/api/evaluate':lecciones.evaluate,'/api/review':reparacion.review_question,'/api/micro/start':reparacion.micro_start,'/api/micro/repair':reparacion.micro_repair,'/api/context/create':reparacion.make_micro_context,'/api/context/step':reparacion.micro_step,'/api/context/zoom':reparacion.micro_zoom,'/api/context/status':perfiles.context_status,'/api/map/update':perfiles.map_update,
        '/api/criteria/activity':criterio.make_criterion_activity,'/api/placement/items':diagnostico.make_placement_items,'/api/practice/discriminate':practica.make_discrimination_items,'/api/challenge/start':retos.challenge_start,'/api/challenge/commit':autentico.challenge_commit,'/api/challenge/report':retos.challenge_report,'/api/practice/error':practica.make_error_hunt_items,'/api/practice/error/answer':practica.answer_error_hunt_item,'/api/practice/error/fix':practica.grade_error_fix,'/api/beto/start':reparacion.beto_start,'/api/beto/turn':reparacion.beto_turn,'/api/practice/discriminate/answer':practica.answer_discrimination_item,'/api/practice/confirm':practica.make_confirmation_item,'/api/practice/confirm/answer':practica.answer_confirmation_item,'/api/graph/extract':casos.extract_graph,'/api/graph/get':autentico.get_graph,'/api/practice/compose':casos.make_composition_items,'/api/practice/compose/answer':autentico.answer_composition_item,'/api/lesson/steps':lecciones.make_lesson_steps,'/api/hint':lecciones.make_hint,'/api/content/report':lecciones.report_content,'/api/lesson/step/answer':diagnostico.answer_step_item,'/api/lesson/step/repair':reparacion.make_step_repair,'/api/placement/answer':diagnostico.answer_placement_item,'/api/placement/production/items':diagnostico.make_placement_production_items,'/api/placement/production/answer':diagnostico.answer_placement_production,'/api/criteria/evaluate':criterio.evaluate_criterion_activity,
        '/api/profiles/list':perfiles.profiles_list,'/api/profile/create':perfiles.profile_create,'/api/profile/delete':perfiles.profile_delete,'/api/profile/load':perfiles.profile_load,'/api/profile/save':perfiles.profile_save,'/api/profile/preferences':perfiles.profile_preferences,'/api/profile/history':perfiles.profile_history,'/api/profile/import':perfiles.profile_import,'/api/profile/export':perfiles.profile_export,'/api/profile/restore':perfiles.profile_restore,'/api/logout/all':perfiles.logout_all,'/api/reminders/get':perfiles.reminders_get,'/api/reminders/save':perfiles.reminders_save,'/api/reminders/regenerate':perfiles.reminders_regenerate,'/api/reminders/disable':perfiles.reminders_disable}

class Handler(BaseHTTPRequestHandler):
    def respond(self,status,content,mime='application/json; charset=utf-8',headers=()):
        raw=content if isinstance(content,bytes) else content.encode() if isinstance(content,str) else json.dumps(content,ensure_ascii=False).encode()
        self.send_response(status);self.send_header('Content-Type',mime)
        self.send_header('Content-Length',str(len(raw)));self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Content-Security-Policy',"default-src 'self' 'unsafe-inline';connect-src 'self';base-uri 'none';frame-ancestors 'none'")
        self.send_header('X-Frame-Options','DENY')
        for name,value in headers:self.send_header(name,value)
        self.end_headers();self.wfile.write(raw)
    def log_message(self,format,*args):
        # El token del calendario viaja en la ruta: es una credencial, no se escribe en la terminal.
        super().log_message(format,*[re.sub(r'/calendar/[^\s"?]+','/calendar/<oculto>.ics',a) if isinstance(a,str) else a for a in args])
    def _proxy_trusted(self):
        """Solo se creen las cabeceras X-Forwarded-* si LEARNSCIENCE_TRUST_PROXY=1 Y quien se conectó es un proxy de confianza."""
        return core.TRUST_PROXY and hosting.ip_in_nets(self.client_address[0],core.TRUSTED_PROXY_NETS)
    def _https(self):
        return self._proxy_trusted() and self.headers.get('X-Forwarded-Proto','').split(',')[-1].strip().lower()=='https'
    def _client_ip(self):
        if self._proxy_trusted():return hosting.forwarded_client_ip(self.client_address[0],self.headers.get('X-Forwarded-For',''),core.TRUSTED_PROXY_NETS)
        return self.client_address[0]
    def _secure_cookie(self):
        return core.cookie_secure_configured() or self._https()
    def _cookie_name(self):
        return hosting.session_cookie_name(core.cookie_secure_configured())
    def _host_ok(self):
        """Defensa contra DNS rebinding: el nombre de la cabecera Host debe ser el enlazado, loopback/localhost o uno de los orígenes declarados (el puerto no se mira)."""
        headers=getattr(self,'headers',None)
        host=headers.get('Host') if headers is not None else None
        if host is None:return True
        if hosting.hostname_of(host) in core.allowed_hostnames():return True
        self.respond(403,{'error':'Host no autorizado.'});return False
    def _note_proxy(self):
        if core.AUTH_MODE=='off' and not core._PROXY_WARNED[0] and getattr(self,'headers',None) is not None and self.headers.get('X-Forwarded-For'):
            core._PROXY_WARNED[0]=True
            print('Aviso: llegó una petición con X-Forwarded-For: hay un proxy delante y el inicio de sesión está desactivado (LEARNSCIENCE_AUTH=off). Cualquiera que alcance el proxy puede usar la app. Activa LEARNSCIENCE_AUTH=required.',file=sys.stderr,flush=True)
    def _device_id(self):
        value=hosting.cookie_value(self.headers.get('Cookie'),hosting.DEVICE_COOKIE)
        return hosting.parse_device_cookie(core.memory().device_secret(),value) if value else None
    def _authed(self):
        return core.AUTH_MODE=='off' or perfiles.request_session_ok(self.headers,self._cookie_name())
    def _login_required(self):
        self.respond(401,{'error':'Inicia sesión para continuar.','login_required':True})
    def _calendar(self,token):
        # Primero el token: uno válido se sirve SIEMPRE. Solo los fallos cuentan, por IP; no hay bloqueo global.
        found=core.memory().reminder_by_token(hosting.token_hash(token))
        if not found:
            ok,wait=core._ICS_LIMITER.begin(self._client_ip())
            if not ok:self.respond(429,{'error':'Demasiados intentos.'},headers=(('Retry-After',str(wait)),));return
            self.respond(404,{'error':'No existe esta ruta.'});return
        profile_id,settings=found
        self.respond(200,hosting.build_calendar(profile_id,core.memory().load(profile_id)['store'],settings),'text/calendar; charset=utf-8',(('Content-Disposition','inline; filename="ruta.ics"'),))
    def do_GET(self):
        if not self._host_ok():return
        self._note_proxy()
        path=self.path
        token=hosting.calendar_token_from_path(path)
        if token:self._calendar(token);return
        if core.AUTH_MODE!='off' and path not in PUBLIC_GET and not self._authed():self._login_required();return
        if path=='/':
            if core.AUTH_MODE!='off' and not self._authed():self.respond(200,hosting.LOGIN_HTML,'text/html; charset=utf-8')
            else:self.respond(200,HTML.replace('</title>','</title>'+hosting.HEAD_EXTRA,1),'text/html; charset=utf-8')
        elif path=='/api/health':
            if core.AUTH_MODE!='off' and not self._authed():self.respond(200,{'ok':True});return
            self.respond(200,{'ok':True,'configured':bool(os.getenv('ANTHROPIC_API_KEY' if core.PROVIDER=='anthropic' else 'GEMINI_API_KEY')),'provider':core.PROVIDER,'model':core.active_model(),'daily_limit':core.LIMIT,'calls_today':core.CALLS[date.today().isoformat()],'tokens_today':perfiles._tokens_today()})
        elif path=='/api/auth/status':self.respond(200,{'auth':core.AUTH_MODE,'logged_in':self._authed()})
        elif path=='/manifest.webmanifest':self.respond(200,hosting.MANIFEST_JSON,'application/manifest+json; charset=utf-8')
        elif path=='/icon.svg':self.respond(200,hosting.ICON_SVG,'image/svg+xml')
        elif path in ('/icon-192.png','/icon-512.png','/apple-touch-icon.png'):
            self.respond(200,hosting.icon_png({'/icon-192.png':192,'/icon-512.png':512}.get(path,180)),'image/png')
        elif path=='/api/models':self.respond(200,core.models_info())
        elif path=='/api/backup/status':self.respond(200,backup.status(getattr(core.memory(),'path',None) or database_path()))
        else:self.respond(404,{'error':'No existe esta ruta.'})
    def _login(self,payload):
        if core.AUTH_MODE=='off':raise ValueError('El inicio de sesión no está activado.')
        ip=self._client_ip();device=self._device_id()
        ok,wait=core._LOGIN_LIMITER.begin(ip,device)       # reserva el intento ANTES de verificar (sin carrera)
        if not ok:self.respond(429,{'error':'Demasiados intentos; espera un momento.'},headers=(('Retry-After',str(wait)),));return
        if not device:
            delay=core._LOGIN_LIMITER.global_delay()      # muchos fallos ajenos solo ralentizan; nunca bloquean la contraseña correcta
            if delay:time.sleep(delay)
        if not core._VERIFY_SLOTS.acquire(timeout=3):
            core._LOGIN_LIMITER.release(ip,device);self.respond(429,{'error':'El servidor está ocupado; inténtalo de nuevo.'},headers=(('Retry-After','3'),));return
        try:
            stored=perfiles.auth_password_hash();password=payload.get('password')
            verified=bool(stored and isinstance(password,str) and hosting.verify_password(password,stored))
        finally:core._VERIFY_SLOTS.release()
        if not verified:
            core._LOGIN_LIMITER.fail(device);self.respond(401,{'error':'No se pudo iniciar sesión.'});return
        core._LOGIN_LIMITER.success(ip,device)
        token=hosting.new_token(32);core.memory().create_session(hosting.token_hash(token),hosting.SESSION_TTL_SECONDS)
        secure=self._secure_cookie()
        cookies=[('Set-Cookie',hosting.session_cookie(token,secure,name=self._cookie_name())),
                 ('Set-Cookie',hosting.make_cookie(hosting.DEVICE_COOKIE,hosting.device_cookie_value(core.memory().device_secret(),device or hosting.new_device_id()),secure,hosting.DEVICE_TTL_SECONDS))]
        self.respond(200,{'ok':True},headers=tuple(cookies))
    def _logout(self,everywhere=False):
        token=hosting.cookie_value(self.headers.get('Cookie'),self._cookie_name())
        if everywhere:core.memory().delete_all_sessions()
        elif token:core.memory().delete_session(hosting.token_hash(token))
        self.respond(200,{'ok':True},headers=(('Set-Cookie',hosting.clear_cookie(self._secure_cookie(),self._cookie_name())),))
    def do_POST(self):
        if not self._host_ok():return
        self._note_proxy()
        if self.path not in ROUTES and self.path not in PUBLIC_POST:self.respond(404,{'error':'No existe esta ruta.'});return
        if not core._TEST_MEMORY and not (core._SERVER_DB_LOCK and core._SERVER_DB_LOCK.acquired):
            self.respond(503,{'error':'La SQLite local no tiene un bloqueo exclusivo de servidor.'});return
        origin=self.headers.get('Origin')
        if core.AUTH_MODE=='off':
            if origin not in (None,*core.allowed_origins()):self.respond(403,{'error':'Origen no autorizado.'});return
        else:
            # Con sesión por cookie el origen es obligatorio (CSRF): un POST sin Origin o de otro sitio se rechaza.
            if origin is None or origin not in core.allowed_origins():self.respond(403,{'error':'Origen no autorizado.'});return
            if self.path not in PUBLIC_POST and not self._authed():self._login_required();return
        try:
            if self.path=='/api/logout':self._logout();return
            if self.path=='/api/logout/all':self._logout(True);return
            size=int(self.headers.get('Content-Length','0'))
            if not 0<size<=5*1024*1024:raise ValueError('Solicitud vacía o demasiado grande.')
            payload=json.loads(self.rfile.read(size))
            core._CALL_CONTEXT.route=self.path
            if not isinstance(payload,dict):raise ValueError('Se esperaba un objeto JSON.')
            if self.path=='/api/login':self._login(payload);return
            self.respond(200,ROUTES[self.path](payload))
        except (ValueError,TypeError) as exc:
            message=str(exc)
            if message.startswith(STORE_CONFLICT_PREFIX):self.respond(400,{'error':message[len(STORE_CONFLICT_PREFIX):],'code':'STORE_CONFLICT'});return
            self.respond(400,{'error':message})
        except Exception as exc:
            print('Error interno:',repr(exc),flush=True)
            self.respond(500,{'error':'Falló el servidor; revisa la terminal.'})

HTML_TEMPLATE = '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Ruta · Tutor adaptativo</title><style>\n:root{font-family:system-ui,-apple-system,Segoe UI,sans-serif;background:#101827;color:#eff5ff}*{box-sizing:border-box}body{margin:0}main{max-width:880px;margin:auto;padding:22px}.box{background:#1c2a40;border:1px solid #3f5370;border-radius:13px;padding:18px;margin:15px 0}p{line-height:1.55;color:#c5d1e0}h1{margin:10px 0 4px}h2{margin-top:0}button{font:inherit;background:#406fe9;color:white;border:0;border-radius:9px;padding:10px 14px;margin:5px;cursor:pointer}button:disabled{opacity:.5}.quiet{background:#354b64}input,textarea{font:inherit;background:#101e31;color:white;border:1px solid #617591;border-radius:8px;padding:12px;margin:8px 0;width:100%}textarea{min-height:95px}.notice{color:#ffd99c}.ok{color:#91e5be}.err{color:#ffafaf}small{color:#a4b5ce}.two{display:flex;gap:10px;flex-wrap:wrap}.tag{display:inline-block;background:#29415b;padding:5px 8px;border-radius:20px;margin:3px}pre{white-space:pre-wrap;font:inherit;background:#0e1b2d;border-radius:8px;padding:12px}.item-prompt{white-space:pre-line}#status{min-height:28px}\n</style></head><body><main><h1>Ruta</h1><p>Aprende una habilidad real, desde tu punto de partida.</p><p class="notice">Usa ejemplos no confidenciales. Verifica cualquier decisión técnica o de seguridad con procedimientos autorizados; este tutor puede equivocarse.</p><div id="status" role="status"></div><div id="app"></div></main><script>@@APP_JS@@</script></body></html>'
APP_JS_MARKER = '@@APP_JS@@'
APP_JS_PATH = Path(__file__).with_name('app.js')


def load_app_js(path=APP_JS_PATH):
    """Lee app.js junto a este módulo (UTF-8, finales de línea LF) para insertarlo en la plantilla HTML."""
    try:
        raw = Path(path).read_bytes()
    except OSError as error:
        raise RuntimeError('Falta app.js junto a app_legacy.py') from error
    return raw.replace(b"\r\n", b"\n").replace(b"\r", b"\n").decode('utf-8')


HTML = HTML_TEMPLATE.replace(APP_JS_MARKER, load_app_js(), 1)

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
            ThreadingHTTPServer((core.HOST,core.PORT),Handler).serve_forever()
        finally:
            core._SERVER_DB_LOCK.release()
