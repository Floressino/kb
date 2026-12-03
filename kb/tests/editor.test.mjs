// Run: node --experimental-vm-modules --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

class Node {
  constructor(tag, attrs = {}) {
    this.tag = tag; this.children = []; this.events = {}; this.style = {};
    this.attrs = attrs; this.value = attrs.value || ''; this.disabled = attrs.disabled != null;
    for (const [key, value] of Object.entries(attrs)) {
      if (key.startsWith('on')) this.addEventListener(key.slice(2), value);
    }
  }
  append(...children) { this.children.push(...children.flat().filter(c => c != null && c !== false)); }
  replaceChildren(...children) { this.children = []; this.append(...children); }
  addEventListener(type, fn) { (this.events[type] ||= []).push(fn); }
  get options() { return this.children; }
  get textContent() { return this.children.map(c => c instanceof Node ? c.textContent : String(c)).join(''); }
  set textContent(value) { this.replaceChildren(value); }
}
const el = (tag, attrs, ...children) => { const node = new Node(tag, attrs); node.append(...children); return node; };
const all = (root, tag) => [root, ...root.children.filter(c => c instanceof Node).flatMap(c => all(c, tag))]
  .filter(n => !tag || n.tag === tag);
const button = (root, label) => all(root, 'button').find(n => n.textContent === label);
const fire = async (node, event = 'click') => {
  assert.ok(node);
  // Intentionally exercise handlers even for disabled controls: they must guard POST too.
  for (const fn of node.events[event] || []) await fn();
};

async function harness({ spaces = [], tree = [], existing = null, error = null, respond = null,
  content = '<p>Не потерять</p>',
  catalog = { categories: [], competencies: [{ id: 'comp', code: 'K1', name: 'Аналитика' }] } } = {}) {
  const calls = [], alerts = [], routes = [], editorPages = [];
  const main = el('div'), modal = el('div');
  const context = vm.createContext({
    location: { hash: '#/editor' }, alert: text => alerts.push(text), history: { back() {} },
    document: { getElementById: () => modal } });
  const state = { cache: {} };
  const modules = {
    '../app.js': { state, $, el, api, navigate: hash => routes.push(hash), loadTree: async () => {} },
    '../editor.js': { createEditor: (_html, pageId) => {
      editorPages.push(pageId);
      return { toolbar: el('div'), root: el('div'), getHTML: () => content };
    } },
    '../labels.js': { renderLabelsField: () => ({ node: el('div'), getLabels: () => [] }) }
  };
  function $(selector) { assert.equal(selector, '#main'); return main; }
  async function api(method, url, body) {
    calls.push({ method, url, body });
    if (method === 'GET' && url === '/api/admin/spaces') return spaces;
    if (method === 'GET' && url === '/api/tree') return tree;
    if (method === 'GET' && url === '/api/competencies/catalog') return typeof catalog === 'function' ? catalog() : catalog;
    if (method === 'GET' && url === '/api/article-types')
      return [{ id: 'type-1', name: 'Инструкция' }];
    if (respond) return respond(method, url, body);
    if (error) throw typeof error === 'string' ? new Error(error) : error;
    return method === 'PUT'
      ? { ok: true }
      : { id: 'created' };
  }
  const cache = new Map();
  async function load(spec) {
    if (!cache.has(spec)) {
      assert.ok(modules[spec], spec);
      const exports = modules[spec];
      const mod = new vm.SyntheticModule(Object.keys(exports), function () {
        for (const [key, value] of Object.entries(exports)) this.setExport(key, value);
      }, { context });
      await mod.link(() => {}); await mod.evaluate(); cache.set(spec, mod);
    }
    return cache.get(spec);
  }
  const source = await readFile(new URL('../static/js/views/editor.js', import.meta.url), 'utf8');
  const mod = new vm.SourceTextModule(source, { context, importModuleDynamically: load });
  await mod.link(load); await mod.evaluate();
  const root = await mod.namespace.renderEditor(existing);
  await fire(button(root, '⚙️ Настройки'));
  const [space, parent] = all(modal, 'select');
  return { root, space, parent, calls, alerts, routes, editorPages,
    competency: all(root, 'select').find(n => n.attrs.id === 'article-competency') };
}

test('new editor offers only explicitly writable spaces, preserves create then moderation', async () => {
  const h = await harness({ spaces: [
    { id: 'read', name: 'Чтение', can_create: false },
    { id: 'unknown', name: 'Без признака' },
    { id: 'edit', name: 'Редактор', can_create: true }
  ] });
  assert.deepEqual(h.space.children.map(n => n.value), ['edit']);
  assert.equal(h.space.value, 'edit');
  assert.equal(h.space.disabled, false);
  assert.equal(button(h.root, 'Сохранить').disabled, false);
  h.competency.value = 'comp';
  await fire(button(h.root, '📤 На модерацию'));
  const writes = h.calls.filter(c => c.method === 'POST');
  assert.deepEqual(writes.map(c => c.url), ['/api/pages', '/api/moderation/submit/created']);
  assert.equal(writes[0].body.space_id, 'edit');
  assert.equal(writes[0].body.parent_id, null);
  assert.equal(writes[0].body.competency_id, 'comp');
  assert.deepEqual(h.routes, ['#/page/created']);
});

test('empty or read-only spaces explain permissions, disable both actions and never POST', async () => {
  for (const spaces of [[], [{ id: 'read', name: 'Чтение', can_create: false }], [{ id: 'old', name: 'Без признака' }]]) {
    const h = await harness({ spaces });
    assert.match(h.root.textContent, /Нет пространств.*права редактора/);
    for (const label of ['Сохранить', '📤 На модерацию']) {
      assert.equal(button(h.root, label).disabled, true);
      await fire(button(h.root, label));
    }
    assert.equal(h.calls.filter(c => c.method !== 'GET').length, 0);
  }
});

test('changing space resets parent to root and replaces options before save', async () => {
  const h = await harness({ spaces: ['a', 'b'].map(id => ({ id, name: id, can_create: true })),
    tree: [{ id: 'pa', space_id: 'a', title: 'A' }, { id: 'pb', space_id: 'b', title: 'B' }] });
  assert.deepEqual(h.parent.children.map(n => n.value), ['', 'pa']);
  h.parent.value = 'pa'; h.space.value = 'b'; await fire(h.space, 'change');
  assert.equal(h.parent.value, '');
  assert.deepEqual(h.parent.children.map(n => n.value), ['', 'pb']);
  await fire(button(h.root, 'Сохранить'));
  const write = h.calls.find(c => c.method === 'POST');
  assert.equal(write.body.space_id, 'b'); assert.equal(write.body.parent_id, null);
});

test('existing article keeps its space fixed, excludes itself from parents and enforces can_edit', async () => {
  for (const can_edit of [true, false, undefined]) {
    const h = await harness({ spaces: [
      { id: 'a', name: 'A', can_create: true }, { id: 'b', name: 'B', can_create: true }],
      existing: { id: 'page', space_id: 'b', parent_id: 'parent', can_edit },
      tree: [{ id: 'page', space_id: 'b', title: 'Self' }, { id: 'parent', space_id: 'b', title: 'Parent' }] });
    assert.equal(h.space.disabled, true); assert.equal(h.space.value, 'b');
    assert.deepEqual(h.space.children.map(n => n.value), ['b']);
    assert.deepEqual(h.parent.children.map(n => n.value), ['', 'parent']);
    assert.equal(h.parent.value, 'parent');
    assert.equal(button(h.root, 'Сохранить').disabled, can_edit !== true);
    // Even a programmatic select change must not attempt a move.
    h.space.value = 'a';
    await fire(button(h.root, 'Сохранить'));
    const writes = h.calls.filter(c => c.method !== 'GET');
    if (can_edit === true) {
      assert.equal(writes.length, 1); assert.equal(writes[0].method, 'PUT');
      assert.equal(writes[0].body.space_id, 'b');
    } else {
      assert.equal(writes.length, 0); assert.match(h.root.textContent, /Нет прав на редактирование/);
    }
  }
});

test('revoked write permission is explained in Russian, leaves content open and never submits', async () => {
  for (const error of ['Space access denied', 'Page access denied']) {
    const h = await harness({ spaces: [{ id: 'a', name: 'A', can_create: true }], error });
    h.competency.value = 'comp';
    await fire(button(h.root, '📤 На модерацию'));
    assert.match(h.alerts[0], /Нет прав на сохранение.*Скопируйте введённый текст/);
    assert.doesNotMatch(h.alerts[0], /access denied/);
    assert.equal(h.calls.filter(c => c.method === 'POST').length, 1);
    assert.equal(h.calls.some(c => c.url.startsWith('/api/moderation/')), false);
    assert.deepEqual(h.routes, []);
  }
});

test('draft competency is optional, but moderation validates before creating or updating any article', async () => {
  const spaces = [{ id: 'a', name: 'A', can_create: true }];
  for (const existing of [null, { id: 'page', space_id: 'a', can_edit: true }]) {
    const h = await harness({ spaces, existing });
    assert.match(h.root.textContent, /Основная компетенция.*Не выбрана \(только черновик\)/);
    await fire(button(h.root, '📤 На модерацию'));
    assert.equal(h.calls.filter(c => c.method !== 'GET').length, 0);
    assert.match(h.alerts[0], /выберите активную основную компетенцию/);
    await fire(button(h.root, 'Сохранить'));
    assert.equal(h.calls.find(c => c.method !== 'GET').body.competency_id, null);
  }
});

test('inactive historical selection is readable, preserved on save and reload, but cannot go to moderation', async () => {
  const h = await harness({ spaces: [{ id: 'a', name: 'A' }], existing: { id: 'page', space_id: 'a', can_edit: true,
    competency_id: 'old-id', competency: { id: 'old-id', code: 'OLD', name: 'Историческая компетенция' } } });
  assert.equal(h.competency.value, 'old-id');
  assert.match(h.competency.textContent, /Историческая компетенция \(неактивна\)/);
  assert.doesNotMatch(h.competency.textContent, /old-id/);
  assert.equal(h.competency.children.at(-1).disabled, true);
  await fire(button(h.root, 'Обновить каталог компетенций'));
  assert.equal(h.competency.value, 'old-id');
  await fire(button(h.root, '📤 На модерацию'));
  assert.equal(h.calls.filter(c => c.method !== 'GET').length, 0);
  await fire(button(h.root, 'Сохранить'));
  assert.equal(h.calls.find(c => c.method === 'PUT').body.competency_id, 'old-id');
});

test('catalog reload does not silently erase a newly unavailable selection or permit invalid draft save', async () => {
  let active = true;
  const h = await harness({ spaces: [{ id: 'a', name: 'A', can_create: true }],
    catalog: () => ({ categories: [], competencies: active ? [{ id: 'comp', code: 'K1', name: 'Аналитика' }] : [] }) });
  h.competency.value = 'comp'; active = false;
  await fire(button(h.root, 'Обновить каталог компетенций'));
  assert.equal(h.competency.value, 'comp');
  assert.match(h.competency.textContent, /Аналитика \(неактивна\)/);
  await fire(button(h.root, 'Сохранить'));
  assert.equal(h.calls.filter(c => c.method !== 'GET').length, 0);
  h.competency.value = ''; await fire(button(h.root, 'Сохранить'));
  assert.equal(h.calls.find(c => c.method === 'POST').body.competency_id, null);
});

test('authoritative moderation competency conflict is localized without dropping the editor content', async () => {
  const h = await harness({ spaces: [{ id: 'a', name: 'A', can_create: true }],
    error: Object.assign(new Error('Article competency required'), { code: 'article_competency_required', status: 409 }) });
  h.competency.value = 'comp';
  await fire(button(h.root, '📤 На модерацию'));
  assert.match(h.alerts[0], /Для модерации выберите активную основную компетенцию/);
  assert.doesNotMatch(h.alerts[0], /Черновик сохранён/);
  assert.deepEqual(h.routes, []);
});

test('created draft survives moderation 409: changed competency updates the same article and bound video before retry', async () => {
  let attempts = 0;
  const content = '<p>Не потерять</p><video controls src="/api/videos/11111111-1111-4111-8111-111111111111"></video>';
  const h = await harness({ spaces: [{ id: 'a', name: 'A', can_create: true }, { id: 'b', name: 'B', can_create: true }],
    content, catalog: { categories: [], competencies: [
      { id: 'comp', code: 'K1', name: 'Аналитика' }, { id: 'new-comp', code: 'K2', name: 'Новая компетенция' }
    ] }, respond: (method, url) => {
      if (url.startsWith('/api/moderation/submit/')) {
        if (++attempts === 1) throw Object.assign(new Error('Article competency required'), { status: 409, code: 'article_competency_required' });
        return { ok: true };
      }
      assert.ok((method === 'POST' && url === '/api/pages') || (method === 'PUT' && url === '/api/pages/created'));
      return method === 'PUT'
        ? { ok: true }
        : { id: 'created' };
    } });
  h.competency.value = 'comp';
  await fire(button(h.root, '📤 На модерацию'));
  assert.match(h.alerts[0], /Черновик сохранён, но не отправлен на модерацию: Для модерации выберите активную/);
  assert.deepEqual(h.routes, []);
  assert.equal(h.space.disabled, true);
  assert.equal(button(h.root, 'Сохранить').disabled, false);
  assert.equal(button(h.root, '📤 На модерацию').disabled, false);
  h.competency.value = 'new-comp';
  // A created article cannot accidentally move spaces on retry, even programmatically.
  h.space.value = 'b';
  await fire(button(h.root, '📤 На модерацию'));
  const writes = h.calls.filter(c => c.method !== 'GET');
  assert.deepEqual(writes.map(c => [c.method, c.url]), [
    ['POST', '/api/pages'], ['POST', '/api/moderation/submit/created'],
    ['PUT', '/api/pages/created'], ['POST', '/api/moderation/submit/created']
  ]);
  assert.equal(writes[2].body.competency_id, 'new-comp');
  assert.equal(writes[2].body.space_id, 'a');
  assert.equal(writes[0].body.content, content);
  assert.equal(writes[2].body.content, content);
  assert.deepEqual(h.editorPages, [null], 'keep the mounted video editor; no identity setter exists in the current helper');
  assert.equal(h.alerts[1], 'Статья отправлена на модерацию!');
  assert.deepEqual(h.routes, ['#/page/created']);
});

test('Save after successful creation and failed moderation PUTs the existing draft without submitting again', async () => {
  const h = await harness({ spaces: [{ id: 'a', name: 'A', can_create: true }], respond: (method, url) => {
    if (url.startsWith('/api/moderation/submit/')) throw Object.assign(new Error('stale'), { status: 409 });
    return method === 'PUT'
      ? { ok: true }
      : { id: 'created' };
  } });
  h.competency.value = 'comp';
  await fire(button(h.root, '📤 На модерацию'));
  assert.match(h.alerts[0], /Черновик сохранён, но не отправлен на модерацию/);
  assert.deepEqual(h.routes, []);
  h.competency.value = '';
  await fire(button(h.root, 'Сохранить'));
  const writes = h.calls.filter(c => c.method !== 'GET');
  assert.deepEqual(writes.map(c => [c.method, c.url]), [
    ['POST', '/api/pages'], ['POST', '/api/moderation/submit/created'], ['PUT', '/api/pages/created']
  ]);
  assert.equal(writes[2].body.competency_id, null);
  assert.deepEqual(h.routes, ['#/page/created']);
});

test('save actions share a busy guard while the new article POST is pending', async () => {
  let finish;
  const gate = new Promise(resolve => { finish = resolve; });
  const h = await harness({ spaces: [{ id: 'a', name: 'A', can_create: true }], respond: () => gate });
  h.competency.value = 'comp';
  const saving = fire(button(h.root, 'Сохранить'));
  await fire(button(h.root, 'Сохранить'));
  await fire(button(h.root, '📤 На модерацию'));
  assert.equal(h.calls.filter(c => c.method !== 'GET').length, 1);
  finish({ id: 'created' });
  await saving;
  assert.deepEqual(h.routes, ['#/page/created']);
});


test('article update rejects unconfirmed server response', async () => {
  for (const response of [
    null,
    {},
    { id: 'page' },
    { ok: false },
    { error: 'Not Found', status: 404 }
  ]) {
    const h = await harness({
      spaces: [{ id: 'a', name: 'A', can_create: true }],
      existing: {
        id: 'page',
        space_id: 'a',
        can_edit: true
      },
      respond: () => response
    });

    h.competency.value = 'comp';

    await fire(button(h.root, '📤 На модерацию'));

    assert.equal(
      h.calls.filter(c => c.method === 'PUT').length,
      1
    );

    assert.equal(
      h.calls.some(c =>
        c.url.startsWith('/api/moderation/')
      ),
      false
    );

    assert.deepEqual(h.routes, []);

    assert.match(
      h.alerts[0],
      /Сервер не подтвердил сохранение статьи/
    );
  }
});

test('article creation rejects response without a valid article identity', async () => {
  for (const response of [
    null,
    {},
    { ok: true },
    { id: '' },
    { id: 123 },
    { error: 'Not Found', status: 404 }
  ]) {
    const h = await harness({
      spaces: [{ id: 'a', name: 'A', can_create: true }],
      respond: () => response
    });

    h.competency.value = 'comp';

    await fire(button(h.root, '📤 На модерацию'));

    assert.equal(
      h.calls.filter(c =>
        c.method === 'POST' &&
        c.url === '/api/pages'
      ).length,
      1
    );

    assert.equal(
      h.calls.some(c =>
        c.url.startsWith('/api/moderation/')
      ),
      false
    );

    assert.deepEqual(h.routes, []);

    assert.match(
      h.alerts[0],
      /Сервер не подтвердил создание статьи/
    );
  }
});
