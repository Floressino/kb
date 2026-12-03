"""PDF/video/competency regression tests: NEW guarded kb_it_* DB only."""
import json
import secrets
import unittest
import test_pg_testing_integration as integration


@unittest.skipUnless(integration.os.environ.get('DATABASE_URL'), 'Requires a new kb_it_* database')
class NewKbCrossIntegration(unittest.TestCase):
    setUpClass = classmethod(integration.PublishedTestApiIntegration.setUpClass.__func__)
    setUp = integration.PublishedTestApiIntegration.setUp
    _rollback_and_close = integration.PublishedTestApiIntegration._rollback_and_close
    row = integration.PublishedTestApiIntegration.row
    api = integration.PublishedTestApiIntegration.api
    seed = integration.PublishedTestApiIntegration.seed
    call = integration.PublishedTestApiIntegration.call

    def fixtures(self):
        self.seed()
        uid = self.users['admin'][0]
        sid = self.row('INSERT INTO spaces(space_key,name,owner_id) VALUES(%s,%s,%s) RETURNING id',
                       ('cross_' + secrets.token_hex(5), 'Cross regression', uid))[0]
        pdf = self.row('''INSERT INTO pdf_uploads(uploaded_by,filename,storage_name,byte_size,checksum_sha256)
            VALUES(%s,'fixture.pdf',%s,12,%s) RETURNING id''',
                       (uid, secrets.token_hex(16) + '.pdf', 'a' * 64))[0]
        video = self.row('''INSERT INTO video_uploads(uploaded_by,filename,storage_name,media_type,byte_size)
            VALUES(%s,'fixture.mp4',%s,'video/mp4',12) RETURNING id''',
                         (uid, secrets.token_hex(16) + '.mp4'))[0]
        html = f'<div data-pdf-id="{pdf}"></div><video src="/api/videos/{video}" controls></video>'
        return sid, pdf, video, html

    def create(self, sid, html, **extra):
        result, _ = self.call('admin', 'POST', '/api/pages', space_id=str(sid),
            title='PDF and video', content=html, competency_id=str(self.comps[0]), **extra)
        return result['id']

    def test_create_update_restore_preserve_pdf_video_and_competency(self):
        sid, pdf, video, html = self.fixtures()
        pid = self.create(sid, html)
        rid = self.row('SELECT id FROM page_revisions WHERE page_id=%s AND version=1', (pid,))[0]
        for table, mid in [('pdf_uploads', pdf), ('video_uploads', video)]:
            self.assertEqual(str(self.row(f'SELECT page_id FROM {table} WHERE id=%s', (mid,))[0]), pid)
        self.call('admin', 'PUT', '/api/pages/' + pid, content='<p>Changed</p>', competency_id=None)
        self.call('admin', 'POST', f'/api/pages/{pid}/restore/{rid}')
        content, comp = self.row('SELECT content,competency_id FROM page_revisions WHERE page_id=%s AND version=3', (pid,))
        self.assertEqual(str(comp), str(self.comps[0]))
        self.assertEqual(content['competency']['id'], str(self.comps[0]))
        self.assertIn(f'data-pdf-id="{pdf}"', content['html'])
        self.assertIn(f'/api/videos/{video}', content['html'])
        self.call('admin', 'PUT', '/api/pages/' + pid, content=html, competency_id=str(self.comps[0]))
        self.assertEqual(self.row('SELECT current_version FROM pages WHERE id=%s', (pid,))[0], 4)

    def test_foreign_pdf_rolls_back_page_revision_video_binding_and_audit(self):
        sid, pdf, video, html = self.fixtures()
        self.row('UPDATE pdf_uploads SET uploaded_by=%s WHERE id=%s RETURNING id',
                 (self.users['employee'][0], pdf))
        before = [self.row(f'SELECT count(*) FROM {t}')[0] for t in ('pages','page_revisions','audit_log')]
        self.call('admin', 'POST', '/api/pages', status='403 Forbidden',
                  space_id=str(sid), title='Must roll back', content=html, competency_id=str(self.comps[0]))
        after = [self.row(f'SELECT count(*) FROM {t}')[0] for t in ('pages','page_revisions','audit_log')]
        self.assertEqual(before, after)
        self.assertIsNone(self.row('SELECT page_id FROM video_uploads WHERE id=%s', (video,))[0])
        self.assertIsNone(self.row('SELECT page_id FROM pdf_uploads WHERE id=%s', (pdf,))[0])

    def test_pdf_only_submit_and_invalid_parent(self):
        sid, pdf, _, _ = self.fixtures()
        html = f'<div data-pdf-id="{pdf}"></div>'
        before = self.row('SELECT count(*) FROM pages')[0]
        self.call('admin', 'POST', '/api/pages', status='403 Forbidden',
                  space_id=str(sid), title='Invalid parent', content=html, parent_id='not-a-uuid')
        self.assertEqual(self.row('SELECT count(*) FROM pages')[0], before)
        pid = self.create(sid, html)
        submitted, _ = self.call('admin', 'POST', '/api/moderation/submit/' + pid)
        self.assertTrue(submitted['request_id'])
        self.assertEqual(self.row('SELECT status FROM pages WHERE id=%s', (pid,))[0], 'pending_review')
