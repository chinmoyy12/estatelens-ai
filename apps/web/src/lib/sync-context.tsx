import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { LiveFxRates } from '@estatelens/shared-types';
import { API_BASE_URL, apiClient, isGitHubPagesStaticMode } from './client';

export type SyncStatus = 'connecting' | 'live' | 'reconnecting';

interface SyncContextValue {
  syncStatus: SyncStatus;
  lastEvent: string;
  lastSyncedAt: string | null;
  fxRates: LiveFxRates | null;
  syncingOnline: boolean;
  triggerLiveSync: () => Promise<void>;
}

const SyncContext = createContext<SyncContextValue | undefined>(undefined);

export function RealtimeSyncProvider({ children }: { children: React.ReactNode }) {
  const qc = useQueryClient();
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('connecting');
  const [lastEvent, setLastEvent] = useState<string>('Initializing live sync');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [fxRates, setFxRates] = useState<LiveFxRates | null>(null);
  const [syncingOnline, setSyncingOnline] = useState(false);

  const invalidateAllForEvent = useCallback(
    (evtName: string) => {
      setLastEvent(evtName);
      setLastSyncedAt(new Date().toLocaleTimeString());
      if (evtName === 'prediction.created') {
        void qc.invalidateQueries({ queryKey: ['analytics-overview'] });
        void qc.invalidateQueries({ queryKey: ['prediction-history'] });
      } else if (evtName === 'property.saved' || evtName === 'property.deleted') {
        void qc.invalidateQueries({ queryKey: ['saved-properties'] });
        void qc.invalidateQueries({ queryKey: ['analytics-overview'] });
      } else if (evtName === 'portfolio.updated') {
        void qc.invalidateQueries({ queryKey: ['portfolios'] });
      } else if (evtName === 'review.updated') {
        void qc.invalidateQueries({ queryKey: ['gov-reviews'] });
      } else if (evtName === 'fx.refreshed' || evtName === 'dataset.synced') {
        void qc.invalidateQueries({ queryKey: ['analytics-overview'] });
        void qc.invalidateQueries({ queryKey: ['analytics-cities'] });
        void qc.invalidateQueries({ queryKey: ['analytics-markets'] });
        void qc.invalidateQueries({ queryKey: ['analytics-trends-global'] });
        void qc.invalidateQueries({ queryKey: ['data-quality'] });
        void qc.invalidateQueries({ queryKey: ['data-sources'] });
        void qc.invalidateQueries({ queryKey: ['data-status'] });
        void qc.invalidateQueries({ queryKey: ['obs-parquet'] });
      }
      void apiClient.getFxRates(false).then(setFxRates).catch(() => undefined);
    },
    [qc],
  );

  const triggerLiveSync = useCallback(async () => {
    setSyncingOnline(true);
    try {
      const res = await apiClient.syncOnlineData();
      if (res?.fx_rates) {
        setFxRates(res.fx_rates as LiveFxRates);
      }
      invalidateAllForEvent('dataset.synced');
    } finally {
      setSyncingOnline(false);
    }
  }, [invalidateAllForEvent]);

  useEffect(() => {
    void apiClient.getFxRates(false).then(setFxRates).catch(() => undefined);

    const interval = window.setInterval(() => {
      void apiClient.getFxRates(false).then(setFxRates).catch(() => undefined);
      void qc.invalidateQueries({ queryKey: ['analytics-overview'] });
    }, 60_000);

    let es: EventSource | null = null;
    if (isGitHubPagesStaticMode()) {
      setSyncStatus('live');
      setLastEvent('GitHub Pages Live FX + Snapshot');
      setLastSyncedAt(new Date().toLocaleTimeString());
    } else if (typeof EventSource !== 'undefined') {
      es = new EventSource(`${API_BASE_URL}/events/stream`);
      es.addEventListener('sync.connected', () => {
        setSyncStatus('live');
        setLastEvent('Real-time sync connected');
        setLastSyncedAt(new Date().toLocaleTimeString());
      });

      const events = [
        'prediction.created',
        'property.saved',
        'property.deleted',
        'portfolio.updated',
        'preferences.updated',
        'dataset.synced',
        'fx.refreshed',
        'review.updated',
      ];
      events.forEach((evtName) => {
        es?.addEventListener(evtName, () => invalidateAllForEvent(evtName));
      });

      es.onerror = () => {
        setSyncStatus('reconnecting');
      };
    }

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel('estatelens-realtime-sync');
      bc.onmessage = (msg) => {
        if (msg?.data?.event) {
          invalidateAllForEvent(String(msg.data.event));
        }
      };
    }

    return () => {
      window.clearInterval(interval);
      es?.close();
      bc?.close();
    };
  }, [invalidateAllForEvent, qc]);

  return (
    <SyncContext.Provider
      value={{
        syncStatus,
        lastEvent,
        lastSyncedAt,
        fxRates,
        syncingOnline,
        triggerLiveSync,
      }}
    >
      {children}
    </SyncContext.Provider>
  );
}

export function useRealtimeSync(): SyncContextValue {
  const ctx = useContext(SyncContext);
  if (!ctx) throw new Error('useRealtimeSync must be used within RealtimeSyncProvider');
  return ctx;
}
