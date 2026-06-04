import { DatabaseService } from '@/data/db/DatabaseService';
import { supabase } from '@/core/supabase/client';
import { useAuthStore } from '@/features/auth/hooks/useAuthStore';
import { rehydrateHifzStore, useHifzStore } from '@/features/hifz/hooks/useHifzStore';
import AsyncStorage from '@react-native-async-storage/async-storage';

const FORCE_OFFLINE_SYNC = false; // DEV ONLY: Simulates airplane mode for deterministic testing

export class SyncEngine {
  private isSyncing = false;

  /**
   * Pushes all local rows with sync_status = 'pending_upload' to Supabase.
   */
  async pushHifzLogs(): Promise<void> {
    if (this.isSyncing) {
      return;
    }
    const uid = useAuthStore.getState().user?.id;
    if (!uid) {
      return;
    }

    this.isSyncing = true;
    try {
      const pendingLogs = await DatabaseService.getPendingUploads();
      if (pendingLogs.length === 0) {
        this.isSyncing = false;
        return;
      }

      if (__DEV__) console.log(`[SyncEngine] Found ${pendingLogs.length} pending logs. Pushing to cloud...`);

      // 1. Strip local-only metadata (sync_status) and format for Supabase
      const payload = pendingLogs.map(log => {
        const { sync_status, ...cloudData } = log;
        return cloudData;
      });

      if (FORCE_OFFLINE_SYNC) {
        this.isSyncing = false;
        return;
      }

      // 2. Upsert to Supabase
      // The onConflict: 'id' ensures that existing rows in cloud are updated (LWW applies via updated_at in future pulls)
      const { data, error } = await supabase
        .from('hifz_log')
        .upsert(payload, { onConflict: 'id' })
        .select('id');

      if (error) {
        console.error('[SyncEngine] Cloud upsert failed:', error);
        throw error;
      }

      // 3. Mark as synced locally using OCC
      if (data && data.length > 0) {

        const syncedRecords = pendingLogs.map(log => ({ 
          id: log.id, 
          updated_at: log.updated_at! 
        }));
        await DatabaseService.markAsSynced(syncedRecords);
        if (__DEV__) console.log(`[SyncEngine] Successfully pushed and marked logs as synced (OCC locked).`);
      }

    } catch (error) {
      console.error('[SyncEngine] pushHifzLogs error:', error);
    } finally {
      this.isSyncing = false;
    }
  }

  /**
   * Pulls all cloud rows where updated_at > last_sync_time and merges them via LWW.
   */
  async pullHifzLogs(): Promise<void> {
    if (this.isSyncing) return;
    const uid = useAuthStore.getState().user?.id;
    if (!uid) return;

    this.isSyncing = true;
    try {
      const lastSyncKey = `murajaa-last-sync-time-${uid}`;
      const lastSyncTime = await AsyncStorage.getItem(lastSyncKey);
      
      let query = supabase.from('hifz_log').select('*');
      
      // If we have a previous sync time, only pull records modified since then
      if (lastSyncTime) {
        query = query.gt('updated_at', lastSyncTime);
      }

      if (FORCE_OFFLINE_SYNC) {
        this.isSyncing = false;
        return;
      }

      const { data, error } = await query;

      if (error) {
        console.error('[SyncEngine] Cloud pull failed:', error);
        throw error;
      }

      if (data && data.length > 0) {
        if (__DEV__) console.log(`[SyncEngine] Pulled ${data.length} updated logs. Merging via LWW...`);
        await DatabaseService.mergeCloudLogs(data);

        // Find the absolute maximum updated_at in the received payload
        const maxUpdatedAt = data.reduce((max, log) => {
          const logTime = new Date(log.updated_at!).getTime();
          return logTime > max ? logTime : max;
        }, 0);

        if (__DEV__) console.log(`[SyncEngine] Successfully merged ${data.length} new logs from cloud.`);

        if (maxUpdatedAt > 0) {
          const newCheckpoint = new Date(maxUpdatedAt).toISOString();
          await AsyncStorage.setItem(lastSyncKey, newCheckpoint);
        }

      } else {
        if (__DEV__) console.log(`[SyncEngine] No new cloud logs to pull.`);
      }

    } catch (error) {
      console.error('[SyncEngine] pullHifzLogs error:', error);
    } finally {
      this.isSyncing = false;
    }
  }

  /**
   * Pushes local preferences to Supabase if flagged as pending.
   */
  async pushPreferences(): Promise<void> {
    const uid = useAuthStore.getState().user?.id;
    if (!uid) return;

    const state = useHifzStore.getState();
    if (state.preferences_sync_status !== 'pending_upload') return;

    // Filter out metadata, keep only true settings
    const { 
      _hasHydrated, 
      preferences_sync_status, 
      settings_updated_at,
      ...settingsToSync 
    } = state;

    if (FORCE_OFFLINE_SYNC) {
      return;
    }

    try {
      const { error } = await supabase
        .from('user_preferences')
        .upsert({
          user_id: uid,
          settings: settingsToSync,
        }, { onConflict: 'user_id' });

      if (error) {
        console.error('[SyncEngine] Cloud preferences push failed:', error);
        throw error;
      }

      useHifzStore.getState().setPreferencesSyncStatus('synced');
      if (__DEV__) console.log('[SyncEngine] Successfully pushed preferences.');
    } catch (error) {
      console.error('[SyncEngine] pushPreferences error:', error);
    }
  }

  /**
   * Pulls cloud preferences and merges via LWW.
   */
  async pullPreferences(): Promise<void> {
    const uid = useAuthStore.getState().user?.id;
    if (!uid) return;

    if (FORCE_OFFLINE_SYNC) {
      return;
    }

    try {
      const { data, error } = await supabase
        .from('user_preferences')
        .select('settings, updated_at')
        .eq('user_id', uid)
        .single();

      if (error) {
        if (error.code !== 'PGRST116') {
          console.error('[SyncEngine] Cloud preferences pull failed:', error);
          throw error;
        }
        const currentState = useHifzStore.getState().cloudHydrationState;
        if (currentState === 'in_progress' || currentState === 'failed') {
          console.log(`[HYDRATION_STATE] Transition: ${currentState} -> completed`);
          useHifzStore.getState().setCloudHydrationState('completed');
        }
        return;
      }

      if (data) {
        const cloudTime = new Date(data.updated_at).getTime();
        const localTimeString = useHifzStore.getState().settings_updated_at;
        const localTime = localTimeString ? new Date(localTimeString).getTime() : 0;

        let decision = 'KEEP_LOCAL';

        // Last-Write-Wins (LWW) OR absolute zero state (null localTimeString)
        if (!localTimeString || cloudTime > localTime) {
          decision = 'APPLY_CLOUD';
        }

        if (decision === 'APPLY_CLOUD') {
          if (__DEV__) console.log('[SyncEngine] Cloud preferences are newer (or local is empty). Overwriting local...');
          useHifzStore.getState()._setHydrated({
            ...data.settings,
            settings_updated_at: data.updated_at,
            preferences_sync_status: 'synced',
          });
        }
        
        const currentState = useHifzStore.getState().cloudHydrationState;
        if (currentState === 'in_progress' || currentState === 'failed') {
          console.log(`[HYDRATION_STATE] Transition: ${currentState} -> completed`);
          useHifzStore.getState().setCloudHydrationState('completed');
        }
      }
    } catch (error) {
      console.error('[SyncEngine] pullPreferences error:', error);
      const currentState = useHifzStore.getState().cloudHydrationState;
      if (currentState === 'in_progress') {
        console.log(`[HYDRATION_STATE] Transition: ${currentState} -> failed`);
        useHifzStore.getState().setCloudHydrationState('failed');
      }
    }
  }

  /**
   * Full orchestration: Pulls first (to resolve cloud changes), then Pushes local mutations.
   */
  async syncAll(): Promise<void> {
    await this.pullHifzLogs();
    await this.pullPreferences();
    await this.pushHifzLogs();
    await this.pushPreferences();

    // Trigger non-destructive rehydration to force SQLite reads to refresh UI
    // without wiping the Zustand state that pullPreferences just updated.
    const uid = useAuthStore.getState().user?.id;
    if (uid) {
      // By briefly toggling a global event or simply relying on Zustand updates,
      // the UI components will naturally re-render. We rely on Zustand reactivity instead of violent remounts.
    }
  }
}

export const SyncService = new SyncEngine();
