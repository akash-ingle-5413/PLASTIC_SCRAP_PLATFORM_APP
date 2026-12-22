# ScrapWala — Google Play Store Launch Guide & Declarations

Before submitting `com.codeone.plasticscrap` to Google Play Console, review each section below carefully and replace bracketed placeholders (`[SUPPORT_EMAIL]`, `[COMPANY_LEGAL_NAME]`, `[COMPANY_ADDRESS]`, `[GRIEVANCE_OFFICER_NAME]`, `[CITY, STATE]`) in the legal documents.

---

## 1. Host Required Public Web URLs

Google Play requires **live, publicly accessible HTTPS URLs** (no login required):
1. **Privacy Policy URL** — e.g. `https://scrap.codeone.in/privacy-policy` (content in `privacy-policy.md`)
2. **Account Deletion URL** — e.g. `https://scrap.codeone.in/delete-account` (content in `account-deletion.md`)
3. **Terms & Conditions URL** (recommended) — e.g. `https://scrap.codeone.in/terms` (content in `terms-and-conditions.md`)

---

## 2. Google Play Console Declarations (Exact Answers Based on Codebase)

### A. App Access
- Select: **"All or some functionality is restricted"**
- Provide **test reviewer credentials** (a real active mobile number + 6-digit PIN created specifically for Google reviewers, ideally with an active Pro/Subscriber plan so reviewers can inspect Call/WhatsApp & verified features).
- **Important:** Remind reviewers that **only one device can log in at a time** per account, and include the exact steps: *Enter 10-digit mobile number → Enter 6-digit PIN → Tap Login.*

### B. Ads Declaration
- Does your app contain ads?
  - Note: The app displays **admin-managed promotional banners/ads** on the Home tab (`banners` / `My Ads` feature). Answer **"Yes, my app contains ads"** so you are fully compliant with Play Console's ads disclosure (even though you don't use AdMob/third-party ad SDKs).

### C. Content Rating (IARC Questionnaire)
- Category: **Utility, Productivity, Communication, or Other** (or Business/Marketplace).
- Violence, Sexual Content, Profanity, Controlled Substances, Gambling: **No**.
- **Users interact / share info / UGC:** **Yes** (users post buy/sell offers and product photos, and subscribers can contact sellers via Call/WhatsApp).
- **Digital purchases:** **Yes** (paid subscription plans via Razorpay).
- Expected rating: **3+ / Everyone** (set Target Audience to **18+** below).

### D. Target Audience and Content
- Target age group: **18 and over** (B2B marketplace).
- Could your store listing unintentionally appeal to children? **No**.

### E. Data Safety Form

**General questions:**
- Does your app collect or share any required user data types? **Yes**
- Is all user data collected by your app encrypted in transit? **Yes** (HTTPS to `https://scrap.codeone.in/api`)
- Do you provide a way for users to request that their data is deleted? **Yes** (In-app `Account → Delete Account` + public URL)

**Data types collected (mark Ephemeral = No, Encrypted = Yes):**

| Category | Data Type | Collected | Shared* | Required / Optional | Purpose |
| --- | --- | :---: | :---: | --- | --- |
| Personal info | Name | Yes | Yes (to paid subscribers) | Required | App functionality, Account management |
| Personal info | Email address | Yes | No | Required | App functionality, Account management |
| Personal info | Phone number | Yes | Yes (to paid subscribers) | Required | App functionality, Account management, Fraud prevention |
| Personal info | Address (business address / city / state / pin code) | Yes | No | Required (city/state); Optional (full verification address/pin) | App functionality, Account management |
| Personal info | Other info (firm name, business role, PAN, GSTIN) | Yes | No | Required (firm/role); Optional (PAN/GSTIN verification) | App functionality, Verification, Fraud prevention |
| Financial info | Purchase history (subscription plan orders/status) | Yes | No (Razorpay processes payments) | Optional (only if buying a plan) | App functionality, Account management |
| Photos and videos | Photos (product offer photos) | Yes | No (displayed on offer listings) | Optional | App functionality |
| Messages | Other in-app messages (complaints, offer notes, PIN reset request) | Yes | No | Optional | App functionality, Customer support |
| App info and performance | Device or other IDs (Expo/FCM push notification token) | Yes | No | Optional (if notifications allowed) | App functionality (notifications) |

*\*Note on "Shared": Google Play defines "sharing" carefully — data transferred solely to service providers (Razorpay, Expo/FCM) is generally NOT classified as "shared", whereas revealing a seller's name & phone number to other subscribed users on the marketplace should be disclosed transparently.*

### F. Financial Features Declaration
- ScrapWala does **not** offer loans, banking, wallets, trading/crypto, or money transfers. Select **"My app doesn't provide any financial features"** (marketplace subscription billing alone is not a regulated financial service).

### G. News App Declaration
- Even though the app has a "News" tab showing industry updates, its primary purpose is a **B2B scrap marketplace**, not a news publication. Answer **"No"** (unless you want to declare it as a news app, which requires extra publisher verification).

### H. Government Apps / Health Apps / Foreground Services
- Government app: **No**
- Health features: **No**
- Foreground services / Exact alarms / Background location: **No**

### I. Permissions Review
- `CAMERA` — Used only when the user taps **Take Photo** to photograph a product for a buy/sell offer.
- Photo Picker / `READ_MEDIA_IMAGES` — Used only when the user selects product photos from the gallery.
- `POST_NOTIFICATIONS` — Used for offer, plan, news, and admin alert notifications.
- `INTERNET` — Required to communicate with `https://scrap.codeone.in/api`.

---

## 3. Critical Policy Checks Before Submitting

1. **Google Play Payments Policy (Razorpay Caution)**
   - Your app currently uses **Razorpay (`react-native-razorpay`)** to sell digital in-app subscriptions (`Pro Plan`, which unlocks contact details, Call, and WhatsApp inside the app).
   - **Important:** Google Play requires **Google Play Billing** (or an approved User Choice Billing / regional program in India) for digital features consumed inside the app. Standard third-party checkout (Razorpay only) for digital unlocks can trigger a **rejection during review**.
   - Check India-specific **Alternative Billing / User Choice Billing** rules in Play Console (or evaluate Google Play Billing / Play Subscriptions) before production submission.
2. **Account Deletion with Active Paid Plan**
   - Your backend currently blocks in-app deletion until an active paid plan expires (`backend/src/server.ts`). Make sure your public Account Deletion page clearly documents the email deletion fallback so reviewers accept it.
3. **Android SDK / Target API Level**
   - Expo SDK 58 (`eas build`) automatically targets Google Play's current required Android API level.
4. **Signing & Upload Key**
   - Let EAS manage your Android production keystore (default). After uploading the first `.aab`, enable **Play App Signing** in Google Play Console and register the Play App Signing SHA-1/SHA-256 fingerprints in Firebase (`google-services.json`) if needed.
5. **Closed Testing Requirement (Personal Developer Accounts)**
   - If your Play Console account is a **personal** account created after Nov 2023, Google requires **12+ testers opted in continuously for 14 days** in Closed Testing before unlocking Production access. (Organization accounts skip this requirement.)

---

## 4. Store Listing Copy (Ready to Paste)

- **App Name (max 30 chars):** `ScrapWala`
- **Short Description (max 80 chars):**  
  `B2B marketplace to buy & sell plastic scrap directly with zero commission.`
- **Full Description:**  
  `ScrapWala is a simple, direct B2B marketplace built for plastic recyclers, traders, suppliers, and manufacturers across India.`
  
  `**Key Features:**`  
  `• Post Buy & Sell Offers — List plastic scrap (polymer, form, grade, colour, quantity, and price) or other industrial products with product photos.`  
  `• Zero Commission, Direct Dealing — Buyers and sellers negotiate and connect directly with no middleman fees.`  
  `• Verified Businesses — Apply for business verification (GSTIN/PAN) to earn a Verified badge and build trust.`  
  `• Daily Rates & Industry News — Stay updated with market rates and recycling news.`  
  `• Instant Alerts — Receive push notifications for relevant offers, plan updates, and admin notices.`  
  `• Safe & Secure — Single-device PIN login, encrypted HTTPS communication, and in-app account deletion.`

- **Graphics you still need to prepare for Play Console:**
  - App icon: `512 × 512` PNG (can export from `mobile-app/assets/images/icon.png`)
  - Feature graphic: `1024 × 500` PNG
  - Phone screenshots: minimum 2 (recommended 4–6, 9:16 portrait) showing Home, Offers, Post, Rates, Plans, and Account screens

---

## 5. Build Commands (APK Preview & AAB Production)

Both `preview` and `production` profiles in `mobile-app/eas.json` are already configured with:
```json
"env": {
  "EXPO_PUBLIC_API_BASE_URL": "https://scrap.codeone.in/api"
}
```
So **both `.apk` and `.aab` builds automatically embed the live server backend (`https://scrap.codeone.in/api`)**.

Run these commands from the `mobile-app` folder:

```bash
cd mobile-app

# 1. Login to Expo / EAS (one-time)
npx eas-cli@latest login

# 2. Build Preview APK (installable directly on Android phones for testing)
npx eas-cli@latest build --platform android --profile preview

# 3. Build Production AAB (upload this file to Google Play Console)
npx eas-cli@latest build --platform android --profile production
```

> **Tip:** Both commands build in the cloud on Expo's servers and give you a download link when finished (`.apk` for preview, `.aab` for production). `production` also auto-increments the remote `versionCode` every time you build.
>
> To build locally instead (requires Android Studio/JDK/SDK installed on your PC), append `--local` to either command.
