import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAdmin } from '../../../context/AdminContext';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const MENU: { title: string; sub: string; icon: IconName; route: string }[] = [
  { title: 'Plans', sub: 'Create and edit subscription plans', icon: 'ribbon-outline', route: '/admin/plans' },
  { title: 'Ads', sub: 'Approve, reject and post ads', icon: 'megaphone-outline', route: '/admin/banners' },
  { title: 'News', sub: 'Post and manage scrap news', icon: 'newspaper-outline', route: '/admin/news' },
  { title: 'Complaints', sub: 'Reply to user complaints', icon: 'chatbubble-ellipses-outline', route: '/admin/complaints' },
  { title: 'Daily Rates', sub: 'Enter and publish today\'s rates', icon: 'trending-up-outline', route: '/admin/rates' },
];

export default function MoreScreen() {
  const router = useRouter();
  const { admin, logout } = useAdmin();

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container}>
      <Text style={styles.pageTitle}>More</Text>

      {/* Admin card */}
      <View style={styles.profileCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{(admin?.name || 'A').charAt(0).toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{admin?.name}</Text>
          <Text style={styles.email}>{admin?.email}</Text>
        </View>
      </View>

      {/* Menu rows */}
      <View style={styles.menuCard}>
        {MENU.map((item, index) => (
          <TouchableOpacity
            key={item.title}
            style={[styles.row, index < MENU.length - 1 && styles.rowDivider]}
            activeOpacity={0.6}
            onPress={() => router.push(item.route as any)}
          >
            <View style={styles.iconBox}>
              <Ionicons name={item.icon} size={22} color={GREEN} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>{item.title}</Text>
              <Text style={styles.rowSub}>{item.sub}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#9CA3AF" />
          </TouchableOpacity>
        ))}
      </View>

      {/* Logout */}
      <TouchableOpacity style={styles.logoutBtn} activeOpacity={0.7} onPress={logout}>
        <Ionicons name="log-out-outline" size={20} color="#D32F2F" />
        <Text style={styles.logoutText}>Logout</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const GREEN = '#1B7F4B';

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F6F8F7' },
  container: { padding: 18, paddingTop: 48, paddingBottom: 40 },
  pageTitle: { fontSize: 22, fontWeight: '700', color: '#111', marginBottom: 14 },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 12,
    padding: 15,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  avatarText: { color: '#FFF', fontSize: 20, fontWeight: '700' },
  name: { fontSize: 16, fontWeight: '700', color: '#111' },
  email: { fontSize: 13, color: '#666', marginTop: 2 },
  menuCard: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginBottom: 14,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: '#EEF0EF' },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#E8F5E9',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  rowTitle: { fontSize: 15, fontWeight: '700', color: '#111' },
  rowSub: { fontSize: 12, color: '#777', marginTop: 2 },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 10,
    paddingVertical: 13,
  },
  logoutText: { color: '#D32F2F', fontSize: 15, fontWeight: '700' },
});