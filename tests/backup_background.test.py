"""backup_background_v1 (lote 6, punto 10): con el servidor encendido, una copia al día se hace en segundo plano al guardar
(si la última tiene más de 24 h). Sin bloquear ni duplicar, con rotación y sin archivos a medias.
Hilos reales, SQLite temporal fuera del repo. Windows no se puede probar aquí; ver docs/validation.md."""
import datetime
import os
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import backup  # noqa: E402
from memory_store import DurableMemory  # noqa: E402

# Hora real: los guardados usan el reloj de verdad, y una fecha fija hacía vencer la copia a las 24 h.
NOW = datetime.datetime.now(datetime.timezone.utc)


def wait_idle(timeout=20):
    deadline = time.time() + timeout
    while time.time() < deadline:
        if not backup.inflight():
            return True
        time.sleep(0.02)
    return False


class BackgroundBackup(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.db = self.root / 'ruta.sqlite3'
        self.dir = self.root / 'copias'
        self.env = patch.dict(os.environ, {'LEARNSCIENCE_BACKUP_DIR': str(self.dir)})
        self.env.start()
        backup.reset_for_tests()
        self.memory = DurableMemory(self.db, auto_backup=True)
        self.profile = self.memory.create_profile('Sintético')['profile_id']

    def tearDown(self):
        wait_idle()
        self.env.stop()
        self.tmp.cleanup()

    def backups(self):
        return [p.name for p in backup.list_backups(self.dir)]

    def tmp_files(self):
        return [p.name for p in self.dir.iterdir() if p.name.startswith('.tmp-')] if self.dir.exists() else []

    # 1. Un guardado con copia vencida (o sin copia) arranca una copia en segundo plano y la deja verificada.
    def test_save_starts_one_background_backup_when_stale(self):
        self.memory.save(self.profile, {'goals': []})
        self.assertTrue(wait_idle(), 'la copia en segundo plano termina')
        self.assertEqual(len(self.backups()), 1)
        self.assertTrue(backup.integrity_ok(self.dir / self.backups()[0]))
        self.assertEqual(self.tmp_files(), [], 'no quedan archivos a medias')

    # Una copia que falla no se reintenta en cada guardado: espera una hora.
    def test_failed_backup_waits_before_retrying(self):
        calls = []
        def broken(*args, **kwargs):
            calls.append(1)
            return False
        with patch.object(backup, 'integrity_ok', broken):
            for _ in range(5):
                self.memory.save(self.profile, {'goals': []})
                self.assertTrue(wait_idle())
        self.assertEqual(len(calls), 1, 'un solo intento aunque haya cinco guardados')
        later = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(seconds=backup.RETRY_AFTER_FAILURE_SECONDS + 5)
        self.assertTrue(backup.request_background(self.db, later), 'pasada la hora, vuelve a intentarlo')
        self.assertTrue(wait_idle())

    # 2. Con copia reciente, guardar no crea nada.
    def test_save_does_nothing_when_last_backup_is_recent(self):
        self.memory.save(self.profile, {'goals': []})
        wait_idle()
        self.memory.save(self.profile, {'goals': []})
        wait_idle()
        self.assertEqual(len(self.backups()), 1, 'la copia de hace segundos basta')

    # 3. Muchos guardados seguidos con copia vencida: una sola copia en curso, sin duplicados ni errores.
    def test_many_saves_never_duplicate_the_backup(self):
        for _ in range(8):
            self.memory.save(self.profile, {'goals': []})
        self.assertTrue(wait_idle())
        self.assertEqual(len(self.backups()), 1, 'una copia, no una por guardado')
        self.assertEqual(self.tmp_files(), [])

    # 4. Concurrencia real: guardados en un hilo mientras la copia corre; el guardado no se bloquea y la copia sale verificada.
    def test_saves_continue_while_the_copy_runs(self):
        with self.memory._connect() as db:
            db.executemany('INSERT INTO llm_calls(day,provider,model,route,latency_ms,ok,created_at) VALUES(?,?,?,?,?,?,?)',
                           [('2026-12-26', 'gemini', 'm', 'relleno' * 20, 1, 1, i) for i in range(150000)])
        latencies, errors, overlap = [], [], []
        overlapped = threading.Event()
        verify = backup.integrity_ok

        def verify_after_overlap(path):
            # La copia no termina hasta que hubo guardados con ella en curso: el solape no depende de la velocidad del equipo.
            overlapped.wait(20)
            return verify(path)

        def writer():
            i = 0
            # Guarda al menos 30 veces y sigue mientras la copia corra (con tope): así hay solape real.
            while (i < 30 or backup.inflight()) and i < 3000:
                t0 = time.monotonic()
                busy = backup.inflight()
                try:
                    self.memory.save(self.profile, {'goals': []})
                except Exception as exc:  # pragma: no cover - se reporta abajo
                    errors.append(repr(exc))
                latencies.append(time.monotonic() - t0)
                if busy:
                    overlap.append(latencies[-1])
                    if len(overlap) >= 5:
                        overlapped.set()
                i += 1

        with patch.object(backup, 'integrity_ok', verify_after_overlap):
            self.assertTrue(backup.request_background(self.db, NOW))
            thread = threading.Thread(target=writer)
            thread.start()
            thread.join(60)
            self.assertTrue(wait_idle(60))
        self.assertEqual(errors, [], 'ningún guardado falla durante la copia')
        self.assertGreaterEqual(len(latencies), 30)
        self.assertGreaterEqual(len(overlap), 5, 'hubo guardados mientras la copia corría')
        self.assertEqual(len(self.backups()), 1)
        self.assertTrue(backup.integrity_ok(self.dir / self.backups()[0]))
        self.assertEqual(self.tmp_files(), [])
        print('guardados', len(latencies), 'durante copia', len(overlap), 'max latencia (s):', round(max(latencies), 3), 'tamaño base MB:', round(self.db.stat().st_size / 1e6, 1))

    # 5. Arranque y guardado no pueden correr a la vez: el segundo espera a no tener la marca.
    def test_startup_and_save_share_one_flight(self):
        self.assertTrue(backup.request_background(self.db, NOW))
        self.assertFalse(backup.request_background(self.db, NOW), 'con una copia en curso no se arranca otra')
        self.assertTrue(wait_idle())
        self.assertEqual(len(self.backups()), 1)

    # 6. La rotación existente se respeta: se conservan las KEEP más recientes.
    def test_rotation_still_applies(self):
        self.dir.mkdir(parents=True, exist_ok=True)
        for days in range(1, backup.KEEP + 3):
            stamp = (NOW - datetime.timedelta(days=days)).strftime('%Y%m%dT%H%M%SZ')
            (self.dir / f'{backup.PREFIX}{stamp}.sqlite3').write_bytes(b'x')
        self.memory.save(self.profile, {'goals': []})
        self.assertTrue(wait_idle())
        self.assertLessEqual(len(self.backups()), backup.KEEP)

    # 7. Sin la marca de copias automáticas (tests y usos internos), guardar no crea copias.
    def test_memory_without_auto_backup_never_copies(self):
        plain = DurableMemory(self.root / 'otra.sqlite3')
        pid = plain.create_profile('Otro')['profile_id']
        plain.save(pid, {'goals': []})
        self.assertFalse(backup.inflight())
        self.assertEqual(self.backups(), [])


if __name__ == '__main__':
    unittest.main()
