import { useEffect, useRef } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { SyncService } from './SyncService';
import { useAuthStore } from '@/features/auth/hooks/useAuthStore';

export function useSyncAutomation() {
  const isOnlineRef = useRef<boolean>(true);
  const syncTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    // Debounced sync function to prevent rapid overlapping calls
    const triggerSync = () => {
      const authState = useAuthStore.getState();
      if (!authState.user?.id || authState.isAnonymous) return;

      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current);
      }
      syncTimeoutRef.current = setTimeout(() => {
        SyncService.syncAll();
      }, 1000); // 1s debounce
    };

    // 1. AppState listener (Foreground/Background)
    const handleAppStateChange = (nextAppState: AppStateStatus) => {
      if (nextAppState === 'active') {
        if (__DEV__) console.log('[SyncAutomation] App became active. Triggering sync...');
        triggerSync();
      }
    };
    const appStateSub = AppState.addEventListener('change', handleAppStateChange);

    // 2. NetInfo listener (Network reconnects)
    const netInfoSub = NetInfo.addEventListener(state => {
      const isConnected = !!state.isConnected && !!state.isInternetReachable;
      
      // If we transition from offline to online
      if (isConnected && !isOnlineRef.current) {
        if (__DEV__) console.log('[SyncAutomation] Network reconnected. Triggering sync...');
        triggerSync();
      }
      isOnlineRef.current = isConnected;
    });

    // 3. Initial mount sync
    triggerSync();

    return () => {
      appStateSub.remove();
      netInfoSub();
      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current);
      }
    };
  }, []);
}
