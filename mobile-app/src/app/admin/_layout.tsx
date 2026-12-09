import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { AdminProvider, useAdmin } from '../../context/AdminContext';

function AdminGate() {
  const { admin, loading } = useAdmin();
  const segments = useSegments();
  const router = useRouter();
  const onLoginScreen = segments[1] === 'login';

  useEffect(() => {
    if (loading) return;
    if (!admin && !onLoginScreen) {
      router.replace('/admin/login');
    } else if (admin && onLoginScreen) {
      router.replace('/admin/(tabs)/dashboard');
    }
  }, [admin, loading, onLoginScreen]);

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color="#1B7F4B" />
      </View>
    );
  }

  return <Stack screenOptions={{ headerShown: false }} />;
}

export default function AdminLayout() {
  return (
    <AdminProvider>
      <AdminGate />
    </AdminProvider>
  );
}