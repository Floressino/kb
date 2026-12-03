"""Separate empty kb_it_* database: real two-backend stage-3 approval race."""
import os
import json
import unittest
from unittest.mock import patch

import test_pg_testing_integration as integration
import test_pg_testing_concurrency as concurrency
import test_pg_question_imports as imports_pg


@unittest.skipUnless(os.environ.get('DATABASE_URL') and os.environ.get('KB_IT_CONCURRENCY') == '1',
                     'Requires a separate new kb_it_* database and KB_IT_CONCURRENCY=1')
class ImportApprovalRacePGTests(unittest.TestCase):
    setUpClass = classmethod(integration.PublishedTestApiIntegration.setUpClass.__func__)
    row = concurrency.RealConnectionConcurrencyTests.row
    seed = concurrency.RealConnectionConcurrencyTests.seed
    call = concurrency.RealConnectionConcurrencyTests.call
    api = concurrency.RealConnectionConcurrencyTests.api
    request = concurrency.RealConnectionConcurrencyTests.request
    competency_snapshot = imports_pg.QuestionImportPGTests.competency_snapshot
    published_source = imports_pg.QuestionImportPGTests.published_source
    test_import_double_approval_independent_connections = concurrency.RealConnectionConcurrencyTests.import_double_approval_independent_connections

    def test_generation_profile_switch_and_source_changes_use_independent_commits_without_network_locks(self):
        from app import llm_client
        self.conn = integration.psycopg2.connect(self.dsn)
        self.addCleanup(self.conn.close)
        response = {'questions': [{'question': 'Q', 'options': ['A', 'B'], 'correct_answer': 0}]}
        generated = llm_client.GeneratedResponse(response, json.dumps(response), 'http://llm.invalid' + llm_client.PATH)
        for kind in ('profile', 'profile_switch', 'code', 'snapshot'):
            with self.subTest(change=kind):
                self.seed()
                pid, rid, _ = self.published_source()
                self.conn.commit()
                self.conn.autocommit = True
                mutator = integration.psycopg2.connect(self.dsn)
                try:
                    def network(body):
                        self.assertEqual(body['page_ids'], [pid])
                        self.assertEqual(body['topics'], [])
                        with mutator.cursor() as cur:
                            # Any application lock retained across HTTP makes
                            # these independently committed changes time out.
                            cur.execute("SET LOCAL lock_timeout='2s'")
                            if kind in ('profile', 'profile_switch'):
                                cur.execute('UPDATE competency_profiles SET is_active=FALSE WHERE department_id=%s', (self.dept,))
                                if kind == 'profile_switch':
                                    cur.execute('''INSERT INTO competency_profiles(department_id,name,status,is_active,version,
                                        prepared_by,approved_by,approved_at)
                                        VALUES(%s,'Replacement','approved',TRUE,2,%s,%s,now()) RETURNING id''',
                                        (self.dept, self.users['kk_responsible'][0], self.users['manager'][0]))
                                    profile = cur.fetchone()[0]
                                    cur.execute('INSERT INTO profile_competencies(profile_id,competency_id,target_level) VALUES(%s,%s,2)',
                                                (profile, self.comps[0]))
                            elif kind == 'code':
                                cur.execute("UPDATE competencies SET code=code||'_new' WHERE id=%s", (self.comps[0],))
                            else:
                                cur.execute('''UPDATE page_revisions SET content=jsonb_set(content,'{competency,name}',
                                    '"Changed snapshot"'::jsonb) WHERE id=%s''', (rid,))
                        mutator.commit()
                        return generated

                    with patch.object(llm_client, 'generate', side_effect=network) as network_call:
                        self.call('kk_responsible', 'POST', '/api/testing/imports/generate', status='409 Conflict',
                                  source_page_id=pid, source_revision_id=rid, settings={})
                    network_call.assert_called_once()
                    self.assertEqual(self.row('SELECT count(*) FROM question_imports WHERE department_id=%s', (self.dept,))[0], 0)
                    self.assertEqual(self.row('SELECT count(*) FROM questions WHERE bank_department_id=%s', (self.dept,))[0], 0)
                finally:
                    mutator.rollback()
                    mutator.close()
