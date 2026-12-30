import { useTranslation } from 'react-i18next';
import { SITE } from '../config/site';

function Contact() {
  const { t } = useTranslation();

  // encodeURIComponent makes spaces, "/" and "," safe inside a link
  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(SITE.address)}`;
  const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(SITE.email)}`;

  return (
    <section id="contact" className="contact">
      <div className="container">
        <h2>{t('contact.title')}</h2>

        <div className="contact-list">
          {SITE.address && (
            <div className="contact-item">
              <strong>{t('contact.address')}: </strong>
              <a href={mapUrl} target="_blank" rel="noopener noreferrer">
                {SITE.address}
              </a>
            </div>
          )}

          {SITE.email && (
            <div className="contact-item">
              <strong>{t('contact.email')}: </strong>
              <a href={gmailUrl} target="_blank" rel="noopener noreferrer">
                {SITE.email}
              </a>
            </div>
          )}

          {SITE.phone && (
            <div className="contact-item">
              <strong>{t('contact.phone')}: </strong>
              <a href={`tel:${SITE.phone.replace(/\s/g, '')}`}>{SITE.phone}</a>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export default Contact;