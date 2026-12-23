import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useUser } from '../../context/UserContext';
import { userFetch } from '../../api/userApi';
import { useProductNames } from '../../hooks/useProductNames';
import { priceText, qtyText, timeAgo } from '../../utils/format';
import LatestNews from '../../components/LatestNews';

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

type AdItem = {
  id: number;
  product: string;
  adType: 'sell' | 'buy';
  quantity: number;
  unit: string;
  price: number | null;
  negotiable: boolean;
  company: string;
  city: string | null;
  message: string | null;
  contact: string;
  theme: string;
  isAdminAd: boolean;
  direction: 'up' | 'down' | 'same';
};

const AD_GRADIENTS: Record<string, [string, string]> = {
  green: ['#064E3B', '#1B7F4B'],
  blue: ['#1E3A8A', '#3B82F6'],
  orange: ['#C2410C', '#FB923C'],
  dark: ['#111827', '#4B5563'],
  purple: ['#5B21B6', '#A78BFA'],
};

// const MATERIAL_FILTERS = ['All', 'ABS', 'HDPE', 'LDPE', 'LLDPE', 'PET', 'PP', 'PS', 'PVC', 'Steel'];

// Shows first digit and masks remaining digits with '*' for free users (e.g. 23 -> 2*)
function formatMaskedRate(rate: number, isSubscriber: boolean): string {
  if (isSubscriber) return `₹${rate} / kg`;
  const raw = String(Math.round(Number(rate) || 0));
  if (!raw) return '₹* / kg';
  const firstDigit = raw[0];
  const hiddenPart = '*'.repeat(Math.max(1, raw.length - 1));
  return `₹${firstDigit}${hiddenPart} / kg`;
}

export default function HomeScreen() {
  const router = useRouter();
  const { currentUser, isSubscriber, planExpiry, syncUserFromServer } = useUser();
  const productNames = useProductNames(currentUser?.token);
  const token = currentUser?.token;

  const [offers, setOffers] = useState<LatestOffer[]>([]);
  const [rates, setRates] = useState<RateRow[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [ads, setAds] = useState<AdItem[]>([]);
  const [adIndex, setAdIndex] = useState(0);
const [adWidth, setAdWidth] = useState(0);
  const [selectedMaterial, setSelectedMaterial] = useState<string>('All');
  const adScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const adPos = useRef(0);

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
      // Ads must never break Home, so they have their own try/catch
      try {
        const adData = await userFetch<{ ads: AdItem[] }>('/ads/live', token);
        setAds(adData.ads);
        adPos.current = 0;
        setAdIndex(0);
        adScroll.current?.scrollTo({ x: 0, animated: false });
      } catch {
        setAds([]);
      }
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

  // Slide to the next ad every 4 seconds
  useEffect(() => {
    if (ads.length < 2 || adWidth === 0) return;
    const timer = setInterval(() => {
      const next = (adPos.current + 1) % ads.length;
      adPos.current = next;
      setAdIndex(next);
      adScroll.current?.scrollTo({ x: next * adWidth, animated: true });
    }, 4000);
    return () => clearInterval(timer);
  }, [ads.length, adWidth]);

const materialFilters = [
  'All',
  ...Array.from(
    new Set(
      [...productNames, ...rates.map((r) => r.polymer), ...offers.map((o) => o.polymer)]
        .map((name) => (name ?? '').trim())
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b)),
];

  const matchesMaterial = (polymer?: string | null) =>
    selectedMaterial === 'All' ||
    (polymer ?? '').trim().toLowerCase() === selectedMaterial.toLowerCase();

  const visibleRates =
    selectedMaterial === 'All'
      ? rates.slice(0, 4)
      : rates.filter((r) => matchesMaterial(r.polymer));

  const visibleOffers = offers.filter((o) => matchesMaterial(o.polymer));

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
            <Image
              source={require('../../../assets/images/scrapwala-logo.png')}
              style={styles.brandLogo}
              resizeMode="contain"
            />
            <Text style={styles.brandTitle}>ScrapWala</Text>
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

        <View style={styles.headerActions}>
          <TouchableOpacity style={styles.plansChipBtn} onPress={() => router.push('/plans')}>
            <Text style={styles.plansChipText}>Plans</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.bellBtn} onPress={() => router.push('/notifications')}>
            <Ionicons name="notifications-outline" size={22} color={GREEN} />
            {unread > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{unread > 9 ? '9+' : unread}</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* Plan banner */}
      {/* {isSubscriber ? (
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
            See who posted each offer and contact them directly. Choose a plan to get started.
          </Text>
          </View>
          <TouchableOpacity style={styles.upgradeActionBtn} onPress={() => router.push('/plans')}>
            <Text style={styles.upgradeActionText}>Get Plan</Text>
          </TouchableOpacity>
        </View>
      // )} */}

      {/* Plan banner (only for Free users) */}
{!isSubscriber && (
  <View style={styles.upgradeCard}>
    <View style={styles.proCardLeft}>
      <Text style={styles.upgradeTitle}>Subscribe to unlock</Text>
      <Text style={styles.upgradeSub}>
        See who posted each offer and contact them directly. Choose a plan to get started.
      </Text>
    </View>
    <TouchableOpacity style={styles.upgradeActionBtn} onPress={() => router.push('/plans')}>
      <Text style={styles.upgradeActionText}>Get Plan</Text>
    </TouchableOpacity>
  </View>
)}

      {/* Ads carousel */}
      {ads.length > 0 && (
        <View style={styles.adSection}>
          <View
            style={styles.adWrap}
            onLayout={(e) => setAdWidth(e.nativeEvent.layout.width)}
          >
            <ScrollView
              ref={adScroll}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={(e) => {
                if (adWidth === 0) return;
                const idx = Math.round(e.nativeEvent.contentOffset.x / adWidth);
                adPos.current = idx;
                setAdIndex(idx);
              }}
            >
              {ads.map((ad) => (
                <LinearGradient
                  key={ad.id}
                  colors={AD_GRADIENTS[ad.theme] ?? AD_GRADIENTS.green}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[styles.adCard, { width: adWidth }]}
                >
                  <View style={styles.adTopRow}>
                    <View style={styles.adTypeBadge}>
                      <Text style={styles.adTypeText}>{ad.adType.toUpperCase()}</Text>
                    </View>
                    <Text style={styles.adTag}>{ad.isAdminAd ? 'FEATURED' : 'AD'}</Text>
                  </View>

                  <Text style={styles.adProduct} numberOfLines={1}>
                    {ad.product}
                  </Text>
                  <Text style={styles.adPrice}>
                    {ad.quantity} {ad.unit} ·{' '}
                    {ad.negotiable ? 'Negotiable' : `₹${ad.price} / ${ad.unit}`}
                  </Text>
                  <Text style={styles.adCompany} numberOfLines={1}>
                    {ad.company}
                    {ad.city ? ` · ${ad.city}` : ''}
                  </Text>
                  {!!ad.message && (
                    <Text style={styles.adMessage} numberOfLines={2}>
                      {ad.message}
                    </Text>
                  )}

                  <TouchableOpacity
                    style={styles.adCallBtn}
                    onPress={() =>
                      Linking.openURL(`tel:${ad.contact}`).catch(() =>
                        Alert.alert('Cannot call', `Call this number: ${ad.contact}`)
                      )
                    }
                  >
                    <Ionicons name="call" size={16} color="#111" />
                    <Text style={styles.adCallText}>Call {ad.contact}</Text>
                  </TouchableOpacity>
                </LinearGradient>
              ))}
            </ScrollView>
          </View>

          {ads.length > 1 && (
            <View style={styles.adDots}>
              {ads.map((ad, i) => (
                <View key={ad.id} style={[styles.adDot, i === adIndex && styles.adDotActive]} />
              ))}
            </View>
          )}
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
          <Text style={styles.quickBtnTextGreen}>Browse Buy & Sell</Text>
        </TouchableOpacity>
      </View>

<LatestNews />

      {/* Material Filter */}
    {/* Material Filter */}
<View style={styles.filterRow}>
  {materialFilters.map((item) => {
    const active = selectedMaterial === item;
    return (
      <TouchableOpacity
        key={item}
        style={[styles.filterChip, active && styles.filterChipActive]}
        onPress={() => setSelectedMaterial(item)}
      >
        <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
          {item}
        </Text>
      </TouchableOpacity>
    );
  })}
</View>

      {/* Today's Rates */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Today&apos;s Rates</Text>
        <TouchableOpacity onPress={() => router.push('/rates')}>
          <Text style={styles.sectionLink}>View all</Text>
        </TouchableOpacity>
      </View>

{visibleRates.length === 0 ? (
        <Text style={styles.emptyText}>
          {selectedMaterial === 'All'
            ? 'Rates will appear here once published.'
            : `No rates for ${selectedMaterial}.`}
        </Text>
      ) : (
        visibleRates.map((r) => (
          <TouchableOpacity key={r.id} style={styles.rateCard} onPress={() => router.push('/rates')}>
            <View style={styles.rateLeft}>
              <Text style={styles.rateMaterial}>
                {r.polymer} {r.productForm && r.productForm !== '-' ? ` ${r.productForm}` : ''}
              </Text>
            </View>
            <View style={styles.rateRight}>
              <Text style={styles.ratePrice}>{formatMaskedRate(r.rate, isSubscriber)}</Text>
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: '600',
                  marginTop: 2,
                  color: r.direction === 'up' ? GREEN : r.direction === 'down' ? '#D32F2F' : '#777',
                }}
              >
                {r.direction === 'up'
                  ? `▲ ₹${Math.abs(r.change)}`
                  : r.direction === 'down'
                  ? `▼ ₹${Math.abs(r.change)}`
                  : '—'}
              </Text>
            </View>
          </TouchableOpacity>
        ))
      )}

      <View style={{ height: 10 }} />

      {/* Latest Offers */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Latest Buy & Sell</Text>
        <TouchableOpacity onPress={() => router.push('/(tabs)/offers')}>
          <Text style={styles.sectionLink}>View all</Text>
        </TouchableOpacity>
      </View>

{loading ? (
        <ActivityIndicator size="large" color={GREEN} style={{ marginTop: 20 }} />
      ) : visibleOffers.length === 0 ? (
        <Text style={styles.emptyText}>
          {selectedMaterial === 'All'
            ? 'No offers yet. Be the first to post one.'
            : `No offers for ${selectedMaterial}.`}
        </Text>
      ) : (
        visibleOffers.map((offer) => (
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
                  {offer.polymer} {offer.productForm && offer.productForm !== '-' ? ` ${offer.productForm}` : ''}
                </Text>
              </View>
              <Text style={styles.rateMeta}>
                {offer.grade && offer.grade !== '-' ? `${offer.grade} • ` : ''} {offer.city} • {timeAgo(offer.postedAt)}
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
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  plansChipBtn: {
    backgroundColor: GREEN,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 18,
  },
  plansChipText: { color: '#FFF', fontSize: 12, fontWeight: '700' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandLogo: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#FFF' },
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
  upgradeActionBtn: {
    backgroundColor: GREEN,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  upgradeActionText: { color: '#FFF', fontSize: 12, fontWeight: '700' },
  upgradeTitle: { fontSize: 14, fontWeight: '700', color: '#92400E' },
  upgradeSub: { fontSize: 12, color: '#78350F', marginTop: 3 },
  adSection: { marginBottom: 16 },
  adWrap: { borderRadius: 14, overflow: 'hidden' },
  adCard: { padding: 16, minHeight: 170, justifyContent: 'center' },
  adTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  adTypeBadge: {
    backgroundColor: 'rgba(255,255,255,0.25)',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 10,
  },
  adTypeText: { color: '#FFF', fontSize: 11, fontWeight: '800' },
  adTag: { color: 'rgba(255,255,255,0.8)', fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  adProduct: { color: '#FFF', fontSize: 22, fontWeight: '800', marginTop: 8 },
  adPrice: { color: '#FFF', fontSize: 15, fontWeight: '700', marginTop: 4 },
  adCompany: { color: 'rgba(255,255,255,0.9)', fontSize: 13, marginTop: 4 },
  adMessage: { color: 'rgba(255,255,255,0.85)', fontSize: 12, marginTop: 4 },
  adCallBtn: {
    marginTop: 12,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFF',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
  },
  adCallText: { color: '#111', fontSize: 13, fontWeight: '700' },
  adDots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 8 },
  adDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#CBD5E1' },
  adDotActive: { backgroundColor: GREEN, width: 18 },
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
filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 10 },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
  },
  filterChipActive: { backgroundColor: GREEN, borderColor: GREEN },
  filterChipText: { fontSize: 13, fontWeight: '600', color: '#374151' },
  filterChipTextActive: { color: '#FFFFFF' },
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