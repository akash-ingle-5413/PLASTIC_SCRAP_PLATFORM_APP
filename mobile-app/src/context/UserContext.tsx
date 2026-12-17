import React, { createContext, useContext, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { router } from 'expo-router';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

// Replace with your PC's Wi-Fi IPv4 (from `ipconfig`) when testing on a physical phone,
// e.g. 'http://192.168.1.42:4000/api', or 'http://10.0.2.2:4000/api' on Android Emulator.
// export const API_BASE_URL = 'http://192.168.1.38:4000/api';
// export const API_BASE_URL = 'http://192.168.1.41:4000/api';
export const API_BASE_URL = 'http://192.168.1.43:4000/api';
// Lets userApi.ts log the user out when the server says "opened on another phone"
export const authEvents: { onLoggedOut: (() => void) | null } = { onLoggedOut: null };
export interface ActiveUser {
  id: string;
  fullName: string;
  firmName: string;
  role: string;
  mobile: string;
  city: string;
  state: string;
  plan: 'FREE' | 'PRO';
  proExpiresAt: string | null;
  verified: boolean;
  status: 'ACTIVE' | 'REMOVED';
    token?: string;
}

type UserContextType = {
  currentUser: ActiveUser | null;
  setCurrentUser: (user: ActiveUser | null) => void;
  isSubscriber: boolean;
  setIsSubscriber: (value: boolean) => void;
  isVerified: boolean;
  setIsVerified: (value: boolean) => void;
  planName: string;
  planExpiry: string;
  syncUserFromServer: () => Promise<void>;
  logoutUser: () => void;
};

const UserContext = createContext<UserContextType | undefined>(undefined);

export function UserProvider({ children }: { children: React.ReactNode }) {
  const [currentUser, setCurrentUserState] = useState<ActiveUser | null>(null);
  const [manualSubscriberOverride, setManualSubscriberOverride] = useState<boolean | null>(null);
  const [manualVerifiedOverride, setManualVerifiedOverride] = useState<boolean | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'android') return;

    Notifications.setNotificationChannelAsync('default', {
      name: 'Default',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#1B7F4B',
    }).catch((err) => console.log('Notification channel error:', err));

    const sub = Notifications.addNotificationResponseReceivedListener(() => {
      if (currentUser?.token) {
        router.push('/notifications' as any);
      }
    });

    return () => sub.remove();
  }, [currentUser?.token]);

  useEffect(() => {
    if (Platform.OS !== 'android' || !currentUser?.token) return;

    let cancelled = false;

    (async () => {
      try {
        if (!Device.isDevice) {
          console.log('Push notifications require a physical Android device.');
          return;
        }

        const { status: existingStatus } = await Notifications.getPermissionsAsync();
        let finalStatus = existingStatus;
        if (existingStatus !== 'granted') {
          const { status } = await Notifications.requestPermissionsAsync();
          finalStatus = status;
        }
        if (finalStatus !== 'granted') {
          console.log('Push notification permission not granted.');
          return;
        }

        const projectId =
          Constants.expoConfig?.extra?.eas?.projectId ??
          Constants.easConfig?.projectId ??
          'd4641611-89f1-45f9-965b-32918267b93f';

        const tokenData = await Notifications.getExpoPushTokenAsync({ projectId });
        if (cancelled) return;

        console.log('EXPO PUSH TOKEN:', tokenData.data);

        await fetch(`${API_BASE_URL}/push-token`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${currentUser.token}`,
          },
          body: JSON.stringify({
            token: tokenData.data,
            platform: 'android',
          }),
        });
      } catch (err) {
        console.log('Push token registration error:', err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentUser?.id, currentUser?.token]);

  const setCurrentUser = (user: ActiveUser | null) => {
    setCurrentUserState(user);
    setManualSubscriberOverride(null);
    setManualVerifiedOverride(null);
  };

  const isSubscriber =
    manualSubscriberOverride !== null
      ? manualSubscriberOverride
      : currentUser?.plan === 'PRO' && currentUser?.status === 'ACTIVE';

  const isVerified =
    manualVerifiedOverride !== null
      ? manualVerifiedOverride
      : Boolean(currentUser?.verified);

  const setIsSubscriber = (value: boolean) => {
    setManualSubscriberOverride(value);
  };

  const setIsVerified = (value: boolean) => {
    setManualVerifiedOverride(value);
  };

  const logoutUser = () => {
    const tokenToClear = currentUser?.token;
    if (tokenToClear) {
      fetch(`${API_BASE_URL}/push-token`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tokenToClear}` },
      }).catch(() => {});
    }
    setCurrentUserState(null);
    setManualSubscriberOverride(null);
    setManualVerifiedOverride(null);
    router.replace('/login');
  };
    
  authEvents.onLoggedOut = logoutUser;

   const syncUserFromServer = async () => {
    if (!currentUser?.token) return;
    try {
      const res = await fetch(`${API_BASE_URL}/me`, {
        headers: { Authorization: `Bearer ${currentUser.token}` },
      });

      // Blocked, or the account was removed: log out
      if (res.status === 401 || res.status === 403) {
        logoutUser();
        return;
      }
      if (!res.ok) return;

      const data = await res.json();
      if (!data.user) return;

      setCurrentUserState({ ...data.user, token: currentUser.token });
      setManualSubscriberOverride(null);
      setManualVerifiedOverride(null);
    } catch {
      // Keep current local state if offline
    }
  };

  const planExpiryText = currentUser?.proExpiresAt
    ? `Valid till ${currentUser.proExpiresAt}`
    : isSubscriber
      ? 'Pro Preview Active'
      : 'Limited Access';

  return (
    <UserContext.Provider
      value={{
        currentUser,
        setCurrentUser,
        isSubscriber,
        setIsSubscriber,
        isVerified,
        setIsVerified,
        planName: isSubscriber ? 'Pro Plan' : 'Free Plan',
        planExpiry: planExpiryText,
        syncUserFromServer,
        logoutUser,
      }}
    >
      {children}
    </UserContext.Provider>
  );
}

export function useUser() {
  const context = useContext(UserContext);
  if (!context) {
    throw new Error('useUser must be used inside a UserProvider');
  }
  return context;
}