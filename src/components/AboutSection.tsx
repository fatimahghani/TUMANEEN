import { useState } from 'react';
import { ArrowDownRight, Check, Copy } from 'lucide-react';
import { studioEmail } from '../data/contact';
import { responsiveImageProps } from '../utils/responsiveImage';
import './AboutSection.css';

interface AboutSectionProps {
  onStartProject: (trigger: HTMLButtonElement) => void;
}

export function AboutSection({ onStartProject }: AboutSectionProps) {
  const [emailCopied, setEmailCopied] = useState(false);

  const handleCopyEmail = async (button: HTMLButtonElement) => {
    try {
      await navigator.clipboard.writeText(studioEmail);
      setEmailCopied(true);
      window.setTimeout(() => setEmailCopied(false), 2000);
    } catch {
      const range = document.createRange();
      range.selectNodeContents(button);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
  };

  return (
    <section id="about" className="tm-about" aria-labelledby="tm-about-title">
      <div className="tm-about-spread">
        <figure className="tm-about-print">
          <img
            {...responsiveImageProps(`${import.meta.env.BASE_URL}assets/aistudio/wajood_ac0f25c9.jpg`,
              '(max-width: 700px) min(304px, 30svh, calc(100vw - 40px)), min(496px, 47svh, 45vw)')}
            alt="Wajood, Fatimah Ghani's original Urdu poetic editorial poster"
            loading="lazy"
            decoding="async"
          />
          <figcaption>Wajood · Urdu poster study</figcaption>
        </figure>
        <div className="tm-about-bio">
          <h2 id="tm-about-title">About Fatimah</h2>
          <p>I’m Fatimah Ghani, a graphic designer. I make identities, packaging and posters shaped by type and culture.</p>
          <div className="tm-about-actions">
            <button
              type="button"
              id="tm-start-project"
              className="tm-about-start"
              aria-haspopup="dialog"
              aria-controls="contact-form"
              onClick={event => onStartProject(event.currentTarget)}
            >
              Start a project <ArrowDownRight size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="tm-about-email"
              aria-label={emailCopied ? 'Email copied' : 'Copy ' + studioEmail}
              onClick={event => handleCopyEmail(event.currentTarget)}
            >
              {studioEmail}
              {emailCopied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
