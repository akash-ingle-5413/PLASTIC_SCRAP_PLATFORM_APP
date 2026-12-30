import { useTranslation } from 'react-i18next';

// Each key must match a card inside "features" in en.json, hi.json and mr.json
const FEATURE_KEYS = [
  'offers',
  'commission',
  'contact',
  'rates',
  'news',
  'verified',
  'alerts',
  'ads',
  'help',
];

function Features() {
  const { t } = useTranslation();

  return (
    <section id="features" className="features">
      <div className="container">
        <h2>{t('features.title')}</h2>

        <div className="features-grid">
          {FEATURE_KEYS.map((key) => (
            <div key={key} className="feature-card">
              <h3>{t(`features.${key}.title`)}</h3>
              <p>{t(`features.${key}.text`)}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default Features;