"""Perfiles, contexto, uso, recordatorios y sesión."""
import time
from datetime import date
import hosting
from learnscience import core



def context_status(data):
    ctx=data.get('context',{});status=data.get('status')
    if status not in ('ACTIVE','PAUSED','MASTERED','FAILED','NEEDS_DECOMPOSITION','RETURNING','INTEGRATING'):raise ValueError('Estado de contexto inválido.')
    return {'context_id':ctx.get('context_id'),'status':status,'mastery':data.get('mastery',0),'parent_context_id':ctx.get('parent_context_id')}

def map_update(data):
    component=core.compact(data.get('component_id'),40);reason=core.compact(data.get('reason'),400)
    if not component or not reason:raise ValueError('Falta componente o razón de MAP UPDATE.')
    return {'component_id':component,'reason':reason,'status':'RECORDED','at':time.time_ns()}

def profiles_list(data):
    return {'profiles':core.memory().profiles()}

def profile_create(data):
    return core.memory().create_profile(data.get('name'))

def profile_delete(data):
    return core.memory().delete_profile(data.get('profile_id'))

def profile_load(data):
    return core.memory().load(data.get('profile_id'))

def profile_save(data):
    return core.memory().save(data.get('profile_id'),data.get('store'),data.get('expected_revision'))

def profile_preferences(data):
    return {'preferences':core.memory().set_preferences(data.get('profile_id'),data.get('preferences'))}

def profile_history(data):
    return {'attempts':core.memory().history(data.get('profile_id'),data.get('goal_id'),data.get('node_id'),data.get('limit',100))}

def profile_import(data):
    return core.memory().import_store(data.get('profile_id'),data.get('store'))

def profile_export(data):
    return core.memory().export(data.get('profile_id'))

def profile_restore(data):
    return core.memory().restore(data.get('profile_id'),data.get('backup'))

def _seed_calls_from_memory():
    today=date.today().isoformat()
    with core.LOCK:core.CALLS[today]=max(core.CALLS[today],core.memory().llm_calls_on(today))

def _tokens_today():
    try:return core.memory().tokens_on(date.today().isoformat())
    except Exception:return {'input':0,'output':0,'thinking':0}

def usage_summary(payload):
    try:days=int(payload.get('days') or 7)
    except (TypeError,ValueError):days=7
    return {'days':core.memory().usage_summary(min(30,max(1,days)))}

def reminders_get(data):
    settings,has_link=core.memory().reminder_get(data.get('profile_id'))
    keys=('enabled','hour','minute','days','hide_goal_name','timezone')
    return {'configured':settings is not None,'has_link':has_link,'settings':{k:settings[k] for k in keys if k in settings} if settings else None}

def _new_reminder_link(profile_id,settings):
    token=hosting.new_token(24)
    core.memory().reminder_put(profile_id,settings,token_hash=hosting.token_hash(token))
    return {'has_link':True,'link_path':f'/calendar/{token}.ics','settings':{k:settings[k] for k in ('enabled','hour','minute','days','hide_goal_name','timezone')}}

def reminders_save(data):
    """Guarda hora/días y activa. Si aún no hay enlace lo crea y lo devuelve UNA vez (solo se guarda su hash)."""
    settings=hosting.clean_reminder_settings(data)
    pid=data.get('profile_id');_,has_link=core.memory().reminder_get(pid)
    if has_link:
        core.memory().reminder_put(pid,settings)
        return {'has_link':True,'link_path':None,'settings':{k:settings[k] for k in ('enabled','hour','minute','days','hide_goal_name','timezone')}}
    return _new_reminder_link(pid,settings)

def reminders_regenerate(data):
    """Enlace nuevo; el anterior deja de valer de inmediato."""
    pid=data.get('profile_id');current,_=core.memory().reminder_get(pid)
    if current is None:raise ValueError('Primero activa los recordatorios.')
    settings=dict(current,enabled=True)
    return _new_reminder_link(pid,settings)

def reminders_disable(data):
    """Desactiva y revoca el enlace (no hay forma de recuperarlo: al reactivar se crea uno nuevo)."""
    pid=data.get('profile_id');current,_=core.memory().reminder_get(pid)
    if current is None:return {'has_link':False,'settings':None}
    core.memory().reminder_put(pid,dict(current,enabled=False),keep_token=False)
    return {'has_link':False,'settings':dict({k:current[k] for k in ('hour','minute','days','hide_goal_name','timezone') if k in current},enabled=False)}

def auth_password_hash():
    return core.memory().get_meta('auth_password_hash')

def logout_all(data):
    """Se atiende en Handler (también borra la cookie); está en ROUTES para que la protección por defecto y sus pruebas la cubran."""
    raise ValueError('Ruta atendida por el servidor.')

def request_session_ok(headers,cookie_name=hosting.SESSION_COOKIE):
    """True si la cookie trae una sesión vigente (la caducidad se desliza)."""
    token=hosting.cookie_value(headers.get('Cookie'),cookie_name)
    return bool(token) and core.memory().check_session(hosting.token_hash(token),hosting.SESSION_TTL_SECONDS)
