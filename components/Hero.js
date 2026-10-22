'use client';

import { useEffect, useRef } from 'react';
import SlideToConfirm from './kokonutui/slide-to-confirm';

export default function Hero({ onStart }) {
  const heroRef = useRef(null);

  useEffect(() => {
    let attempts = 0;
    let timer;

    function mountDrape() {
      if (window.Drape && heroRef.current) {
        window.Drape.mount(heroRef.current, { wind: 0.6, interactive: true });
        return;
      }

      if (attempts < 40) {
        attempts += 1;
        timer = window.setTimeout(mountDrape, 50);
      }
    }

    mountDrape();
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <section ref={heroRef} className="drape-hero" aria-label="Welcome">
      <div className="hero-content">
        <h1 className="hero-title">Watermark <em>Studio</em></h1>
        <p className="hero-sub">Stamp every page of your PDF for free.</p>
        <SlideToConfirm
          className="landing-slider"
          label="Slide to watermark"
          confirmingLabel="Opening studio"
          doneLabel="Studio opened"
          onConfirm={async () => {
            await new Promise((resolve) => window.setTimeout(resolve, 900));
            onStart();
          }}
          resetAfter={null}
        />
      </div>
    </section>
  );
}
