# LearnAnything modular

`app_legacy.py` is the only entry point and `memory_store.py` holds persistence. The first mechanical split (`*_service.py`, `schemas.py`, `gemini_client.py`, `common.py`, `config.py`) was removed in refactor_r1 because nothing imported it.

## Baseline

```powershell
python app_legacy.py --self-test
python app_legacy.py
```

## Modelos por rol (opcional)

Por defecto un solo modelo (`GEMINI_MODEL`) genera, audita y califica. Para separar la auditoría y la calificación, fija las variables antes de iniciar el servidor (ver `docs/judge_model_v1.md`):

```powershell
$env:LEARNSCIENCE_JUDGE_MODEL="nombre-del-modelo"
$env:LEARNSCIENCE_AUDIT_MODEL="nombre-del-modelo"
python app_legacy.py
```

Con `$env:NOMBRE="valor"` la variable vale solo para la ventana actual de PowerShell. Para guardarla en tu usuario usa `setx NOMBRE "valor"`; después cierra y vuelve a abrir PowerShell, porque `setx` no cambia la ventana que ya está abierta. Sin estas variables todo usa `GEMINI_MODEL`.

## Práctica de código (opcional, apagada por defecto)

La práctica de programación (`docs/code_practice_v1.md`) ejecuta código Python en el equipo del servidor. Está apagada salvo que la actives al arrancar:

```bat
set LEARNSCIENCE_CODE_RUN=1
python app_legacy.py
```

Ejecuta código en tu PC: actívalo solo si eres el único que usa este servidor.

En Windows, el límite de memoria lo pone un Job Object; si no se puede establecer, la ejecución se niega (fallo cerrado). Ver `docs/code_practice_v1.md`. La prueba en Windows real aún no se ha ejecutado.

## Alojamiento, inicio de sesión y recordatorios

Opcional; el uso con la IP de Tailscale (`LEARNSCIENCE_HOST=100.x.y.z`, sin contraseña) sigue igual. **Cambios respecto a antes:** sin contraseña el servidor ya no arranca en `0.0.0.0`, en una IP pública ni en una red privada que no sea Tailscale (192.168.x, 10.x…) salvo `LEARNSCIENCE_ALLOW_LAN_WITHOUT_AUTH=1`; la cabecera `Host` se valida y se añaden `X-Frame-Options`/`frame-ancestors`. Ver `docs/hosting_v1.md` (dónde correr la app, copias de seguridad) y `docs/hosting_ready_v1.md` (contrato: `LEARNSCIENCE_AUTH`, `python app_legacy.py --set-password`, calendario suscribible).

## Git

```powershell
git init
git add .
git commit -m "chore: baseline modular split"
```
