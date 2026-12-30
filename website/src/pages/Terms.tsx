import { Link } from 'react-router-dom';
import { SITE } from '../config/site';

function Terms() {
  return (
    <main className="legal-page">
      <div className="container">
        <h1>Terms of Service</h1>
        <p className="legal-date">
          {SITE.appName} • Effective December 22, 2026
        </p>

        <section className="legal-section">
          <h2>1. About ScrapWala</h2>
          <p>
            ScrapWala is a B2B marketplace operated by {SITE.company} that lets
            recyclers, traders, suppliers, and manufacturers post and discover
            offers to buy and sell plastic scrap and related products. Users
            must be 18 years or older and authorized to represent their
            business.
          </p>
        </section>

        <section className="legal-section">
          <h2>2. No Commission, Direct Dealing</h2>
          <p>
            ScrapWala takes no commission on trades. Buyers and sellers
            negotiate and deal directly with each other. We do not handle
            payment for goods, escrow, quality inspection, or delivery, and we
            are not a party to any transaction between users.
          </p>
        </section>

        <section className="legal-section">
          <h2>3. Your Account and Security</h2>
          <p>
            You register and sign in using your mobile number and a 6-digit PIN.
            Keep your PIN private. Only one active device session is allowed per
            account at a time. After 5 incorrect PIN attempts, your account is
            locked for 30 minutes. If you forget your PIN, you can reset it
            using email OTP or request a reset from the {SITE.company} admin
            team.
          </p>
        </section>

        <section className="legal-section">
          <h2>4. Free and Paid Plans</h2>
          <p>
            Registration is free. Free accounts can browse listings with limited
            access (poster names and contact details are hidden). Paid
            subscription plans unlock full contact details and Call/WhatsApp
            options. Subscription payments are processed securely through
            Razorpay.
          </p>
        </section>

        <section className="legal-section">
          <h2>5. Offers and Acceptable Use</h2>
          <p>
            You must post accurate, genuine offers and lawful product photos.
            Fake offers, misleading prices, spam, abusive behaviour, prohibited
            goods, and phone numbers or email addresses inserted inside offer
            notes are not allowed. Admins may remove offers or suspend accounts
            that violate these rules.
          </p>
        </section>

        <section className="legal-section">
          <h2>6. Contact and Support</h2>
          <p>
            For questions about these terms, please contact the {SITE.company}{' '}
            support team through the <Link to="/#contact">Contact section</Link>{' '}
            on our homepage.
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

export default Terms;