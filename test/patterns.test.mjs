import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Script } from 'node:vm';

const source = readFileSync(new URL('../src/picking.js', import.meta.url), 'utf8');
const { copyPicking, validPicking, commonPicking, samePicking, pickingOrder } = new Script(
  source + '\n({ copyPicking, validPicking, commonPicking, samePicking, pickingOrder })'
).runInNewContext();

const pattern = () => ({ name: 'Alternating bass', style: 'custom', order: [5, 3, 4, 2, 5, 1, 4, 2] });

test('each step owns an independent copy of a named pattern', () => {
  const original = pattern();
  const first = copyPicking(original);
  const second = copyPicking(original);
  original.order[0] = 6;
  first.order.push(1);
  assert.equal(samePicking(first, second), false);
  assert.equal(samePicking(second, pattern()), true);
  const saved = JSON.parse(JSON.stringify(second));
  assert.deepEqual(saved, pattern());
  assert.equal(validPicking(saved, true), true);
  assert.deepEqual(pickingOrder([], [], 'custom', saved.order), saved.order);
});

test('the same name can refer to different saved versions of the order', () => {
  const fallback = { style: 'strum', order: [] };
  const first = pattern();
  const second = copyPicking(first);
  const steps = [{ picking: first }, { picking: second }];
  assert.equal(commonPicking(steps, fallback), first);
  second.order.reverse();
  assert.equal(commonPicking(steps, fallback), null);
  assert.equal(commonPicking([{ picking: { ...first, name: 'Mixed' } }], fallback).name, 'Mixed');
  assert.equal(commonPicking([{}, {}], fallback), fallback);
});

test('saved orders retain duplicates, allow earlier unnamed patterns, and keep names separate from presets', () => {
  assert.equal(validPicking({ style: 'custom', order: [6, 5, 5, 1] }), true);
  assert.equal(validPicking({ style: 'down', order: [] }), true);
  assert.equal(validPicking({ ...pattern(), name: 'Travis picking' }), true);
  for (const bad of [
    { name: ' ' },
    { name: 'x'.repeat(65) },
    { name: 123 },
    { style: 'travis' },
    { style: 'saved:custom' },
    { order: [] },
    { order: [0, 1] },
    { order: [6, 7] },
    { order: [2.5] }
  ]) {
    assert.equal(validPicking({ ...pattern(), ...bad }), false);
  }
});
