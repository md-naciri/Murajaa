import { Ionicons } from '@expo/vector-icons';
import { Redirect, Tabs } from 'expo-router';
import React, { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { useHifzStore } from '@/features/hifz/hooks/useHifzStore';
import { useAuthStore } from '@/features/auth/hooks/useAuthStore';
import { useSyncAutomation } from '@/data/sync/useSyncAutomation';

const TAB_ICON_SIZE = 24;

export default function TabLayout() {
  const hasCompletedOnboarding = useHifzStore(s => s.hasCompletedOnboarding);
  const _hasHydrated = useHifzStore(s => s._hasHydrated);

  // Initialize background sync orchestration
  useSyncAutomation();

  if (!_hasHydrated) {
    return (
      <View style={{ flex: 1, backgroundColor: '#0d1117', justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color="#d4a843" />
      </View>
    );
  }

  if (!hasCompletedOnboarding) {
    const session = useAuthStore.getState().session;
    // If they have no session, send them to Intro
    // If they have an active session but haven't onboarded, send them to Onboarding!
    if (!session) {
      return <Redirect href={"/intro" as any} />;
    } else {
      return <Redirect href={"/onboarding" as any} />;
    }
  }

  return (
    <View style={{ flex: 1 }}>
      <Tabs
        initialRouteName="index"
        backBehavior="initialRoute"
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: '#d4a843',
          tabBarInactiveTintColor: '#8b949e',
          tabBarStyle: {
            backgroundColor: '#0d1117',
            borderTopColor: '#30363d',
          },
        }}
      >
        <Tabs.Screen
          name="settings"
          options={{
            title: 'إعدادات',
            tabBarIcon: ({ color }) => <Ionicons name="settings-outline" size={TAB_ICON_SIZE} color={color} />,
          }}
        />
        <Tabs.Screen
          name="map"
          options={{
            title: 'الخريطة',
            tabBarIcon: ({ color }) => <Ionicons name="map-outline" size={TAB_ICON_SIZE} color={color} />,
          }}
        />
        <Tabs.Screen
          name="log"
          options={{
            title: 'السجل',
            tabBarIcon: ({ color }) => <Ionicons name="list-outline" size={TAB_ICON_SIZE} color={color} />,
          }}
        />
        <Tabs.Screen
          name="week"
          options={{
            title: 'الأسبوع',
            tabBarIcon: ({ color }) => <Ionicons name="calendar-outline" size={TAB_ICON_SIZE} color={color} />,
          }}
        />
        <Tabs.Screen
          name="index"
          options={{
            title: 'اليوم',
            tabBarIcon: ({ color }) => <Ionicons name="today-outline" size={TAB_ICON_SIZE} color={color} />,
          }}
        />
      </Tabs>
    </View>
  );
}
