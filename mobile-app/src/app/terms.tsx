import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';

const SECTIONS = [
  {
    title: '1. About the platform',
    body: 'Plastic Scrap Platform lets recyclers, traders, suppliers and manufacturers post and find offers to buy and sell plastic scrap. At present only plastic material is supported.',
  },
  {
    title: '2. No commission, direct dealing',
    body: 'The platform takes no commission. Buyers and sellers deal directly with each other. We do not handle payment for goods, escrow or delivery, and we are not a party to any deal.',
  },
  {
    title: '3. Your account and PIN',
    body: 'You log in with your mobile number and a 6-digit PIN. Keep your PIN private. One account can be logged in on one device at a time. After 5 wrong PIN attempts the account is locked for 30 minutes. If you forget your PIN, you can ask the admin team to reset it.',
  },
  {
    title: '4. Free and paid access',
    body: 'Anyone can register free. Free accounts have limited access: names and mobile numbers are hidden. A paid plan shows full details and allows contact with other members.',
  },
  {
    title: '5. Your offers',
    body: 'You must post true and accurate offers. Fake offers, wrong prices, spam, abusive behaviour, and phone numbers or email addresses typed into offer notes are not allowed. The admin team may remove offers or block accounts that break these rules.',
  },
  {
    title: '6. Privacy: what we collect',
    body: 'We collect the details you give us when you register (name, mobile number, email, firm name, business type, state and city) and, when you apply for verification, your business documents.',
  },
  {
    title: '7. Privacy: how we use it',
    body: 'We use your details to run your account, show your profile to subscribed members, verify your business and send you notices. Your PIN is stored only in a protected, hashed form. Verification documents are kept in private storage and are visible only to the admin team. We do not share your data with advertisers.',
  },
  {
    title: '8. Help and support',
    body: 'For any question about these terms or your data, contact the CodeOne support team.',
  },
];

export default function TermsScreen() {
  const router = useRouter();

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.title}>Terms and Privacy</Text>
        <Text style={styles.subtitle}>Please read before you register</Text>

        {SECTIONS.map((s) => (
          <View key={s.title} style={styles.section}>
            <Text style={styles.heading}>{s.title}</Text>
            <Text style={styles.body}>{s.body}</Text>
          </View>
        ))}

        <TouchableOpacity style={styles.button} onPress={() => router.back()}>
          <Text style={styles.buttonText}>Close</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const GREEN = '#1B7F4B';

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFFFF' },
  container: { padding: 24, paddingTop: 52, paddingBottom: 40 },
  title: { fontSize: 24, fontWeight: '700', color: GREEN, textAlign: 'center' },
  subtitle: { fontSize: 14, color: '#666', textAlign: 'center', marginBottom: 20 },
  section: { marginBottom: 16 },
  heading: { fontSize: 15, fontWeight: '700', color: '#222', marginBottom: 4 },
  body: { fontSize: 14, color: '#444', lineHeight: 21 },
  button: {
    backgroundColor: GREEN,
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 12,
  },
  buttonText: { color: '#FFF', fontSize: 16, fontWeight: '700' },
});