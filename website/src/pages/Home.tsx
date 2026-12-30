import Hero from '../sections/Hero';
import About from '../sections/About';
import Features from '../sections/Features';
import HowItWorks from '../sections/HowItWorks';
import Faq from '../sections/Faq';
import Contact from '../sections/Contact';

function Home() {
  return (
    <main>
      <Hero />
      <About />
      <Features />
      <HowItWorks />
      <Faq />
      <Contact />
    </main>
  );
}

export default Home;