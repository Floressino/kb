import json
from .. import db, access, audit, article_competency, video_links, pdf_links, content as safe_content
from .. import pdf_import_binding
from ..utils import json_response
from .pages import _page, valid


def register(r):
    r.route('GET', '/api/pages/<pid>/history')(list_hist)
    r.route('POST', '/api/pages/<pid>/restore/<vid>')(restore)


def list_hist(req, pid):
    require_history_role(req.user)
    p = _page(pid)
    if not access.page(req.user, p):
        return json_response({'error': 'not found'}, '404 Not Found')
    rows = db.query('SELECT id,version,editor_id,created_at,content,competency_id FROM page_revisions WHERE page_id=%s ORDER BY version DESC', (pid,))
    return json_response([{**{k: row[k] for k in ('id', 'version', 'editor_id', 'created_at')},
                           **article_competency.project(row)} for row in rows])


def restore(req, pid, vid):
    access.csrf(req)
    require_history_role(req.user)
    if not valid(vid):
        return json_response({'error': 'not found'}, '404 Not Found')
    with db.transaction() as conn:
        p = _page(pid, conn, lock=True)
        if not access.page(req.user, p, write=True, conn=conn):
            raise PermissionError('Page access denied')
        v = db.query('SELECT * FROM page_revisions WHERE page_id=%s AND id=%s', (pid, vid), one=True, conn=conn)
        if not v:
            return json_response({'error': 'not found'}, '404 Not Found')
        number = p['current_version'] + 1
        db.execute("UPDATE pages SET title=%s,current_version=%s,status='draft',updated_by=%s,updated_at=now() WHERE id=%s",
                   (v['title'], number, req.user['user_id'], pid), conn)
        content = dict(v['content'])
        content['html'] = safe_content.clean(content.get('html', ''))
        db.execute('INSERT INTO page_revisions(page_id,version,title,content,editor_id,competency_id,article_type_id) VALUES(%s,%s,%s,%s::jsonb,%s,%s,%s)',
                   (pid, number, v['title'], json.dumps(content), req.user['user_id'], v.get('competency_id'), v.get('article_type_id')), conn)
        video_links.bind_page_videos(conn, pid, req.user['user_id'], content['html'])
        pdf_import_binding.bind_page_imports(
            conn,
            req.user,
            pid,
            str(p['space_id']),
            content['html'],
            {},
        )
        audit.log(req.user['user_id'], 'page.restore', 'page', pid, {'from': str(vid)}, conn)
    return json_response({'ok': True})


def require_history_role(user):
    if not user or not set(user['roles']) & {'admin', 'moderator', 'manager', 'eol', 'EOL', 'god'}:
        raise PermissionError('Page history role required')
