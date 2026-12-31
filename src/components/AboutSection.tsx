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
    <section id="about" className="tm-about" aria-labelledby="tm-about-title" tabIndex={-1}>
      <div className="tm-about-shell">
        <header className="tm-about-heading">
          <h2 id="tm-about-title">About me</h2>
        </header>
        <div className="tm-about-spread">
          <figure className="tm-about-print">
            <img
              {...responsiveImageProps(`${import.meta.env.BASE_URL}assets/aistudio/wajood_ac0f25c9.jpg`,
                '(max-width: 700px) min(192px, 24svh, calc(100vw - 40px)), min(448px, 47svh, 38vw)')}
              alt="Wajood, Fatimah Ghani's original Urdu poetic editorial poster"
              loading="lazy"
              decoding="async"
            />
            <figcaption>Wajood · Urdu poster study</figcaption>
          </figure>
          <div className="tm-about-bio">
            <h3 className="tm-about-name">I’m Fatimah Ghani.</h3>
            <div className="tm-about-introduction">
              <p>I’m the graphic designer behind TUMANEEN. I create brand identities, packaging and posters shaped by typography, colour and culture.</p>
              <p>Urdu letterforms, expressive imagery and thoughtful print details bring character to my work. Each project is a chance to turn a story into a clear visual identity.</p>
            </div>
            <div className="tm-about-details">
              <div className="tm-about-focus">
                <h4>What I design</h4>
                <ul>
                  <li>Brand identity</li>
                  <li>Packaging</li>
                  <li>Posters &amp; editorial</li>
                </ul>
              </div>
              <div className="tm-about-approach">
                <h4>How I work</h4>
                <p>I begin with your story and audience, explore a visual direction, then refine the details into artwork for print and digital use.</p>
              </div>
            </div>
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
      </div>
    </section>
  );
}
