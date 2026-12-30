import test from 'node:test';
import assert from 'node:assert/strict';
import { createFeatureHost } from '../js/features/host.js';

test('feature startup is scoped, idempotent, and recoverable after dispose', () => {
  const log = [], events = new EventTarget();
  const entry = (id, phase) => ({ id, phase, mount({ name }, signal) {
    log.push(name + ':' + id);
    events.addEventListener('tick', () => log.push(id), { signal });
    return () => log.push('stop:' + id);
  } });
  const host = createFeatureHost([entry('first','editor'), entry('second','preview')], assert.fail);
  host.mount('editor', { name: 'nav' });
  host.mount('editor', { name: 'again' });
  host.mount('preview', { name: 'ready' });
  events.dispatchEvent(new Event('tick'));
  host.dispose();
  host.dispose();
  events.dispatchEvent(new Event('tick'));
  assert.deepEqual(log, ['nav:first', 'ready:second', 'first', 'second', 'stop:second', 'stop:first']);
  host.mount('preview', { name: 'reload' });
  assert.equal(log.at(-1), 'reload:second');
  host.dispose();
});

test('reject duplicate IDs and isolate failing feature mounts and cleanup', () => {
  const errors = [];
  let aborted = false, ready = false;
  const first = { id: 'bad', phase: 'editor', mount(ctx, signal) {
    signal.addEventListener('abort', () => { aborted = true; });
    throw Error('load');
  } };
  assert.throws(() => createFeatureHost([first, first], assert.fail), /duplicate/);
  const host = createFeatureHost([first, { id: 'next', phase: 'editor', mount() {
    ready = true;
    return () => { throw Error('cleanup'); };
  } }], (id, e) => errors.push([id, e.message]));
  host.mount('editor', {});
  assert.ok(aborted && ready);
  host.dispose();
  assert.deepEqual(errors, [['bad','load'],['next','cleanup']]);
});
