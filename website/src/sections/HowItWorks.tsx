import { useTranslation } from 'react-i18next';

const STEPS = ['step1', 'step2', 'step3'];

function HowItWorks() {
  const { t } = useTranslation();

  return (
    <section id="how" className="how">
      <div className="container">
        <h2>{t('how.title')}</h2>

        <div className="steps-grid">
          {STEPS.map((step, index) => (
            <div key={step} className="step-card">
              <div className="step-number">{index + 1}</div>
              <h3>{t(`how.${step}.title`)}</h3>
              <p>{t(`how.${step}.text`)}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default HowItWorks;