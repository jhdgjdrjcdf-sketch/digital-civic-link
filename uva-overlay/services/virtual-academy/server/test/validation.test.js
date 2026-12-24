import test from 'node:test';
import assert from 'node:assert/strict';
import { createRateLimiter, validateChatMessage, validateMovement } from '../src/validation.js';

test('movement rejects NaN, Infinity and out-of-bounds coordinates', () => {
  assert.equal(validateMovement({ x: NaN, z: 0, yaw: 0 }).ok, false);
  assert.equal(validateMovement({ x: Infinity, z: 0, yaw: 0 }).ok, false);
  assert.equal(validateMovement({ x: 999, z: 0, yaw: 0 }).ok, false);
});

test('movement rejects invalid states and excessive speed', () => {
  assert.equal(validateMovement({ x: 0, z: 0, yaw: 0, state: 'fly' }).ok, false);
  assert.equal(validateMovement({ x: 10, z: 0, yaw: 0 }, { x: 0, z: 0, at: 1000 }, 1100).ok, false);
});

test('movement accepts bounded finite coordinates', () => {
  assert.deepEqual(validateMovement({ x: 1, z: -2, yaw: 0.5, state: 'walk' }).ok, true);
});

test('chat validates length and trims content', () => {
  assert.deepEqual(validateChatMessage('  hello  '), { ok: true, value: 'hello' });
  assert.equal(validateChatMessage('x'.repeat(501)).ok, false);
});

test('rate limiter enforces a sliding fixed window', () => {
  const allow = createRateLimiter({ limit: 2, windowMs: 1000 });
  assert.equal(allow('a', 100), true);
  assert.equal(allow('a', 101), true);
  assert.equal(allow('a', 102), false);
  assert.equal(allow('a', 1200), true);
});
