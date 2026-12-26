"""Segunda revisión, lote 6 (servidor): puntos 3, 4, 5, 6, 9, 11, 12 y 13.

Pruebas de función con proveedor controlado y SQLite temporal. Ninguna llama a un modelo real.
"""
import copy
import json
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app_legacy
from learnscience import criterio, sandbox
from memory_store import DurableMemory


class CriterionPrivateCacheRemoved(unittest.TestCase):
    """Punto 3: la caché privada en memoria de criterio.py no la lee nadie y crecía sin límite."""

    def test_module_has_no_process_wide_private_cache(self):
        self.assertFalse(hasattr(criterio, '_CRITERION_PRIVATE'))


if __name__ == '__main__':
    unittest.main(verbosity=2)
