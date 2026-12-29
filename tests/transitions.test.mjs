import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmergencyTransitions } from '../assets/transitions.js?v=20261228n';

test('resolved emergencies stay pinned through redraws and return once on refresh', () => {
  const transitions = createEmergencyTransitions();
  transitions.update(['1'], ['1', '2']);
  const resolved = transitions.update([], ['1', '2']);
  assert.deepEqual(resolved.resolved, ['1']);
  assert.equal(resolved.pinned.has('1'), true);
  assert.equal(transitions.update([], ['1', '2']).pinned.has('1'), true);
  const refreshed = transitions.update([], ['1', '2'], true);
  assert.equal(refreshed.pinned.has('1'), false);
  assert.equal(refreshed.animate, true);
  assert.equal(transitions.update([], ['1', '2'], true).animate, false);
});

test('newly resolved on refresh waits for the next refresh; renewed emergencies do not animate', () => {
  const transitions = createEmergencyTransitions();
  transitions.update(['1'], ['1', '2']);
  const resolved = transitions.update([], ['1', '2'], true);
  assert.deepEqual(resolved.resolved, ['1']);
  assert.equal(resolved.pinned.has('1'), true);
  const returned = transitions.update(['1'], ['1', '2'], true);
  assert.equal(returned.animate, false);
  assert.equal(returned.pinned.has('1'), true);
  transitions.update([], ['1', '2']);
  const expired = transitions.update([], ['2'], true);
  assert.equal(expired.animate, false);
  assert.deepEqual(expired.resolved, []);
});

test('an emergency leaving the eligible list is neither resolved nor kept pinned', () => {
  const transitions = createEmergencyTransitions();
  transitions.update(['1'], ['1']);
  const started = transitions.update([], []);
  assert.deepEqual(started.resolved, []);
  assert.equal(started.pinned.has('1'), false);
  assert.equal(transitions.update([], ['1']).pinned.has('1'), false);
});
