import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { SITE } from '../config/site';

const LINKS = ['about', 'features', 'how', 'faq', 'contact'];

export default function Footer() {
  const { t } = useTranslation();

  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(SITE.address)}`;
  const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(SITE.email)}`;

  return (
    <footer className="footer">
      <div className="container footer-grid">
        <div className="footer-col">
          <div className="footer-brand">
            <img src="/scrapwala-logo.png" alt="" />
            <span>{SITE.appName}</span>
          </div>
          <p>{t('hero.subtitle')}</p>
        </div>

        <div className="footer-col">
          <h3>{SITE.appName}</h3>
          {LINKS.map((id) => (
            <Link key={id} to={`/#${id}`}>
              {t(`nav.${id}`)}
            </Link>
          ))}
        </div>

        <div className="footer-col">
          <h3>{t('contact.title')}</h3>
          {SITE.address && (
            <a href={mapUrl} target="_blank" rel="noopener noreferrer">
              {SITE.address}
            </a>
          )}
          {SITE.email && (
            <a href={gmailUrl} target="_blank" rel="noopener noreferrer">
              {SITE.email}
            </a>
          )}
          {SITE.phone && (
            <a href={`tel:${SITE.phone.replace(/\s/g, '')}`}>{SITE.phone}</a>
          )}
        </div>
      </div>

      <div className="container footer-bottom">
        <span>
          © {new Date().getFullYear()} {SITE.company}. {t('footer.rights')}
        </span>
        <div className="footer-links">
          <Link to="/terms">{t('footer.terms')}</Link>
          <Link to="/privacy">{t('footer.privacy')}</Link>
        </div>
      </div>
    </footer>
  );
}