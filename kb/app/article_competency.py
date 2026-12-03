"""Revision-local article competency and immutable catalog display snapshot."""
import uuid

from . import db


def _id(value):
    try:
        return str(uuid.UUID(str(value)))
    except (ValueError, TypeError, AttributeError):
        return None


def project(revision):
    revision = revision or {}
    cid = _id(revision.get('competency_id'))
    content = revision.get('content')
    snapshot = content.get('competency') if isinstance(content, dict) else None
    if (not cid or not isinstance(snapshot, dict) or _id(snapshot.get('id')) != cid
            or any(not isinstance(snapshot.get(k), str) or not snapshot[k].strip()
                   for k in ('code', 'name'))):
        snapshot = None
    else:
        snapshot = {'id': cid, 'code': snapshot['code'], 'name': snapshot['name']}
    return {'competency_id': cid, 'competency': snapshot}


def active(cid, conn):
    return db.query('''SELECT c.id,c.code,c.name FROM competencies c
        JOIN competency_categories cc ON cc.id=c.category_id
        WHERE c.id=%s AND c.is_active AND cc.is_active''', (cid,), one=True, conn=conn)


def choose(data, previous=None, conn=None):
    old = project(previous)
    if 'competency_id' not in data:
        return old
    if data['competency_id'] is None:
        return {'competency_id': None, 'competency': None}
    cid = _id(data['competency_id'])
    if not cid:
        raise ValueError('Invalid article competency')
    # An unchanged selection must never replace a historical name/code.
    if cid == old['competency_id']:
        return old
    row = active(cid, conn)
    if not row:
        raise ValueError('Invalid or inactive article competency')
    return {'competency_id': cid,
            'competency': {'id': cid, 'code': row['code'], 'name': row['name']}}


def content(html, selection):
    result = {'html': html}
    if selection['competency'] is not None:
        result['competency'] = selection['competency']
    return result
