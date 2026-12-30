import { useTranslation } from 'react-i18next';
import { SITE } from '../config/site';

export default function DownloadButton() {
  const { t } = useTranslation();

  // No link yet: show a button that cannot be clicked
  if (!SITE.playStoreLink) {
    return (
      <button type="button" className="download-btn" disabled>
        {t('hero.download')}
      </button>
    );
  }

  return (
    <a
      className="download-btn"
      href={SITE.playStoreLink}
      target="_blank"
      rel="noreferrer"
    >
      {t('hero.downloadNow')}
    </a>
  );
}