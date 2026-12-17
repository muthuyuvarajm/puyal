// ============================================================================
// PUYAL — Dashboard Header Offline Sync & Pending Incident Queue Banner
// Pure state computation + accessible HTML rendering + DOM controller
// ============================================================================
(function (global) {
  'use strict';

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function summarizeOfflineOutbox(outbox) {
    const list = Array.isArray(outbox) ? outbox.filter(Boolean) : [];
    let pendingIncidents = 0;
    let pendingUpdates = 0;
    let pendingSos = 0;

    const items = list.map((entry, idx) => {
      const type = String(entry.type || 'UNKNOWN');
      const payload = entry.payload && typeof entry.payload === 'object' ? entry.payload : {};
      const createdAt = Number(entry.createdAt) || Date.now();

      if (type === 'CREATE_INCIDENT') {
        pendingIncidents++;
        return {
          queueId: String(entry.queueId || `inc_${idx}`),
          type,
          kind: 'incident',
          typeLabel: 'Incident Report',
          title: String(payload.title || payload.description || 'Queued Emergency Incident'),
          category: String(payload.category || 'Emergency'),
          severity: String(payload.severity || 'Medium'),
          createdAt
        };
      }

      if (type === 'UPDATE_INCIDENT') {
        pendingUpdates++;
        return {
          queueId: String(entry.queueId || `upd_${idx}`),
          type,
          kind: 'update',
          typeLabel: 'Status Update',
          title: `Incident #${String(payload.id || '—')} → ${String(payload.status || 'Updated')}`,
          category: 'Dispatch',
          severity: 'Info',
          createdAt
        };
      }

      if (type === 'CREATE_SOS' || type === 'RESOLVE_SOS') {
        pendingSos++;
        return {
          queueId: String(entry.queueId || `sos_${idx}`),
          type,
          kind: 'sos',
          typeLabel: type === 'RESOLVE_SOS' ? 'SOS Resolution' : 'SOS Beacon',
          title: type === 'RESOLVE_SOS'
            ? `Resolve SOS #${String(payload.id || '—')}`
            : `Live SOS Alert (${String(payload.email || 'Civilian')})`,
          category: 'SOS',
          severity: 'Critical',
          createdAt
        };
      }

      return {
        queueId: String(entry.queueId || `op_${idx}`),
        type,
        kind: 'other',
        typeLabel: 'Queued Action',
        title: String(payload.title || type),
        category: 'Sync',
        severity: 'Info',
        createdAt
      };
    });

    return {
      totalQueued: list.length,
      pendingIncidents,
      pendingUpdates,
      pendingSos,
      items
    };
  }

  function formatQueuePhrase(stats) {
    const inc = stats.pendingIncidents;
    const other = stats.totalQueued - inc;
    const incPart = `${inc} pending incident upload${inc === 1 ? '' : 's'}`;
    if (other > 0) {
      return `${incPart} (+${other} SOS/status update${other === 1 ? '' : 's'})`;
    }
    return incPart;
  }

  function computeBannerState(input = {}) {
    const online = input.online !== false;
    const stats = summarizeOfflineOutbox(input.outbox);
    const syncState = input.syncState && typeof input.syncState === 'object' ? input.syncState : {};
    const syncPhase = String(syncState.state || 'idle');
    const syncedCount = Number(syncState.syncedCount || 0) || 0;
    const remaining = Number(syncState.remaining || 0) || 0;
    const total = Number(syncState.total || 0) || 0;

    if (online && syncPhase === 'pushing' && (stats.totalQueued > 0 || remaining > 0)) {
      const activeCount = Math.max(stats.totalQueued, remaining);
      return {
        mode: 'syncing',
        themeClass: 'sync-theme-syncing',
        online: true,
        badgeText: 'SYNCING QUEUE',
        headline: `Uploading ${activeCount} queued record${activeCount === 1 ? '' : 's'}…`,
        detail: total > 0
          ? `Progress: ${syncedCount} of ${total} uploaded to server`
          : 'Pushing locally stored reports to command server',
        queueChipText: `${activeCount} uploading`,
        canSyncNow: false,
        stats
      };
    }

    if (!online) {
      if (stats.totalQueued > 0) {
        return {
          mode: 'offline-queued',
          themeClass: 'sync-theme-offline-queued',
          online: false,
          badgeText: 'OFFLINE · QUEUE ACTIVE',
          headline: `No internet — ${formatQueuePhrase(stats)} waiting to upload`,
          detail: 'Saved safely on this device and queued for automatic upload once online.',
          queueChipText: `${stats.totalQueued} queued`,
          canSyncNow: false,
          stats
        };
      }
      return {
        mode: 'offline-idle',
        themeClass: 'sync-theme-offline',
        online: false,
        badgeText: 'OFFLINE MODE',
        headline: 'Network disconnected — offline incident queue standing by',
        detail: 'New incident reports and SOS alerts save locally and auto-upload when connection returns.',
        queueChipText: '0 queued uploads',
        canSyncNow: false,
        stats
      };
    }

    if (stats.totalQueued > 0) {
      return {
        mode: 'online-pending',
        themeClass: 'sync-theme-online-pending',
        online: true,
        badgeText: 'ONLINE · UPLOAD PENDING',
        headline: `Connected — ${formatQueuePhrase(stats)} ready to upload`,
        detail: 'Click Sync Now to push queued offline incidents immediately.',
        queueChipText: `${stats.totalQueued} queued`,
        canSyncNow: true,
        stats
      };
    }

    if (syncPhase === 'completed' && syncedCount > 0) {
      return {
        mode: 'just-synced',
        themeClass: 'sync-theme-synced',
        online: true,
        badgeText: 'ONLINE · SYNC COMPLETE',
        headline: `Uploaded ${syncedCount} offline record${syncedCount === 1 ? '' : 's'} successfully`,
        detail: 'All queued incident uploads are now synced with PUYAL Command.',
        queueChipText: '0 pending uploads',
        canSyncNow: false,
        stats
      };
    }

    return {
      mode: 'online-synced',
      themeClass: 'sync-theme-online',
      online: true,
      badgeText: 'ONLINE · LIVE SYNC',
      headline: 'Network connected — all incident uploads synced',
      detail: 'Real-time connectivity active with automatic offline fallback protection.',
      queueChipText: '0 pending uploads',
      canSyncNow: false,
      stats
    };
  }

  function formatItemTime(ts) {
    try {
      return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      return 'Queued';
    }
  }

  function renderQueueItemsHtml(items, online, isSyncing) {
    if (!Array.isArray(items) || items.length === 0) {
      return '<div class="sync-queue-empty">No pending incident uploads in the local offline queue.</div>';
    }
    return items.map((item) => {
      const icon = item.kind === 'sos' ? '🚨' : item.kind === 'update' ? '🔄' : '📝';
      const sevClass = `sev-${String(item.severity || 'medium').toLowerCase().replace(/[^a-z0-9]/g, '')}`;
      const stateLabel = isSyncing ? 'Uploading…' : online ? 'Ready to Upload' : 'Queued Offline';
      return `
        <div class="sync-queue-item" data-queue-id="${escapeHtml(item.queueId)}">
          <div class="sync-queue-item-main">
            <span class="sync-queue-item-icon" aria-hidden="true">${icon}</span>
            <div class="sync-queue-item-copy">
              <div class="sync-queue-item-title">${escapeHtml(item.title)}</div>
              <div class="sync-queue-item-meta">
                <span>${escapeHtml(item.typeLabel)}</span>
                <span>&bull;</span>
                <span>${escapeHtml(item.category)}</span>
                <span>&bull;</span>
                <span class="sync-queue-sev ${sevClass}">${escapeHtml(item.severity)}</span>
                <span>&bull;</span>
                <span>Captured ${escapeHtml(formatItemTime(item.createdAt))}</span>
              </div>
            </div>
          </div>
          <span class="sync-queue-item-state ${isSyncing ? 'is-uploading' : online ? 'is-ready' : 'is-waiting'}">${escapeHtml(stateLabel)}</span>
        </div>
      `;
    }).join('');
  }

  function renderDashboardSyncBannerHtml(bannerState, options = {}) {
    const state = bannerState || computeBannerState({});
    const expanded = Boolean(options.expanded) && state.stats.totalQueued > 0;
    const hasItems = state.stats.totalQueued > 0;
    const isSyncing = state.mode === 'syncing';

    const statusIcon = isSyncing
      ? `<span class="sync-banner-spinner" aria-hidden="true">
           <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
             <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path>
             <path d="M3 3v5h5"></path>
             <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"></path>
             <path d="M16 16h5v5"></path>
           </svg>
         </span>`
      : '<span class="sync-banner-dot" aria-hidden="true"></span>';

    const syncNowBtnHtml = state.canSyncNow
      ? `<button type="button" id="dashboard-sync-now-btn" class="sync-banner-action-btn sync-action-primary">🔄 Sync Now</button>`
      : '';

    const viewQueueBtnHtml = hasItems
      ? `<button type="button" id="dashboard-queue-toggle-btn" class="sync-banner-action-btn sync-action-ghost" aria-expanded="${expanded ? 'true' : 'false'}" aria-controls="dashboard-sync-queue-drawer">
           ${expanded ? '▲ Hide Queue' : `📋 View Queue (${state.stats.totalQueued})`}
         </button>`
      : '';

    return `
      <div class="dashboard-sync-banner-shell ${state.themeClass}" data-sync-mode="${escapeHtml(state.mode)}" data-online="${state.online ? 'true' : 'false'}" data-pending-incidents="${state.stats.pendingIncidents}" data-total-queued="${state.stats.totalQueued}">
        <div class="dashboard-sync-banner-inner">
          <div class="dashboard-sync-left">
            <span class="sync-banner-pill">
              ${statusIcon}
              <span>${escapeHtml(state.badgeText)}</span>
            </span>
            <div class="sync-banner-copy">
              <strong class="sync-banner-headline">${escapeHtml(state.headline)}</strong>
              <span class="sync-banner-detail">${escapeHtml(state.detail)}</span>
            </div>
          </div>
          <div class="dashboard-sync-right">
            <span class="sync-queue-counter ${hasItems ? 'has-items' : ''}" id="dashboard-sync-queue-count" title="Pending offline incident uploads &amp; sync actions">
              📤 ${escapeHtml(state.queueChipText)}
            </span>
            ${viewQueueBtnHtml}
            ${syncNowBtnHtml}
          </div>
        </div>
        ${hasItems ? `
          <div id="dashboard-sync-queue-drawer" class="dashboard-sync-queue-drawer${expanded ? '' : ' hidden'}" role="region" aria-label="Pending Offline Upload Queue">
            <div class="sync-queue-drawer-head">
              <span>Pending Offline Upload Queue (${state.stats.pendingIncidents} incident${state.stats.pendingIncidents === 1 ? '' : 's'}, ${state.stats.totalQueued} total)</span>
              <span>${state.online ? '🟢 Connection active' : '🟠 Waiting for network'}</span>
            </div>
            <div class="sync-queue-list">
              ${renderQueueItemsHtml(state.stats.items, state.online, isSyncing)}
            </div>
          </div>
        ` : ''}
      </div>
    `.trim();
  }

  let isQueueDrawerExpanded = false;

  function readOutboxFromStorageOrSync() {
    try {
      if (global.rapidSync && typeof global.rapidSync.getOfflineQueue === 'function') {
        return global.rapidSync.getOfflineQueue();
      }
    } catch (e) {}
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem('rapid_offline_outbox');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return parsed;
        }
      }
    } catch (e) {}
    return [];
  }

  function renderBannerToElement(target, syncState) {
    const host = typeof target === 'string'
      ? document.getElementById(target)
      : target || (typeof document !== 'undefined' ? document.getElementById('dashboard-offline-sync-banner') : null);
    if (!host) return null;

    const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
    const outbox = readOutboxFromStorageOrSync();
    const bannerState = computeBannerState({ online, outbox, syncState });
    if (bannerState.stats.totalQueued === 0) {
      isQueueDrawerExpanded = false;
    }

    host.innerHTML = renderDashboardSyncBannerHtml(bannerState, { expanded: isQueueDrawerExpanded });

    const toggleBtn = document.getElementById('dashboard-queue-toggle-btn');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        isQueueDrawerExpanded = !isQueueDrawerExpanded;
        renderBannerToElement(host, syncState);
      });
    }

    const syncNowBtn = document.getElementById('dashboard-sync-now-btn');
    if (syncNowBtn) {
      syncNowBtn.addEventListener('click', () => {
        if (global.rapidSync && typeof global.rapidSync.flushOfflineQueue === 'function') {
          global.rapidSync.flushOfflineQueue();
        }
      });
    }

    return bannerState;
  }

  const api = {
    summarizeOfflineOutbox,
    computeBannerState,
    renderDashboardSyncBannerHtml,
    renderBannerToElement
  };

  global.PuyalOfflineSyncBanner = api;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
