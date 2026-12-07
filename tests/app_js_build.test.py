"""refactor_r3: app.js es la concatenación exacta de web/NN-*.js (tools/build_app_js.py)."""
import importlib.util
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location('build_app_js', ROOT / 'tools' / 'build_app_js.py')
build = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(build)


class AppJsBuildTest(unittest.TestCase):
    def test_concatenation_equals_committed_app_js(self):
        self.assertEqual(build.build_text(), (ROOT / 'app.js').read_bytes().decode('utf-8'))

    def test_check_passes_on_committed_tree(self):
        self.assertEqual(build.main(['--check']), 0)

    def test_parts_are_numbered_and_sorted_in_order(self):
        names = [path.name for path in build.parts()]
        self.assertTrue(names)
        for name in names:
            self.assertRegex(name, r'^\d\d-[a-z0-9-]+\.js$')
        self.assertEqual(names, sorted(names))

    def test_mutating_a_part_without_rebuilding_fails_check(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            part_dir = tmp_path / 'web'
            shutil.copytree(ROOT / 'web', part_dir)
            shutil.copyfile(ROOT / 'app.js', tmp_path / 'app.js')
            target = part_dir / '00-base.js'
            target.write_bytes(target.read_bytes() + b'\n')
            saved = (build.PART_DIR, build.OUTPUT)
            build.PART_DIR, build.OUTPUT = part_dir, tmp_path / 'app.js'
            try:
                self.assertEqual(build.main(['--check']), 1)
                self.assertEqual(build.main([]), 0)
                self.assertEqual(build.main(['--check']), 0)
            finally:
                build.PART_DIR, build.OUTPUT = saved


if __name__ == '__main__':
    unittest.main()
