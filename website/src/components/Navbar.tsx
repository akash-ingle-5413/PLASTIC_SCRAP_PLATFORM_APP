import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { SITE } from '../config/site';
import { LANGUAGES } from '../i18n';

// Each id must match the id of a section on the home page
const MENU = ['about', 'features', 'how', 'faq', 'contact'];
const ADMIN_LOGIN_URL =
  import.meta.env.VITE_ADMIN_LOGIN_URL || 'http://localhost:5174/login';

export default function Navbar() {
  const { t, i18n } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);

  const closeMenu = () => setIsOpen(false);

  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <Link to="/" className="brand" onClick={closeMenu}>
          <img src="/scrapwala-logo.png" alt="" />
          <span>{SITE.appName}</span>
        </Link>

        <button
          type="button"
          className="menu-toggle"
          onClick={() => setIsOpen((open) => !open)}
          aria-expanded={isOpen}
          aria-label="Menu"
        >
          {isOpen ? '✕' : '☰'}
        </button>

        <div className={isOpen ? 'nav-panel open' : 'nav-panel'}>
          <nav className="menu">
            {MENU.map((id) => (
              <Link key={id} to={`/#${id}`} onClick={closeMenu}>
                {t(`nav.${id}`)}
              </Link>
            ))}
          </nav>

          <div className="languages">
            {LANGUAGES.map((language) => (
              <button
                key={language.code}
                type="button"
                lang={language.code}
                className={i18n.language === language.code ? 'active' : ''}
                aria-pressed={i18n.language === language.code}
                onClick={() => {
                  i18n.changeLanguage(language.code);
                  closeMenu();
                }}
              >
                {language.label}
              </button>
            ))}

            <a
              href={ADMIN_LOGIN_URL}
              className="download-btn"
              style={{ padding: '5px 12px', fontSize: '0.85rem' }}
            >
              Admin Login
            </a>
          </div>
        </div>
      </div>
    </header>
  );
}