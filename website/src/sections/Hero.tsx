import { useTranslation } from 'react-i18next';
import DownloadButton from '../components/DownloadButton';

function Hero() {
  const { t } = useTranslation();

  return (
    <section className="hero">
      <div className="container hero-inner">
        <div className="hero-text">
          <h1>{t('hero.title')}</h1>
          <p>{t('hero.subtitle')}</p>
          <DownloadButton />
        </div>

        <div className="hero-image">
          <img src="/scrapwala-logo.png" alt="ScrapWala logo" />
        </div>
      </div>
    </section>
  );
}

export default Hero;