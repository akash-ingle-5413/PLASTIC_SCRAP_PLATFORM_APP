import { Link } from 'react-router-dom';
import { SITE } from '../config/site';

function Privacy() {
  return (
    <main className="legal-page">
      <div className="container">
        <h1>Privacy Policy</h1>
        <p className="legal-date">
          {SITE.appName} • Effective December 22, 2026
        </p>

        <section className="legal-section">
          <h2>1. Information We Collect</h2>
          <p>
            We collect: (a) account details you provide during registration
            (full name, mobile number, email address, firm name, business role,
            state, city, and product preferences); (b) optional business
            verification text details (GSTIN, PAN, business address, and pin
            code); (c) offers, product photos, complaints, and ads you submit;
            and (d) your Android push notification token so we can send order,
            plan, and admin alerts.
          </p>
        </section>

        <section className="legal-section">
          <h2>2. Permissions We Use</h2>
          <p>
            Camera and Photo Library permissions are used only when you choose
            to take or upload product photos for your buy/sell offers.
            Notifications permission is used only to deliver app alerts. We do
            not access your microphone, contacts, SMS, or background location.
          </p>
        </section>

        <section className="legal-section">
          <h2>3. How We Use and Protect Your Data</h2>
          <p>
            We use your data to operate your account, display offers, show
            contact details to eligible subscribers, verify businesses, process
            subscriptions via Razorpay, handle complaints, and send important
            notices. All traffic is encrypted over HTTPS. Your PIN is stored only
            as a secure hash. We do not sell your data or share it with
            third-party advertisers.
          </p>
        </section>

        <section className="legal-section">
          <h2>4. Account and Data Deletion</h2>
          <p>
            You can permanently delete your account inside the app under Account
            &rarr; <strong>Delete My Account</strong> by confirming your 6-digit
            PIN (once any active paid plan has expired). Deleting your account
            removes your profile details, offers, offer photos, verification
            records, ads, complaints, notifications, and push tokens. Limited
            payment order and plan request records are retained solely for
            accounting and legal compliance.
          </p>
        </section>

        <section className="legal-section">
          <h2>5. Contact and Support</h2>
          <p>
            For questions about your privacy rights or account deletion
            assistance, please contact the {SITE.company} support team through
            the <Link to="/#contact">Contact section</Link> on our homepage.
            {SITE.email ? ` You can also email us at ${SITE.email}.` : ''}
          </p>
        </section>

        <p className="legal-back">
          <Link to="/">&larr; Back to Home</Link>
        </p>
      </div>
    </main>
  );
}

export default Privacy;