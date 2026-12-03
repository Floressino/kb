"""Offline packaging checks: no dependencies, services, database or LLM calls."""
import json
from pathlib import Path
import unittest


APP = Path(__file__).resolve().parents[1]


class ReleasePackagingTests(unittest.TestCase):
    def test_repository_application_entrypoint(self):
        self.assertEqual(APP.name, 'kb')
        self.assertTrue((APP.parent / 'docs').is_dir())
        self.assertIn('kb/compose.yaml', (APP.parent / 'README.md').read_text())

    def test_llm_is_opt_in_in_both_compose_entrypoints(self):
        for relative in ('compose.yaml', 'deploy/poc/compose.yaml'):
            with self.subTest(relative=relative):
                content = (APP / relative).read_text()
                app = content.split('  app:', 1)[1].split('  tls:', 1)[0]
                self.assertIn('KB_LLM_BASE_URL: ${KB_LLM_BASE_URL:-}', app)
        lines = (APP / '.env.example').read_text().splitlines()
        self.assertEqual([x for x in lines if x.startswith('KB_LLM_BASE_URL=')],
                         ['KB_LLM_BASE_URL='])

    def test_docker_context_and_copy_sources(self):
        self.assertIn('context: .', (APP / 'compose.yaml').read_text())
        poc = APP / 'deploy/poc'
        self.assertIn('context: ../..', (poc / 'compose.yaml').read_text())
        self.assertEqual((poc / '../..').resolve(), APP)
        for line in (poc / 'Dockerfile').read_text().splitlines():
            if line.startswith('COPY '):
                self.assertTrue((APP / line.split()[1]).exists(), line)

    def test_seedless_fresh_install_manifest(self):
        sql = APP / 'sql'
        manifest = json.loads((sql / 'fresh_install.json').read_text())
        self.assertEqual(manifest['excluded'], ['01_schema.sql', '02_seed.sql'])
        order = [manifest['base'], *manifest['migrations']]
        self.assertEqual(len(order), len(set(order)))
        self.assertNotIn('02_seed.sql', order)
        for name in order:
            self.assertTrue((sql / name).is_file(), name)
        self.assertEqual(order[-9:], ['09_pdf_uploads.sql', '10_question_imports.sql',
                                     '11_article_competency.sql', '12_pdf_imports.sql',
                                     '13_pdf_import_file_gc.sql',
            '14_tree_preferences.sql', '15_article_types.sql', '16_password_management.sql', '17_video_storage.sql'])

    def test_llm_endpoint_contract_is_documented(self):
        readme = (APP / 'README.md').read_text()
        self.assertIn('KB_LLM_BASE_URL', readme)
        self.assertIn('/questions/generate', readme)
        self.assertIn('Пустое значение', readme)


if __name__ == '__main__':
    unittest.main()
