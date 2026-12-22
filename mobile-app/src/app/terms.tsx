import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';

const SECTIONS = [
  {
    title: '1. About ScrapWala',
    body: 'ScrapWala is a B2B marketplace operated by CodeOne that lets recyclers, traders, suppliers, and manufacturers post and discover offers to buy and sell plastic scrap and related products. Users must be 18 years or older and authorized to represent their business.',
  },
  {
    title: '2. No Commission, Direct Dealing',
    body: 'ScrapWala takes no commission on trades. Buyers and sellers negotiate and deal directly with each other. We do not handle payment for goods, escrow, quality inspection, or delivery, and we are not a party to any transaction between users.',
  },
  {
    title: '3. Your Account and Security',
    body: 'You register and sign in using your mobile number and a 6-digit PIN. Keep your PIN private. Only one active device session is allowed per account at a time. After 5 incorrect PIN attempts, your account is locked for 30 minutes. If you forget your PIN, you can request a reset from the CodeOne admin team.',
  },
  {
    title: '4. Free and Paid Plans',
    body: 'Registration is free. Free accounts can browse listings with limited access (poster names and contact details are hidden). Paid subscription plans unlock full contact details and Call/WhatsApp options. Subscription payments are processed securely through Razorpay.',
  },
  {
    title: '5. Offers and Acceptable Use',
    body: 'You must post accurate, genuine offers and lawful product photos. Fake offers, misleading prices, spam, abusive behaviour, prohibited goods, and phone numbers or email addresses inserted inside offer notes are not allowed. Admins may remove offers or suspend accounts that violate these rules.',
  },
  {
    title: '6. Privacy: Information We Collect',
    body: 'We collect: (a) account details you provide during registration (full name, mobile number, email address, firm name, business role, state, city, and product preferences); (b) optional business verification details (GSTIN, PAN, business address, pin code, and supporting documents); (c) offers, product photos, complaints, and ads you submit; and (d) your Android push notification token so we can send order, plan, and admin alerts.',
  },
  {
    title: '7. Permissions We Use',
    body: 'Camera and Photo Library permissions are used only when you choose to take or upload product photos for your buy/sell offers. Notifications permission is used only to deliver app alerts. We do not access your microphone, contacts, SMS, or background location.',
  },
  {
    title: '8. How We Use and Protect Your Data',
    body: 'We use your data to operate your account, display offers, show contact details to eligible subscribers, verify businesses, process subscriptions via Razorpay, handle complaints, and send important notices. All traffic is encrypted over HTTPS. Your PIN is stored only as a secure hash, and verification documents are kept in private admin-only storage. We do not sell your data or share it with third-party advertisers.',
  },
  {
    title: '9. Account and Data Deletion',
    body: 'You can permanently delete your account inside the app under Account → Delete Account by confirming your 6-digit PIN (once any active paid plan has expired). Deleting your account removes your profile details, offers, offer photos, verification records, ads, complaints, notifications, and push tokens. Limited payment order and plan request records are retained solely for accounting and legal compliance.',
  },
  {
    title: '10. Contact and Support',
    body: 'For questions about these terms, your privacy rights, or account deletion assistance, please contact the CodeOne support team using the support email published on our Google Play store listing.',
  },
];

export default function TermsScreen() {
  const router = useRouter();

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.title}>Terms & Privacy Policy</Text>
        <Text style={styles.subtitle}>ScrapWala • Effective December 22, 2026</Text>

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
  subtitle: { fontSize: 13, color: '#666', textAlign: 'center', marginBottom: 20 },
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
