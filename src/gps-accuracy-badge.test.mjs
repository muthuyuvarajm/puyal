import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

function loadGpsAccuracyModule() {
  const filePath = path.resolve(process.cwd(), 'puyal/js/gps-accuracy-badge.js');
  const code = fs.readFileSync(filePath, 'utf8');
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(code, sandbox);
  return sandbox.PuyalGpsAccuracy;
}

const gps = loadGpsAccuracyModule();

test('computeGpsAccuracyScore handles pending/invalid accuracy values', () => {
  for (const val of [null, undefined, '', NaN, 0, -5]) {
    const res = gps.computeGpsAccuracyScore(val);
    assert.equal(res.level, 'pending');
    assert.equal(res.label, 'Acquiring');
    assert.equal(res.bars, 0);
    assert.equal(res.score, 0);
    assert.equal(res.metersText, 'Locking…');
  }
});

test('computeGpsAccuracyScore classifies pinpoint, high, moderate, and low tiers accurately', () => {
  const pinpoint = gps.computeGpsAccuracyScore(5);
  assert.equal(pinpoint.level, 'pinpoint');
  assert.equal(pinpoint.label, 'Pinpoint');
  assert.equal(pinpoint.bars, 4);
  assert.equal(pinpoint.metersText, '±5m');
  assert.ok(pinpoint.score >= 94 && pinpoint.score <= 99);

  const high = gps.computeGpsAccuracyScore(18.4);
  assert.equal(high.level, 'high');
  assert.equal(high.label, 'High');
  assert.equal(high.bars, 3);
  assert.equal(high.metersText, '±18.4m');
  assert.ok(high.score >= 82 && high.score <= 93);

  const moderate = gps.computeGpsAccuracyScore(50);
  assert.equal(moderate.level, 'moderate');
  assert.equal(moderate.label, 'Moderate');
  assert.equal(moderate.bars, 2);
  assert.equal(moderate.metersText, '±50m');
  assert.ok(moderate.score >= 58 && moderate.score <= 81);

  const low = gps.computeGpsAccuracyScore(185);
  assert.equal(low.level, 'low');
  assert.equal(low.label, 'Low');
  assert.equal(low.bars, 1);
  assert.equal(low.metersText, '±185m');
  assert.ok(low.score >= 20 && low.score <= 57);

  const kmScale = gps.computeGpsAccuracyScore(1450);
  assert.equal(kmScale.level, 'low');
  assert.equal(kmScale.metersText, '±1.5km');
});

test('renderGpsAccuracyBadgeHtml produces accessible signal bars, theme classes, and meter', () => {
  const fullLight = gps.renderGpsAccuracyBadgeHtml(6, { theme: 'light' });
  assert.ok(fullLight.includes('role="status"'));
  assert.ok(fullLight.includes('gps-acc-pinpoint'));
  assert.ok(fullLight.includes('gps-acc-theme-light'));
  assert.ok(fullLight.includes('gps-sig-bars'));
  assert.ok(fullLight.includes('gps-acc-meter'));
  assert.ok(fullLight.includes('±6m'));

  const compactDark = gps.renderGpsAccuracyBadgeHtml(62, { theme: 'dark', compact: true });
  assert.ok(compactDark.includes('gps-acc-moderate'));
  assert.ok(compactDark.includes('gps-acc-theme-dark'));
  assert.ok(compactDark.includes('gps-acc-compact'));
  assert.ok(!compactDark.includes('gps-acc-meter"'));
});
