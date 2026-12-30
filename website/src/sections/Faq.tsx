import { useState } from 'react';
import { useTranslation } from 'react-i18next';

const FAQ_NUMBERS = [1, 2, 3, 4, 5];

function Faq() {
  const { t } = useTranslation();
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  const toggleItem = (num: number) => {
    setOpenIndex((prev) => (prev === num ? null : num));
  };

  return (
    <section id="faq" className="faq">
      <div className="container">
        <h2>{t('faq.title')}</h2>

        <div className="faq-list">
          {FAQ_NUMBERS.map((num) => {
            const isOpen = openIndex === num;

            return (
              <div key={num} className="faq-item">
                <button
                  type="button"
                  className="faq-question"
                  onClick={() => toggleItem(num)}
                  aria-expanded={isOpen}
                >
                  <span>{t(`faq.q${num}`)}</span>
                  <span>{isOpen ? '−' : '+'}</span>
                </button>

                {isOpen && (
                  <div className="faq-answer">
                    <p>{t(`faq.a${num}`)}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export default Faq;