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
                '(max-width: 700px) min(192px, 24svh, calc(100vw - 40px)), min(416px, 47svh, 38vw)')}
              alt="Wajood, Fatimah Ghani's original Urdu poetic editorial poster"
              loading="lazy"
              decoding="async"
            />
            <figcaption>Wajood · Urdu poster study</figcaption>
          </figure>
          <div className="tm-about-bio">
            <h3 className="tm-about-name">I’m Fatimah Ghani.</h3>
            <p className="tm-about-role">Creative designer · Web, brand &amp; visual design</p>
            <div className="tm-about-introduction">
              <p>I’m a creative designer and the person behind TUMANEEN. I work across web design, branding, posters and visual communication, turning ideas into designs that feel expressive, purposeful and clear. My work moves between digital and print, from a website’s visual style to a complete brand identity.</p>
              <p>I design website layouts, logos, colour palettes, typography, posters, packaging and other visual content. I look at how these elements work together to tell a story and create a consistent experience.</p>
              <p>Expressive type, imagery, colour and cultural references give each project its own character. Whether it’s a single poster or a wider visual identity, I aim to make the design engaging, easy to understand and true to the idea behind it.</p>
            </div>
            <div className="tm-about-details">
              <div className="tm-about-focus">
                <h4>What I design</h4>
                <ul>
                  <li>Web design</li>
                  <li>Branding &amp; identity</li>
                  <li>Posters &amp; editorial</li>
                  <li>Packaging</li>
                  <li>Digital &amp; print visuals</li>
                </ul>
              </div>
              <div className="tm-about-approach">
                <h4>How I work</h4>
                <p>I begin with your goals, audience and references. We explore a visual direction, then develop and refine the details through feedback so the finished design works across the formats you need.</p>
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
