import { create } from 'zustand';
import { storageAdapter } from './storageAdapter';

export interface HifzState {
  memorizedEighths: number;
  memorizationMode: 'forward' | 'reverse'; // direction: forward (1->60) or reverse (60->1)
  memorizedAtWeekStart: number; // frozen progress count at the start of the current week cycle
  weekStartSavedDate: string | null; // the week start date string mapped to the frozen count
  izharDay: number; // 0-6 (Sunday-Saturday) representing start of the weekly review cycle
  hasCompletedOnboarding: boolean;
  _hasHydrated: boolean; // Flag to indicate if initial load from storage is done
  appStartDate: string | null; // The date the app was first setup
  remindersEnabled: boolean; // Whether reminders are enabled (default: true)
  reminderTime: string; // Time to trigger notification (format: HH:MM, default: 20:00)
  settings_updated_at: string | null;
  preferences_sync_status: 'synced' | 'pending_upload';
  cloudHydrationState: 'idle' | 'in_progress' | 'completed' | 'failed';
}

export interface HifzActions {
  setMemorizedEighths: (amount: number) => void;
  setMemorizationMode: (mode: 'forward' | 'reverse') => void;
  setMemorizedAtWeekStart: (amount: number) => void;
  setWeekStartSavedDate: (dateStr: string | null) => void;
  setIzharDay: (day: number) => void;
  addMemorizedEighths: (amount: number) => void;
  completeOnboarding: () => void;
  _setHydrated: (state: Partial<HifzState>) => void;
  setAppStartDate: (dateStr: string) => void;
  setRemindersEnabled: (enabled: boolean) => void;
  setReminderTime: (timeStr: string) => void;
  resetHifzStore: () => void;
  setPreferencesSyncStatus: (status: 'synced' | 'pending_upload') => void;
  setCloudHydrationState: (state: 'idle' | 'in_progress' | 'completed' | 'failed') => void;
}

export const useHifzStore = create<HifzState & HifzActions>((set) => ({
  memorizedEighths: 0,
  memorizationMode: 'forward',
  memorizedAtWeekStart: 0,
  weekStartSavedDate: null,
  izharDay: 4, // Thursday default
  hasCompletedOnboarding: false,
  _hasHydrated: false,
  appStartDate: null,
  remindersEnabled: true,
  reminderTime: '20:00',
  settings_updated_at: null,
  preferences_sync_status: 'synced',
  cloudHydrationState: 'idle',

  setMemorizedEighths: (amount) => set((state) => {
    if (state.cloudHydrationState === 'in_progress' || state.cloudHydrationState === 'failed') return { memorizedEighths: amount };
    return { memorizedEighths: amount, settings_updated_at: new Date().toISOString(), preferences_sync_status: 'pending_upload' };
  }),
  setMemorizationMode: (mode) => set((state) => {
    if (state.cloudHydrationState === 'in_progress' || state.cloudHydrationState === 'failed') return { memorizationMode: mode };
    return { memorizationMode: mode, settings_updated_at: new Date().toISOString(), preferences_sync_status: 'pending_upload' };
  }),
  setMemorizedAtWeekStart: (amount) => set((state) => {
    if (state.cloudHydrationState === 'in_progress' || state.cloudHydrationState === 'failed') return { memorizedAtWeekStart: amount };
    return { memorizedAtWeekStart: amount, settings_updated_at: new Date().toISOString(), preferences_sync_status: 'pending_upload' };
  }),
  setWeekStartSavedDate: (dateStr) => set((state) => {
    if (state.cloudHydrationState === 'in_progress' || state.cloudHydrationState === 'failed') return { weekStartSavedDate: dateStr };
    return { weekStartSavedDate: dateStr, settings_updated_at: new Date().toISOString(), preferences_sync_status: 'pending_upload' };
  }),
  setIzharDay: (day) => set((state) => {
    if (state.cloudHydrationState === 'in_progress' || state.cloudHydrationState === 'failed') return { izharDay: day };
    return { izharDay: day, settings_updated_at: new Date().toISOString(), preferences_sync_status: 'pending_upload' };
  }),
  addMemorizedEighths: (amount) => set((state) => {
    const newAmount = Math.max(0, state.memorizedEighths + amount);
    if (state.cloudHydrationState === 'in_progress' || state.cloudHydrationState === 'failed') return { memorizedEighths: newAmount };
    return { memorizedEighths: newAmount, settings_updated_at: new Date().toISOString(), preferences_sync_status: 'pending_upload' };
  }),
  completeOnboarding: () => set((state) => {
    if (state.cloudHydrationState === 'in_progress' || state.cloudHydrationState === 'failed') return { hasCompletedOnboarding: true };
    return { hasCompletedOnboarding: true, settings_updated_at: new Date().toISOString(), preferences_sync_status: 'pending_upload' };
  }),
  _setHydrated: (persistedState) => set({ ...persistedState, _hasHydrated: true }),
  setAppStartDate: (dateStr) => set((state) => {
    if (state.cloudHydrationState === 'in_progress' || state.cloudHydrationState === 'failed') return { appStartDate: dateStr };
    return { appStartDate: dateStr, settings_updated_at: new Date().toISOString(), preferences_sync_status: 'pending_upload' };
  }),
  setRemindersEnabled: (enabled) => set((state) => {
    if (state.cloudHydrationState === 'in_progress' || state.cloudHydrationState === 'failed') return { remindersEnabled: enabled };
    return { remindersEnabled: enabled, settings_updated_at: new Date().toISOString(), preferences_sync_status: 'pending_upload' };
  }),
  setReminderTime: (timeStr) => set((state) => {
    if (state.cloudHydrationState === 'in_progress' || state.cloudHydrationState === 'failed') return { reminderTime: timeStr };
    return { reminderTime: timeStr, settings_updated_at: new Date().toISOString(), preferences_sync_status: 'pending_upload' };
  }),
  setPreferencesSyncStatus: (status) => set({ preferences_sync_status: status }),
  setCloudHydrationState: (status) => set({ cloudHydrationState: status }),
  resetHifzStore: () => set({
    memorizedEighths: 0,
    memorizationMode: 'forward',
    memorizedAtWeekStart: 0,
    weekStartSavedDate: null,
    izharDay: 4,
    hasCompletedOnboarding: false,
    appStartDate: null,
    remindersEnabled: true,
    reminderTime: '20:00',
    settings_updated_at: null,
    preferences_sync_status: 'synced',
    cloudHydrationState: 'idle',
    _hasHydrated: true,
  }),
}));

let currentHifzUid: string | null = null;

// Rehydrate the store when the active user changes
export const rehydrateHifzStore = async (uid: string, isReturningUser: boolean = false) => {
  currentHifzUid = uid;
  const STORAGE_KEY = `murajaa-hifz-state-${uid}`;
  
  // Set to false initially to block router until the SQLite read completes
  useHifzStore.setState({ _hasHydrated: false });
  
  try {
    const data = await storageAdapter.getItem(STORAGE_KEY);
    
    if (data) {
      const parsed = JSON.parse(data);
      useHifzStore.getState()._setHydrated(parsed);
      useHifzStore.getState().setCloudHydrationState('idle');
    } else {
      // If no data exists for this user, reset to empty state
      useHifzStore.getState()._setHydrated({
        memorizedEighths: 0,
        memorizationMode: 'forward',
        memorizedAtWeekStart: 0,
        weekStartSavedDate: null,
        izharDay: 4,
        hasCompletedOnboarding: !!isReturningUser,
        appStartDate: null,
        remindersEnabled: true,
        reminderTime: '20:00',
        settings_updated_at: null,
        preferences_sync_status: 'synced',
        cloudHydrationState: 'idle', // will be immediately set to in_progress below
      });
      useHifzStore.getState().setCloudHydrationState('in_progress');
      console.log(`[HYDRATION_STATE] Transition: idle -> in_progress`);
    }
  } catch (e) {
    console.error("Failed to parse hifz state", e);
    useHifzStore.getState()._setHydrated({});
  }
};

export const clearHifzSession = () => {
  currentHifzUid = null;
  useHifzStore.getState().resetHifzStore();
};

// 2. Subscribe to changes and save automatically
useHifzStore.subscribe((state, prevState) => {
  if (!state._hasHydrated || !currentHifzUid) return; // Don't overwrite storage before hydration is complete
  
  // Only save if the actual data changed
  if (
    state.memorizedEighths !== prevState.memorizedEighths ||
    state.memorizationMode !== prevState.memorizationMode ||
    state.memorizedAtWeekStart !== prevState.memorizedAtWeekStart ||
    state.weekStartSavedDate !== prevState.weekStartSavedDate ||
    state.izharDay !== prevState.izharDay ||
    state.hasCompletedOnboarding !== prevState.hasCompletedOnboarding ||
    state.remindersEnabled !== prevState.remindersEnabled ||
    state.reminderTime !== prevState.reminderTime ||
    state.settings_updated_at !== prevState.settings_updated_at ||
    state.preferences_sync_status !== prevState.preferences_sync_status
  ) {
    const stateToSave = {
      memorizedEighths: state.memorizedEighths,
      memorizationMode: state.memorizationMode,
      memorizedAtWeekStart: state.memorizedAtWeekStart,
      weekStartSavedDate: state.weekStartSavedDate,
      izharDay: state.izharDay,
      hasCompletedOnboarding: state.hasCompletedOnboarding,
      appStartDate: state.appStartDate,
      remindersEnabled: state.remindersEnabled,
      reminderTime: state.reminderTime,
      settings_updated_at: state.settings_updated_at,
      preferences_sync_status: state.preferences_sync_status,
    };
    storageAdapter.setItem(`murajaa-hifz-state-${currentHifzUid}`, JSON.stringify(stateToSave));
  }
});
