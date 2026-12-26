"""Configuración, estado global parcheable, proveedor Gemini/Anthropic, memoria y validación común."""
import ipaddress
import json
import os
import re
import threading
import time
import uuid
from collections import defaultdict
from datetime import date
import explore_expr
import hosting
from memory_store import DurableMemory
import base64
import getpass
import hashlib
import hmac
import math
import socket
import sys
import sqlite3
import unicodedata
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler
from http.server import ThreadingHTTPServer
from pathlib import Path
import backup
from memory_store import LocalDatabaseServerLock
from memory_store import database_path
from memory_store import normalize_hint_level
from memory_store import HINT_LADDER_VERSION
from memory_store import STORE_CONFLICT_PREFIX
import random as _random


HOST, PORT = '127.0.0.1', int(os.getenv('PORT','8765'))
# Private-network access (private_network_access_v1). Both settings are optional; unset = today's behaviour (local only).
_ORIGIN_RE=re.compile(r'^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?$')

def network_settings(env=None):
    """Returns (host, extra_origins) from LEARNSCIENCE_HOST and LEARNSCIENCE_ORIGINS. Raises ValueError on a bad value."""
    env=os.environ if env is None else env
    host=(env.get('LEARNSCIENCE_HOST') or '127.0.0.1').strip()
    try:addr=ipaddress.ip_address(host)
    except ValueError:raise ValueError('LEARNSCIENCE_HOST debe ser una dirección IP (por ejemplo la de Tailscale, 100.x.x.x).')
    if addr.version!=4:raise ValueError('LEARNSCIENCE_HOST debe ser una dirección IPv4.')
    extra=[]
    for raw in (env.get('LEARNSCIENCE_ORIGINS') or '').split(','):
        origin=raw.strip().rstrip('/')
        if not origin:continue
        if not _ORIGIN_RE.match(origin):raise ValueError('LEARNSCIENCE_ORIGINS solo admite orígenes como http://nombre:8765, separados por comas, sin rutas.')
        extra.append(origin)
    return host,tuple(dict.fromkeys(extra))

def allowed_origins():
    """Evaluated per request (like before), so HOST/PORT set after import still apply. Default: only http://127.0.0.1:PORT."""
    origins=[f'http://127.0.0.1:{PORT}']
    try:addr=ipaddress.ip_address(HOST)
    except ValueError:addr=None
    if addr is not None and not addr.is_loopback and not addr.is_unspecified:origins.append(f'http://{HOST}:{PORT}')
    elif addr is None:origins.append(f'http://{HOST}:{PORT}')
    return tuple(dict.fromkeys(origins+list(EXTRA_ORIGINS)))

try:HOST,EXTRA_ORIGINS=network_settings();NETWORK_ERROR=''
except ValueError as _exc:EXTRA_ORIGINS=();NETWORK_ERROR=str(_exc)
# hosting_ready_v1: inicio de sesión opcional. Sin LEARNSCIENCE_AUTH todo funciona como antes (modo «off»).
try:AUTH_MODE=hosting.parse_auth_mode(os.getenv('LEARNSCIENCE_AUTH'));AUTH_ERROR=''
except ValueError as _exc:AUTH_MODE='required';AUTH_ERROR=str(_exc)
TRUST_PROXY=os.getenv('LEARNSCIENCE_TRUST_PROXY','').strip()=='1'
COOKIE_SECURE_ENV=os.getenv('LEARNSCIENCE_COOKIE_SECURE','').strip()=='1'
ALLOW_LAN_WITHOUT_AUTH=os.getenv('LEARNSCIENCE_ALLOW_LAN_WITHOUT_AUTH','').strip()=='1'
try:TRUSTED_PROXY_NETS=hosting.parse_trusted_proxies(os.getenv('LEARNSCIENCE_TRUSTED_PROXIES'));PROXY_ERROR=''
except ValueError as _exc:TRUSTED_PROXY_NETS=();PROXY_ERROR=str(_exc)
_LOGIN_LIMITER=hosting.LoginLimiter()
_ICS_LIMITER=hosting.LoginLimiter()
_VERIFY_SLOTS=threading.BoundedSemaphore(2)   # como mucho 2 PBKDF2 a la vez: los intentos concurrentes no agotan la CPU
_PROXY_WARNED=[False]

def cookie_secure_configured():
    """HTTPS declarado: LEARNSCIENCE_COOKIE_SECURE=1 o algún origen https:// en LEARNSCIENCE_ORIGINS."""
    return COOKIE_SECURE_ENV or any(o.startswith('https://') for o in EXTRA_ORIGINS)

def allowed_hostnames():
    return hosting.allowed_hostnames(HOST,allowed_origins())
PROVIDER = os.getenv('LLM_PROVIDER','gemini').strip().lower()
MODEL = os.getenv('GEMINI_MODEL','gemini-3.1-flash-lite')
ANTHROPIC_MODEL = os.getenv('ANTHROPIC_MODEL','claude-sonnet-5-5')
# judge_model_v1: roles de modelo. Sin variables definidas, los tres roles usan MODEL (comportamiento anterior).
MODEL_ROLE_ENV = {'judge':'LEARNSCIENCE_JUDGE_MODEL','audit':'LEARNSCIENCE_AUDIT_MODEL'}
MODEL_NAME_RE = re.compile(r'[A-Za-z0-9][A-Za-z0-9._-]{0,63}')

def validate_model_name(value, label='El nombre del modelo'):
    name=str(value if value is not None else '').strip()
    if not MODEL_NAME_RE.fullmatch(name) or '..' in name:
        raise ValueError(f'{label} no es válido: usa hasta 64 caracteres (letras, números, punto, guion y guion bajo).')
    return name

def role_model(role='generate'):
    """Gemini model for a role: generate -> MODEL; judge/audit -> their env variable or MODEL when unset."""
    if role=='generate':return MODEL
    env=MODEL_ROLE_ENV.get(role)
    if not env:raise ValueError('Rol de modelo desconocido.')
    raw=os.getenv(env,'').strip()
    if not raw:return MODEL
    try:return validate_model_name(raw,env)
    except ValueError as exc:
        if role=='judge':raise JudgeUnavailable(str(exc))
        raise
ANTHROPIC_VERSION = '2023-06-01'
ANTHROPIC_TOOL = 'respond_json'
LIMIT = int(os.getenv('DAILY_CALL_LIMIT','30'))
CALLS, LOCK = defaultdict(int), threading.Lock()
# lote 1b R7: fallos del proveedor por día (no gastan cuota, pero tienen tope propio).
FAILED_CALLS = defaultdict(int)
FAILED_LIMIT = 3*LIMIT
_CALL_CONTEXT = threading.local()
_MEMORY = None
_EVALUATION_OWNER = uuid.uuid4().hex
_SERVER_DB_LOCK = None
_TEST_MEMORY = False

# Fachadas cargadas fuera de sys.modules (los tests las cargan con importlib): sus parches se leen aquí.
_FACADE_NAMESPACES = []


def register_facade(namespace):
    """Registra el espacio de nombres de una fachada para que un parche sobre esa instancia llegue al proveedor."""
    if not any(ns is namespace for ns in _FACADE_NAMESPACES):
        _FACADE_NAMESPACES.append(namespace)


def facade_patch(name):
    """(True, valor) si una fachada registrada tiene `name` en su espacio de nombres (parche de prueba); (False, None) si no.

    Se busca de la copia más reciente a la más antigua: un parche sin restaurar de una copia vieja no tapa a las posteriores.
    """
    for namespace in reversed(_FACADE_NAMESPACES):
        if name in namespace:
            return True, namespace[name]
    return False, None


def memory():
    global _MEMORY
    if _MEMORY is None:_MEMORY=DurableMemory(auto_backup=True)
    return _MEMORY

def set_memory_for_tests(value):
    global _MEMORY, _EVALUATION_OWNER, _TEST_MEMORY
    _MEMORY=value
    _EVALUATION_OWNER=uuid.uuid4().hex
    _TEST_MEMORY=True

def compact(value, n=500):
    return str(value or '').strip()[:n]

CLIENT_FORMAT_MSG = 'Los datos de esta acción no llegaron en el formato esperado; recarga la página e inténtalo de nuevo.'

def client_list(value):
    """Lista enviada por el cliente: vacío → []. Cualquier otra cosa que no sea lista es un error de entrada (400), no un TypeError (500)."""
    if not value:
        return []
    if not isinstance(value, list):
        raise ValueError(CLIENT_FORMAT_MSG)
    return value

def client_help_used(data):
    """help_used llega del cliente: 0/1 válido; un tipo no numérico es un error de entrada, nunca un TypeError."""
    raw = data.get('help_used')
    if raw is None or raw is False or raw == '':
        return 0
    if isinstance(raw, bool):
        return int(raw)
    try:
        return int(raw)
    except (TypeError, ValueError):
        raise ValueError(CLIENT_FORMAT_MSG)

def compact_rich(value, n=500):
    # rich_content_v1: SOLO para contenido generado por el modelo que se muestra al aprendiz (ver docs/rich_content_v1.md).
    return explore_expr.clip_rich(value, n)

def obj_schema(properties, required=None):
    return {'type':'OBJECT','properties':properties,'required':required or list(properties)}

T = {'type':'STRING'}
# rich_content_v1: subconjunto de LaTeX que la app sabe pintar. Los esquemas JSON no cambian: solo el texto de estos campos.
RICH_NOTE=(' Si hay una relación cuantitativa, escríbela entre signos de dólar: $...$ en línea y $$...$$ en bloque. '
  'Solo se admite: \\frac{a}{b}, x^{2}, x_{1}, \\sqrt{x}, letras griegas (\\alpha, \\Delta, \\mu, \\theta...), \\cdot, \\times, \\pm, \\le, \\ge, \\neq, \\approx, \\sum, \\int, '
  'paréntesis, \\text{unidad} y ^\\circ. Nada más (ni matrices, ni \\begin, ni macros). No uses $ para precios ni en los campos value, unit, expression ni en nombres.')
ALLOWED_DIMENSIONS={'conceptual','recognition','variables','units','equation_manipulation','method_selection','direct_application','contextual_application','interpretation','transfer','procedure','memory','self_explanation'}
TARGETED_ACTIVITY_FAMILIES={
    'variables':'variable_identification',
    'units':'units',
    'equation_manipulation':'equation_manipulation',
    'method_selection':'method_selection',
}
REVIEW_ACTIVITY_FAMILIES={**TARGETED_ACTIVITY_FAMILIES,'memory':'recall'}
CONFIRMATION_KINDS={**TARGETED_ACTIVITY_FAMILIES,'conceptual':'explanation','recognition':'recognition','direct_application':'application','contextual_application':'context_case','interpretation':'interpretation','procedure':'procedure','memory':'recall','self_explanation':'self_explanation'}
DIMENSION_LIST={'type':'ARRAY','items':T}
Q = obj_schema({'prompt':T,'reference':T,'kind':T,'observable_dimensions':DIMENSION_LIST},
               ['prompt','reference','kind'])
# Repair plans use a stricter provider contract than legacy micro-lessons:
# every diagnostic or teaching activity must carry its observable dimensions
# in the model response.  Local validation remains authoritative.
# Keep provider contracts finite and phase-specific. Local validation still
# performs the authoritative role/family intersection below.
REPAIR_DIAGNOSTIC_KINDS=sorted(set(TARGETED_ACTIVITY_FAMILIES.values())|{'application','calculation','explanation','problem','procedure','recognition'})
REPAIR_APPLICATION_KINDS=['application','calculation','problem','procedure']
REPAIR_CHECK_KINDS=['explanation','recognition']
REPAIR_TRANSFER_KINDS=['transfer']
def repair_question_schema(kinds,dimensions):
    return obj_schema({'prompt':T,'reference':T,'kind':{'type':'STRING','enum':list(kinds)},'observable_dimensions':{'type':'ARRAY','items':{'type':'STRING','enum':sorted(dimensions)}}})
REPAIR_DIAGNOSTIC_Q=repair_question_schema(REPAIR_DIAGNOSTIC_KINDS,{'conceptual','recognition','variables','units','equation_manipulation','method_selection','direct_application','procedure'})
REPAIR_CHECK_Q=repair_question_schema(REPAIR_CHECK_KINDS,{'conceptual','recognition'})
REPAIR_APPLICATION_Q=repair_question_schema(REPAIR_APPLICATION_KINDS,{'direct_application','procedure'})
REPAIR_TRANSFER_Q=repair_question_schema(REPAIR_TRANSFER_KINDS,{'contextual_application','interpretation','transfer'})
REPAIR_Q=REPAIR_DIAGNOSTIC_Q
NODE = obj_schema({'id':T,'name':T,'outcome':T,'level':{'type':'INTEGER'},
                   'prerequisites':{'type':'ARRAY','items':T},'kind':T,
                   'probe':Q})
DIM = obj_schema({'id':T,'name':T,'required':{'type':'BOOLEAN'}})
COVER = obj_schema({'id':T,'name':T,'kind':T,'priority':T,'prerequisites':{'type':'ARRAY','items':T},'contexts':{'type':'ARRAY','items':T},'dimensions':{'type':'ARRAY','items':DIM}})
MAP_SCHEMA = obj_schema({'nodes':{'type':'ARRAY','items':NODE},'coverage':{'type':'ARRAY','items':COVER}})
INTEGRATION_Q = obj_schema({'prompt':T,'reference':T,'kind':T,'observable_dimensions':DIMENSION_LIST,'novelty_basis':T},
                           ['prompt','reference','kind'])
CITATIONS = {'type':'ARRAY','items':obj_schema({'source':T,'quote':T})}
STAGE_SCHEMA = obj_schema({'explanation':T,'example':T,'common_error':T,
                            'check':Q,'guided':Q,'independent':Q,'integration':INTEGRATION_Q,'citations':CITATIONS},
                           ['explanation','example','common_error','check','guided','independent','integration'])
EVAL_SCHEMA = obj_schema({'status':T,'feedback':T,'error_type':T,'hint':T})
AUDIT_SCHEMA = obj_schema({'issues':{'type':'ARRAY','items':obj_schema({'item':{'type':'INTEGER'},'problem':T})}})
HINT_SCHEMA = obj_schema({'hint':T})
REVIEW_SCHEMA = obj_schema({'question':Q})
TEMPORAL_POLICY_VERSION = 'delayed_review_v1'
CRITERION_ASSESSMENT_VERSION = 'criterion_assessment_v1'
CRITERION_ACTIVITY_PROVIDER_SCHEMA = obj_schema({'schema_version':T,'type':T,'phase':T,'prompt':T,'options':{'type':'ARRAY','items':obj_schema({'id':T,'text':T})},'correct_option_id':T,'criteria':{'type':'ARRAY','items':obj_schema({'criterion_id':T,'observable_dimension':T,'required':{'type':'BOOLEAN'},'description':T})},'help':obj_schema({'enabled':{'type':'BOOLEAN'},'critical':{'type':'BOOLEAN'}}),'variant':T,'context':T})
CRITERION_EXPLANATION_SCHEMA = obj_schema({'status':T,'observation':T})
CRITERION_ACTIVITY_PROVIDER_SCHEMA['properties']['explanation_reference']=T
CRITERION_ACTIVITY_PROVIDER_SCHEMA['required'].append('explanation_reference')

def validate_targeted_question(question, target_dimension):
    expected_kind=TARGETED_ACTIVITY_FAMILIES[target_dimension]
    if question.get('_invalid_observable_dimensions') or question.get('kind')!=expected_kind or question.get('observable_dimensions')!=[target_dimension]:
        raise ValueError(
            f'La actividad para {target_dimension} debe usar kind {expected_kind} '
            f'y observar únicamente {target_dimension}.')
    return question

def active_model(role='generate'):
    return ANTHROPIC_MODEL if PROVIDER == 'anthropic' else role_model(role)

def models_info(payload=None):
    """Read-only: which model generates, audits and judges. Never includes secrets."""
    info={'provider':PROVIDER,'roles_configurable':PROVIDER=='gemini','errors':[]}
    for role in ('generate','audit','judge'):
        try:info[role]=active_model(role)
        except ValueError as exc:info[role]=None;info['errors'].append(str(exc))
    info['judge_configured']=bool(os.getenv(MODEL_ROLE_ENV['judge'],'').strip()) and PROVIDER=='gemini'
    info['audit_configured']=bool(os.getenv(MODEL_ROLE_ENV['audit'],'').strip()) and PROVIDER=='gemini'
    info['same_generate_judge']=info['generate'] is not None and info['generate']==info['judge']
    info['same_generate_audit']=info['generate'] is not None and info['generate']==info['audit']
    info['audit_failed_open']=AUDIT_FAILURES['open']
    info['all_same']=info['same_generate_judge'] and info['same_generate_audit']
    return info

def _consume_quota():
    with LOCK:
        today=date.today().isoformat()
        if FAILED_CALLS[today]>=FAILED_LIMIT:raise ValueError('Demasiados intentos fallidos hoy con el proveedor; prueba más tarde. El contenido guardado sigue disponible.')
        if CALLS[today]>=LIMIT:raise ValueError('Límite local alcanzado; continúa con contenido guardado.')
        CALLS[today]+=1

def _refund_quota(trace=None):
    """Devuelve la llamada descontada cuando el proveedor no respondió (red, tiempo o error del proveedor).
    Cada fallo cuenta aparte, con su propio tope diario (FAILED_LIMIT). quota_persist_v1: la marca en trace
    para que el registro de la llamada quede como devuelta y no vuelva a contar tras reiniciar."""
    with LOCK:
        today=date.today().isoformat()
        if CALLS[today]>0:CALLS[today]-=1
        FAILED_CALLS[today]+=1
    if isinstance(trace,dict):trace['refunded']=True

def calls_used_today():
    """Llamadas que gastan cuota hoy: la memoria de este proceso o lo registrado (sobrevive al reinicio), con el mismo candado."""
    today=date.today().isoformat()
    with LOCK:
        return max(CALLS[today], memory().llm_calls_on(today))

def _log_call(provider, model, usage, started, ok, refunded=False):
    """usage_telemetry_v1: counts and timings only. Must never break a model call."""
    try:
        if _MEMORY is None:return
        usage=usage if isinstance(usage,dict) else {}
        if provider=='anthropic':tokens=(usage.get('input_tokens'),usage.get('output_tokens'),None)
        else:tokens=(usage.get('promptTokenCount'),usage.get('candidatesTokenCount'),usage.get('thoughtsTokenCount'))
        _MEMORY.record_llm_call(date.today().isoformat(),provider,model,getattr(_CALL_CONTEXT,'route','unknown'),
                                tokens[0],tokens[1],tokens[2],int((time.monotonic()-started)*1000),bool(ok),refunded=bool(refunded))
    except Exception:
        pass

def _scrub_secret(text,secret):
    """Never let a provider error echo the API key back to the browser or logs."""
    return text.replace(secret,'[clave oculta]') if secret else text

def _json_schema(node):
    """Translate the provider-neutral (Gemini-style, uppercase) schema to JSON Schema."""
    if isinstance(node,dict):
        out={}
        for k,v in node.items():
            if k=='type' and isinstance(v,str):out[k]=v.lower()
            elif k=='properties' and isinstance(v,dict):out[k]={pk:_json_schema(pv) for pk,pv in v.items()}
            elif k=='items':out[k]=_json_schema(v)
            else:out[k]=v
        return out
    if isinstance(node,list):return [_json_schema(x) for x in node]
    return node

ROLE_LABELS={'judge':'calificador','audit':'auditor'}

_ROLE=threading.local()

class JudgeUnavailable(ValueError):
    """El modelo calificador configurado no respondió (o su variable no es válida): reintentable, sin veredicto."""

def validate_role_env():
    """Arranque: una variable de rol no válida aborta con mensaje en español en vez de fallar en cada llamada."""
    for env in MODEL_ROLE_ENV.values():
        raw=os.getenv(env,'').strip()
        if raw:validate_model_name(raw,env)

# Comandos LaTeX que app.js interpreta (tablas TEX_* y parser). tests/latex_escapes.test.py los compara con app.js.
LATEX_COMMAND_NAMES=frozenset((
    'Delta', 'Gamma', 'Lambda', 'Leftarrow', 'Leftrightarrow', 'Omega', 'Phi', 'Pi', 'Psi', 'Rightarrow',
    'longleftarrow', 'longleftrightarrow', 'longrightarrow', 'rightleftharpoons',
    'overset', 'stackrel', 'underset', 'xleftarrow', 'xrightarrow',
    'Sigma', 'Theta', 'Upsilon', 'Vert', 'Xi', 'alpha', 'angle', 'approx', 'arg', 'ast', 'backslash', 'bar',
    'because', 'begin', 'beta', 'binom', 'boldsymbol', 'bullet', 'cap', 'cdot', 'cdots', 'chi', 'circ',
    'cong', 'cos', 'cup', 'ddot', 'degree', 'delta', 'det', 'dfrac', 'displaystyle', 'div', 'dot', 'dots',
    'ell', 'emptyset', 'end', 'epsilon', 'equiv', 'eta', 'exists', 'exp', 'forall', 'frac', 'gamma', 'ge',
    'geq', 'gg', 'hat', 'hbar', 'iff', 'iint', 'implies', 'in', 'inf', 'infty', 'int', 'iota', 'kappa',
    'lambda', 'land', 'langle', 'lceil', 'ldots', 'le', 'left', 'leftarrow', 'leftrightarrow', 'leq',
    'lfloor', 'lim', 'limits', 'll', 'ln', 'lnot', 'log', 'lor', 'mapsto', 'mathbb', 'mathbf', 'mathcal',
    'mathit', 'mathrm', 'mathsf', 'max', 'mid', 'min', 'mp', 'mu', 'nabla', 'ne', 'neg', 'neq', 'nolimits',
    'notin', 'nu', 'oint', 'omega', 'operatorname', 'overline', 'overrightarrow', 'parallel', 'partial',
    'perp', 'phi', 'pi', 'pm', 'prime', 'prod', 'propto', 'psi', 'qquad', 'quad', 'rangle', 'rceil',
    'rfloor', 'rho', 'right', 'rightarrow', 'scriptstyle', 'sigma', 'sim', 'simeq', 'sin', 'sqrt', 'star',
    'subset', 'subseteq', 'sum', 'sup', 'supset', 'supseteq', 'tan', 'tau', 'text', 'textbf', 'textrm',
    'textstyle', 'tfrac', 'therefore', 'theta', 'tilde', 'times', 'to', 'upsilon', 'varepsilon',
    'varnothing', 'varphi', 'varrho', 'varsigma', 'vartheta', 'vec', 'vert', 'widehat', 'widetilde', 'xi',
    'zeta',
))
_LATEX_CONTROL_LETTER={'\t':'t','\n':'n','\r':'r'}
_LATEX_CONTROL_RUN=re.compile(r'([\t\n\r])([A-Za-z]*)')
_JSON_BAD_BACKSLASH=re.compile(r'\\(\\|["/bfnrt]|u[0-9a-fA-F]{4})|\\')

def _parse_model_json(text):
    """json.loads; si falla, reintenta duplicando solo las barras que no forman un escape JSON válido.
    Si el reintento también falla, se re-lanza el error original."""
    try:return json.loads(text)
    except ValueError as exc:
        try:return json.loads(_JSON_BAD_BACKSLASH.sub(lambda m:m.group(0) if m.group(1) else '\\\\',text))
        except ValueError:raise exc

def _restore_latex_command(m, mathish=False):
    # Una racha de UNA letra (\n+e, \n+u, \t+o) es ambigua: «\n» de un salto real seguido de la palabra «e», «u» u «o»
    # daría \ne, \nu, \to. Solo se repara si el valor ya parece matemática (`$` o un comando LaTeX de 2+ letras).
    run=m.group(2)
    name=_LATEX_CONTROL_LETTER[m.group(1)]+run
    return '\\'+name if run and name in LATEX_COMMAND_NAMES and (len(run)>1 or mathish) else m.group(0)

def repair_latex_escapes(value):
    """Repara valores ya decodificados (solo valores, nunca claves). \\f y \\b siempre; \\t \\n \\r solo si el
    carácter de control y la racha completa de letras forman un comando soportado. Idempotente."""
    if isinstance(value,str):
        text=value.replace('\x0c','\\f').replace('\x08','\\b')
        mathish='$' in text or re.search(r'\\[A-Za-z]{2,}',text) is not None
        return _LATEX_CONTROL_RUN.sub(lambda m:_restore_latex_command(m,mathish),text)
    if isinstance(value,dict):return {k:repair_latex_escapes(v) for k,v in value.items()}
    if isinstance(value,list):return [repair_latex_escapes(v) for v in value]
    return value

CONTENT_VERIFY = os.getenv('CONTENT_VERIFY','1')!='0'
AUDIT_FAILURES = {'open':0,'last_model':None}  # judge_model_v1: auditorías que fallaron abiertas en este proceso
REPORT_KINDS = ('lesson','question','placement','step','mission')
