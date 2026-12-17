import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

function loadOfflineBannerModule() {
  const filePath = path.resolve(process.cwd(), 'puyal/js/offline-sync-banner.js');
  const code = fs.readFileSync(filePath, 'utf8');
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(code, sandbox);
  return sandbox.PuyalOfflineSyncBanner;
}

const banner = loadOfflineBannerModule();

test('summarizeOfflineOutbox counts incidents, updates, and SOS items accurately', () => {
  const outbox = [
    {
      queueId: 'q_1',
      type: 'CREATE_INCIDENT',
      createdAt: 1730000000000,
      payload: { title: 'Bridge Flooded', category: 'Flood', severity: 'Critical' }
    },
    {
      queueId: 'q_2',
      type: 'CREATE_INCIDENT',
      createdAt: 1730000010000,
      payload: { title: 'Power Line Down', category: 'Other', severity: 'High' }
    },
    {
      queueId: 'q_3',
      type: 'CREATE_SOS',
      createdAt: 1730000020000,
      payload: { email: 'user@puyal.org' }
    },
    {
      queueId: 'q_4',
      type: 'UPDATE_INCIDENT',
      createdAt: 1730000030000,
      payload: { id: 42, status: 'Dispatched' }
    }
  ];

  const stats = banner.summarizeOfflineOutbox(outbox);
  assert.equal(stats.totalQueued, 4);
  assert.equal(stats.pendingIncidents, 2);
  assert.equal(stats.pendingSos, 1);
  assert.equal(stats.pendingUpdates, 1);
  assert.equal(stats.items.length, 4);
  assert.equal(stats.items[0].title, 'Bridge Flooded');
});

test('computeBannerState transitions cleanly across online, offline-idle, offline-queued, online-pending, syncing, and just-synced states', () => {
  const onlineSynced = banner.computeBannerState({ online: true, outbox: [] });
  assert.equal(onlineSynced.mode, 'online-synced');
  assert.equal(onlineSynced.canSyncNow, false);
  assert.equal(onlineSynced.queueChipText, '0 pending uploads');

  const offlineIdle = banner.computeBannerState({ online: false, outbox: [] });
  assert.equal(offlineIdle.mode, 'offline-idle');
  assert.equal(offlineIdle.badgeText, 'OFFLINE MODE');

  const sampleOutbox = [
    { queueId: 'q_1', type: 'CREATE_INCIDENT', createdAt: 1730000000000, payload: { title: 'Transformer Fire', category: 'Fire', severity: 'Critical' } }
  ];

  const offlineQueued = banner.computeBannerState({ online: false, outbox: sampleOutbox });
  assert.equal(offlineQueued.mode, 'offline-queued');
  assert.ok(offlineQueued.headline.includes('1 pending incident upload'));
  assert.equal(offlineQueued.canSyncNow, false);

  const onlinePending = banner.computeBannerState({ online: true, outbox: sampleOutbox });
  assert.equal(onlinePending.mode, 'online-pending');
  assert.equal(onlinePending.canSyncNow, true);

  const syncing = banner.computeBannerState({
    online: true,
    outbox: sampleOutbox,
    syncState: { state: 'pushing', remaining: 1, total: 2, syncedCount: 1 }
  });
  assert.equal(syncing.mode, 'syncing');
  assert.equal(syncing.canSyncNow, false);

  const justSynced = banner.computeBannerState({
    online: true,
    outbox: [],
    syncState: { state: 'completed', remaining: 0, total: 2, syncedCount: 2 }
  });
  assert.equal(justSynced.mode, 'just-synced');
  assert.ok(justSynced.headline.includes('Uploaded 2 offline records'));
});

test('renderDashboardSyncBannerHtml escapes XSS in queued incident titles and renders queue controls', () => {
  const state = banner.computeBannerState({
    online: true,
    outbox: [
      {
        queueId: 'q_xss',
        type: 'CREATE_INCIDENT',
        createdAt: 1730000000000,
        payload: { title: '<script>alert(1)</script>Flood', category: 'Flood', severity: 'High' }
      }
    ]
  });

  const html = banner.renderDashboardSyncBannerHtml(state, { expanded: true });
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;Flood'));
  assert.ok(html.includes('id="dashboard-sync-now-btn"'));
  assert.ok(html.includes('id="dashboard-queue-toggle-btn"'));
  assert.ok(html.includes('aria-expanded="true"'));
});
