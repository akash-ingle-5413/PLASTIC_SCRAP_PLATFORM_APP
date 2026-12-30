import { useTranslation } from 'react-i18next';

function About() {
  const { t } = useTranslation();

  return (
    <section id="about" className="about">
      <div className="container">
        <h2>{t('about.title')}</h2>
        <p>{t('about.text')}</p>

        <h3>{t('about.whoTitle')}</h3>
        <ul className="about-list">
          <li>{t('about.recycler')}</li>
          <li>{t('about.trader')}</li>
          <li>{t('about.manufacturer')}</li>
        </ul>
      </div>
    </section>
  );
}

export default About;