import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { adminFetch } from '../../api/adminApi';

type News = {
  id: number;
  title: string;
  body: string;
  category: string;
  sourceName: string | null;
  link: string | null;
  status: 'published' | 'hidden';
  createdAt: string;
};

const GREEN = '#1B7F4B';

const CATEGORIES = ['Prices', 'Policy', 'Market', 'General'];

const CATEGORY_COLORS: Record<string, { bg: string; fg: string }> = {
  Prices: { bg: '#E8F5E9', fg: '#1B7F4B' },
  Policy: { bg: '#E0ECFF', fg: '#1D4ED8' },
  Market: { bg: '#FFEDD5', fg: '#C2410C' },
  General: { bg: '#E5E7EB', fg: '#374151' },
};

const catColor = (c: string) => CATEGORY_COLORS[c] ?? CATEGORY_COLORS.General;

const daysLeft = (createdAt: string) => {
  const ageDays = Math.floor((Date.now() - new Date(createdAt).getTime()) / 86400000);
  return Math.max(0, 30 - ageDays);
};

export default function NewsAdminScreen() {
  const router = useRouter();

  const [items, setItems] = useState<News[]>([]);
  const [tab, setTab] = useState<'published' | 'hidden' | 'all'>('published');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);

  // Form (used for both new and edit)
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [fTitle, setFTitle] = useState('');
  const [fBody, setFBody] = useState('');
  const [fCategory, setFCategory] = useState('General');
  const [fSource, setFSource] = useState('');
  const [fLink, setFLink] = useState('');

  const load = async () => {
    try {
      const data = await adminFetch<{ news: News[] }>('/admin/news?status=all');
      setItems(data.news);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not load news.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      load();
    }, [])
  );

  const publishedCount = items.filter((n) => n.status === 'published').length;
  const hiddenCount = items.filter((n) => n.status === 'hidden').length;
  const shown = items.filter((n) => (tab === 'all' ? true : n.status === tab));

  // ---- Open form ----
  const openNew = () => {
    setEditId(null);
    setFTitle('');
    setFBody('');
    setFCategory('General');
    setFSource('');
    setFLink('');
    setFormOpen(true);
  };

  const openEdit = (n: News) => {
    setEditId(n.id);
    setFTitle(n.title);
    setFBody(n.body);
    setFCategory(n.category);
    setFSource(n.sourceName ?? '');
    setFLink(n.link ?? '');
    setFormOpen(true);
  };

  // ---- Save (post or edit) ----
  const save = async () => {
    if (busy) return;
    try {
      setBusy(true);
      const payload = JSON.stringify({
        title: fTitle,
        body: fBody,
        category: fCategory,
        sourceName: fSource,
        link: fLink,
      });
      if (editId === null) {
        await adminFetch('/admin/news', { method: 'POST', body: payload });
      } else {
        await adminFetch(`/admin/news/${editId}`, { method: 'PUT', body: payload });
      }
      setFormOpen(false);
      Alert.alert('Done', editId === null ? 'News posted.' : 'News updated.');
    } catch (err: any) {
      Alert.alert('Check the form', err.message || 'Could not save the news.');
    } finally {
      setBusy(false);
      load();
    }
  };

  // ---- Hide / Unhide ----
  const toggleStatus = async (n: News) => {
    try {
      await adminFetch(`/admin/news/${n.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: n.status === 'published' ? 'hidden' : 'published' }),
      });
    } catch (err: any) {
      Alert.alert('Failed', err.message || 'Could not change status.');
    } finally {
      load();
    }
  };

  // ---- Delete ----
  const onDelete = (n: News) => {
    Alert.alert('Delete news', `Delete "${n.title}" permanently? This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await adminFetch(`/admin/news/${n.id}`, { method: 'DELETE' });
          } catch (err: any) {
            Alert.alert('Failed', err.message || 'Could not delete the news.');
          } finally {
            load();
          }
        },
      },
    ]);
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={GREEN} />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.back}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>News</Text>
        <TouchableOpacity onPress={openNew}>
          <Text style={styles.addText}>+ Post news</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.segmentRow}>
        {(
          [
            ['published', `Published (${publishedCount})`],
            ['hidden', `Hidden (${hiddenCount})`],
            ['all', 'All'],
          ] as const
        ).map(([key, label]) => (
          <TouchableOpacity
            key={key}
            style={[styles.segmentBtn, tab === key && styles.segmentBtnActive]}
            onPress={() => setTab(key)}
          >
            <Text style={[styles.segmentText, tab === key && styles.segmentTextActive]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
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
        <Text style={styles.note}>News is deleted automatically 30 days after it is posted.</Text>

        {shown.map((n) => {
          const c = catColor(n.category);
          const hidden = n.status === 'hidden';
          return (
            <View key={n.id} style={[styles.card, hidden && { opacity: 0.7 }]}>
              <View style={[styles.themeBar, { backgroundColor: c.fg }]} />
              <View style={styles.cardTop}>
                <Text style={[styles.catPill, { backgroundColor: c.bg, color: c.fg }]}>
                  {n.category.toUpperCase()}
                </Text>
                {hidden && <Text style={styles.hiddenPill}>HIDDEN</Text>}
              </View>

              <Text style={styles.newsTitle}>{n.title}</Text>
              <Text style={styles.bodyText} numberOfLines={3}>
                {n.body}
              </Text>
              {!!n.sourceName && <Text style={styles.small}>Source: {n.sourceName}</Text>}
              {!!n.link && (
                <Text style={styles.small} numberOfLines={1}>
                  Link: {n.link}
                </Text>
              )}
              <Text style={styles.small}>
                Posted: {new Date(n.createdAt).toLocaleString()} · deletes in {daysLeft(n.createdAt)} day(s)
              </Text>

              <View style={styles.actionRow}>
                <TouchableOpacity style={styles.greyBtn} onPress={() => openEdit(n)}>
                  <Text style={styles.greyBtnText}>Edit</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.greenBtn} onPress={() => toggleStatus(n)}>
                  <Text style={styles.greenBtnText}>{hidden ? 'Unhide' : 'Hide'}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.redBtn} onPress={() => onDelete(n)}>
                  <Text style={styles.redBtnText}>Delete</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        })}
        {shown.length === 0 && <Text style={styles.empty}>No news here.</Text>}
      </ScrollView>

      {/* Post / Edit form */}
      <Modal visible={formOpen} animationType="slide" onRequestClose={() => setFormOpen(false)}>
               <KeyboardAvoidingView style={styles.screen} behavior="padding">
          <View style={styles.header}>
            <TouchableOpacity onPress={() => setFormOpen(false)}>
              <Text style={styles.back}>Cancel</Text>
            </TouchableOpacity>
            <Text style={styles.headerTitle}>{editId === null ? 'Post news' : 'Edit news'}</Text>
            <View style={{ width: 50 }} />
          </View>

          <ScrollView
            contentContainerStyle={{ padding: 16, paddingBottom: 120 }}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.label}>Title * (3 to 150 characters)</Text>
            <TextInput
              style={styles.input}
              value={fTitle}
              onChangeText={setFTitle}
              maxLength={150}
              placeholder="e.g. PET scrap rates rise this week"
            />

            <Text style={styles.label}>Category *</Text>
            <View style={styles.rowGap}>
              {CATEGORIES.map((c) => (
                <TouchableOpacity
                  key={c}
                  style={[styles.chip, fCategory === c && styles.chipActive]}
                  onPress={() => setFCategory(c)}
                >
                  <Text style={[styles.chipText, fCategory === c && styles.chipTextActive]}>{c}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>News text * (write a short summary in your own words)</Text>
            <TextInput
              style={[styles.input, styles.bodyInput]}
              value={fBody}
              onChangeText={setFBody}
              maxLength={5000}
              multiline
              textAlignVertical="top"
              placeholder="Write the news here..."
            />

            <Text style={styles.label}>Source name (optional)</Text>
            <TextInput
              style={styles.input}
              value={fSource}
              onChangeText={setFSource}
              maxLength={80}
              placeholder="e.g. Economic Times"
            />

            <Text style={styles.label}>Link to full article (optional)</Text>
            <TextInput
              style={styles.input}
              value={fLink}
              onChangeText={setFLink}
              maxLength={500}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              placeholder="https://..."
            />

            <TouchableOpacity style={[styles.saveBtn, busy && { opacity: 0.7 }]} disabled={busy} onPress={save}>
              {busy ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <Text style={styles.saveText}>{editId === null ? 'Post news' : 'Save changes'}</Text>
              )}
            </TouchableOpacity>
            <View style={{ height: 30 }} />
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F6F8F7' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 48,
    paddingBottom: 12,
    paddingHorizontal: 16,
    backgroundColor: '#FFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E3E8E5',
  },
  back: { color: GREEN, fontSize: 16, fontWeight: '600', minWidth: 50 },
  addText: { color: GREEN, fontSize: 15, fontWeight: '700', textAlign: 'right' },
  headerTitle: { fontSize: 17, fontWeight: '700', color: GREEN },
  segmentRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 12 },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    alignItems: 'center',
  },
  segmentBtnActive: { backgroundColor: GREEN, borderColor: GREEN },
  segmentText: { fontSize: 12, fontWeight: '700', color: '#374151' },
  segmentTextActive: { color: '#FFF' },
  note: { fontSize: 12, color: '#666', marginBottom: 12 },
  card: {
    backgroundColor: '#FFF',
    borderRadius: 10,
    padding: 14,
    paddingLeft: 18,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E3E8E5',
    overflow: 'hidden',
  },
  themeBar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 5 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  catPill: {
    fontSize: 10,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    overflow: 'hidden',
  },
  hiddenPill: {
    fontSize: 10,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#FEF3C7',
    color: '#B45309',
  },
  newsTitle: { fontSize: 17, fontWeight: '700', color: '#222', marginTop: 8 },
  bodyText: { fontSize: 14, color: '#444', lineHeight: 20, marginTop: 4 },
  small: { fontSize: 12, color: '#777', marginTop: 4 },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  greenBtn: { flex: 1, backgroundColor: GREEN, borderRadius: 8, paddingVertical: 11, alignItems: 'center' },
  greenBtnText: { color: '#FFF', fontWeight: '700', fontSize: 14 },
  redBtn: {
    flex: 1,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 8,
    paddingVertical: 11,
    alignItems: 'center',
  },
  redBtnText: { color: '#C62828', fontWeight: '700', fontSize: 14 },
  greyBtn: { flex: 1, backgroundColor: '#E5E7EB', borderRadius: 8, paddingVertical: 11, alignItems: 'center' },
  greyBtnText: { color: '#374151', fontWeight: '700', fontSize: 14 },
  empty: { textAlign: 'center', color: '#666', marginTop: 40 },
  label: { fontSize: 13, fontWeight: '600', color: '#222', marginTop: 14, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: '#CCC',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 16,
    backgroundColor: '#FFF',
  },
  bodyInput: { minHeight: 140 },
  rowGap: { flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#F9FAFB',
  },
  chipActive: { borderColor: GREEN, backgroundColor: '#ECFDF5' },
  chipText: { fontSize: 13, fontWeight: '600', color: '#374151' },
  chipTextActive: { color: GREEN, fontWeight: '700' },
  saveBtn: { backgroundColor: GREEN, borderRadius: 8, paddingVertical: 14, alignItems: 'center', marginTop: 24 },
  saveText: { color: '#FFF', fontSize: 16, fontWeight: '700' },
});