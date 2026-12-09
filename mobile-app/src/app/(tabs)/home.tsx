import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useUser } from '../../context/UserContext';
import { userFetch } from '../../api/userApi';
import { priceText, qtyText, timeAgo } from '../../utils/format';

type LatestOffer = {
  id: number;
  offerType: 'sell' | 'buy';
  polymer: string;
  productForm: string;
  grade: string;
  quantity: number;
  unit: string;
  pricePerKg: number | null;
  negotiable: boolean;
  city: string;
  state: string;
  postedAt: string;
};

type RateRow = {
  id: number;
  polymer: string;
  productForm: string;
  rate: number;
  change: number;
  direction: 'up' | 'down' | 'same';
};

export default function HomeScreen() {
  const router = useRouter();
  const { currentUser, isSubscriber, planExpiry, syncUserFromServer } = useUser();
  const token = currentUser?.token;

  const [offers, setOffers] = useState<LatestOffer[]>([]);
  const [rates, setRates] = useState<RateRow[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = async () => {
    try {
      await syncUserFromServer();
      const [data, rateData, countData] = await Promise.all([
        userFetch<{ offers: LatestOffer[] }>('/offers', token),
        userFetch<{ rates: RateRow[] }>('/rates', token),
        userFetch<{ unread: number }>('/notifications/unread-count', token),
      ]);
      setOffers(data.offers.slice(0, 10));
      setRates(rateData.rates);
      setUnread(countData.unread);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not load offers.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // Reload every time Home is opened
  useFocusEffect(
    useCallback(() => {
      load();
    }, [token])
  );

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            load();
          }}
        />
      }
    >
      {/* Top Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.titleRow}>
            <Text style={styles.brandTitle}>Plastic Scrap</Text>
            {isSubscriber ? (
              <View style={styles.proHeaderBadge}>
                <Ionicons name="star" size={11} color="#78350F" />
                <Text style={styles.proHeaderBadgeText}>SUBSCRIBER</Text>
              </View>
            ) : (
              <View style={styles.freeHeaderBadge}>
                <Text style={styles.freeHeaderBadgeText}>FREE</Text>
              </View>
            )}
          </View>
          <Text style={styles.greeting}>
            {currentUser?.fullName} • {planExpiry}
          </Text>
        </View>

        <TouchableOpacity style={styles.bellBtn} onPress={() => router.push('/notifications')}>
          <Ionicons name="notifications-outline" size={22} color={GREEN} />
          {unread > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{unread > 9 ? '9+' : unread}</Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      {/* Plan banner */}
      {isSubscriber ? (
        <View style={styles.proCard}>
          <View style={styles.proCardLeft}>
            <Text style={styles.proCardTitle}>Subscriber Access Active</Text>
            <Text style={styles.proCardSub}>
              Poster names, mobile numbers, Call and WhatsApp are unlocked. {planExpiry}.
            </Text>
          </View>
        </View>
      ) : (
        <View style={styles.upgradeCard}>
          <View style={styles.proCardLeft}>
            <Text style={styles.upgradeTitle}>Subscribe to unlock</Text>
            <Text style={styles.upgradeSub}>
              See who posted each offer and contact them directly. Contact the CodeOne team to
              activate your plan.
            </Text>
          </View>
        </View>
      )}

      {/* Quick Action Buttons */}
      <View style={styles.quickRow}>
        <TouchableOpacity
          style={[styles.quickBtn, { backgroundColor: GREEN }]}
          onPress={() => router.push('/(tabs)/post')}
        >
          <Ionicons name="add-circle" size={20} color="#FFF" />
          <Text style={styles.quickBtnTextWhite}>Post Buy / Sell Offer</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.quickBtn, styles.quickBtnOutline]}
          onPress={() => router.push('/(tabs)/offers')}
        >
          <Ionicons name="search" size={18} color={GREEN} />
          <Text style={styles.quickBtnTextGreen}>Browse Offers</Text>
        </TouchableOpacity>
      </View>

            {/* Today's Rates */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Today&apos;s Rates</Text>
        <TouchableOpacity onPress={() => router.push('/rates')}>
          <Text style={styles.sectionLink}>View all</Text>
        </TouchableOpacity>
      </View>

      {rates.length === 0 ? (
        <Text style={styles.emptyText}>Rates will appear here once published.</Text>
      ) : (
        rates.slice(0, 4).map((r) => (
          <TouchableOpacity key={r.id} style={styles.rateCard} onPress={() => router.push('/rates')}>
            <View style={styles.rateLeft}>
              <Text style={styles.rateMaterial}>
                {r.polymer} {r.productForm}
              </Text>
            </View>
            <View style={styles.rateRight}>
              <Text style={styles.ratePrice}>₹{r.rate} / kg</Text>
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: '600',
                  marginTop: 2,
                  color: r.direction === 'up' ? GREEN : r.direction === 'down' ? '#D32F2F' : '#777',
                }}
              >
                {r.direction === 'up' ? `▲ ₹${Math.abs(r.change)}` : r.direction === 'down' ? `▼ ₹${Math.abs(r.change)}` : '—'}
              </Text>
            </View>
          </TouchableOpacity>
        ))
      )}

      <View style={{ height: 10 }} />

      {/* Latest Offers */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Latest Offers</Text>
        <TouchableOpacity onPress={() => router.push('/(tabs)/offers')}>
          <Text style={styles.sectionLink}>View all</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color={GREEN} style={{ marginTop: 20 }} />
      ) : offers.length === 0 ? (
        <Text style={styles.emptyText}>No offers yet. Be the first to post one.</Text>
      ) : (
        offers.map((offer) => (
          <TouchableOpacity
            key={offer.id}
            style={styles.rateCard}
            onPress={() => router.push('/(tabs)/offers')}
          >
            <View style={styles.rateLeft}>
              <View style={styles.titleRow}>
                <View
                  style={[
                    styles.typeBadge,
                    offer.offerType === 'sell' ? styles.sellBadge : styles.buyBadge,
                  ]}
                >
                  <Text
                    style={[
                      styles.typeText,
                      offer.offerType === 'sell' ? styles.sellText : styles.buyText,
                    ]}
                  >
                    {offer.offerType.toUpperCase()}
                  </Text>
                </View>
                <Text style={styles.rateMaterial}>
                  {offer.polymer} {offer.productForm}
                </Text>
              </View>
              <Text style={styles.rateMeta}>
                {offer.grade} • {offer.city} • {timeAgo(offer.postedAt)}
              </Text>
            </View>

            <View style={styles.rateRight}>
              <Text style={styles.ratePrice}>{priceText(offer.pricePerKg, offer.negotiable)}</Text>
              <Text style={styles.rateQty}>{qtyText(offer.quantity, offer.unit)}</Text>
            </View>
          </TouchableOpacity>
        ))
      )}
    </ScrollView>
  );
}

const GREEN = '#1B7F4B';

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F6F8F7' },
  container: { padding: 18, paddingTop: 48, paddingBottom: 30 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  headerLeft: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandTitle: { fontSize: 22, fontWeight: '700', color: GREEN },
  proHeaderBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FDE68A',
    borderWidth: 1,
    borderColor: '#F59E0B',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
  },
  proHeaderBadgeText: { fontSize: 11, fontWeight: '800', color: '#78350F' },
  freeHeaderBadge: {
    backgroundColor: '#E5E7EB',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
  },
  freeHeaderBadgeText: { fontSize: 11, fontWeight: '700', color: '#4B5563' },
  greeting: { fontSize: 12, color: '#666', marginTop: 3 },
  bellBtn: {
    backgroundColor: '#FFFFFF',
    padding: 10,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
    badge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#D32F2F',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: { color: '#FFF', fontSize: 10, fontWeight: '700' },
  proCard: {
    backgroundColor: '#064E3B',
    borderRadius: 10,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  proCardLeft: { flex: 1, paddingRight: 10 },
  proCardTitle: { fontSize: 14, fontWeight: '700', color: '#FDE68A' },
  proCardSub: { fontSize: 12, color: '#D1FAE5', marginTop: 3 },
  upgradeCard: {
    backgroundColor: '#FFFBEB',
    borderRadius: 10,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  upgradeTitle: { fontSize: 14, fontWeight: '700', color: '#92400E' },
  upgradeSub: { fontSize: 12, color: '#78350F', marginTop: 3 },
  quickRow: { flexDirection: 'row', gap: 10, marginBottom: 20 },
  quickBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 13,
    borderRadius: 8,
  },
  quickBtnOutline: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: GREEN,
  },
  quickBtnTextWhite: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  quickBtnTextGreen: { color: GREEN, fontSize: 13, fontWeight: '700' },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionTitle: { fontSize: 17, fontWeight: '700', color: '#111' },
  sectionLink: { fontSize: 13, fontWeight: '700', color: GREEN },
  emptyText: { color: '#666', fontSize: 14, textAlign: 'center', marginTop: 20 },
  rateCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 14,
    marginBottom: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  rateLeft: { flex: 1, paddingRight: 8 },
  rateMaterial: { fontSize: 15, fontWeight: '700', color: '#111' },
  rateMeta: { fontSize: 12, color: '#666', marginTop: 4 },
  rateRight: { alignItems: 'flex-end' },
  ratePrice: { fontSize: 15, fontWeight: '700', color: GREEN },
  rateQty: { fontSize: 12, color: '#555', marginTop: 2 },
  typeBadge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 4 },
  sellBadge: { backgroundColor: '#DCFCE7' },
  buyBadge: { backgroundColor: '#DBEAFE' },
  typeText: { fontSize: 10, fontWeight: '700' },
  sellText: { color: '#166534' },
  buyText: { color: '#1E40AF' },
});