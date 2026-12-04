import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { usePosterTrack } from './usePosterTrack';
import './PosterSection.css';

export interface LensBloomPosterCard {
  src: string;
  roman: string;
  name: string;
  project: string;
  description: string;
  aspect: number;
}

const BASE_URL = import.meta.env.BASE_URL;

export const LENS_BLOOM_POSTERS: LensBloomPosterCard[] = [
  {
    src: `${BASE_URL}assets/aistudio/shnakht_449796d0.jpg`,
    roman: 'II',
    name: 'Shanakht (شناخت)',
    project: 'Cultural Identity · Urdu Typography',
    description:
      '“The address changed, not the identity” — neo-futurist character study set in the historic streets of Androon Lahore.',
    aspect: 0.707,
  },
  {
    src: `${BASE_URL}assets/aistudio/wajood_ac0f25c9.jpg`,
    roman: 'III',
    name: 'Wajood (وجود)',
    project: 'Poetic Editorial · Halftone Print',
    description:
      'Duotone indigo and chartreuse halftone composition meditating on presence, dignity, depth, and selfhood.',
    aspect: 0.706,
  },
  {
    src: `${BASE_URL}assets/aistudio/chai..._7ec612bc.jpg`,
    roman: 'IV',
    name: 'Chai — Ishq Kya Hai?',
    project: 'Cultural Ritual · Calligraphic Poster',
    description:
      'Expressive Urdu lettering woven around a shared cup of tea—celebrating warmth, conversation, and memory.',
    aspect: 0.707,
  },
  {
    src: `${BASE_URL}assets/aistudio/birthday_eeadee85.jpg`,
    roman: 'VII',
    name: 'Tehreem · 03 March',
    project: 'Editorial Portrait · Archway Print',
    description:
      'Luminous cobalt archway framing an intimate editorial portrait paired with heartfelt typographic blessings.',
    aspect: 0.8,
  },
  {
    src: `${BASE_URL}assets/aistudio/chill_and_mix_d3fa2d26.jpg`,
    roman: 'V',
    name: 'Chill & Mix',
    project: 'Event & Music · Visual Direction',
    description:
      'High-contrast condensed display typography layered with tropical foliage and sunlit cyan-lime color grading.',
    aspect: 0.8,
  },
  {
    src: `${BASE_URL}assets/aistudio/new_pic_4c93e253.jpg`,
    roman: 'VI',
    name: 'Retro Horizon',
    project: 'Vector Illustration · Synthwave Print',
    description:
      'Outrun golden sun, palm silhouettes, and a classic fastback poised over a neon perspective grid.',
    aspect: 1.0,
  },
  {
    src: `${BASE_URL}assets/aistudio/Group_6cd15385.jpg`,
    roman: 'VIII',
    name: 'Reality · Vol. 01',
    project: 'Kinetic Typography · Conceptual Poster',
    description:
      '“Nothing is quite what it seems” — atmospheric motion blur and repeating typographic echoes in deep noir.',
    aspect: 0.759,
  },
  {
    src: `${BASE_URL}assets/aistudio/Trying_New_Things__A_Designer_s_Collage_a361d455.jpg`,
    roman: 'I',
    name: 'Trying New Things',
    project: 'Mixed Media · Designer Manifesto',
    description:
      'Tactile torn-paper collage, archival photography, and botanical specimens exploring identity and visual stories.',
    aspect: 0.8,
  },
];

export const PosterSection: React.FC = () => {
  const [activePoster, setActivePoster] = useState<LensBloomPosterCard | null>(null);
  const { archiveRef, stageRef, trackRef, currentIndex } = usePosterTrack();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const modalOpen = activePoster !== null;

  const openPoster = (poster: LensBloomPosterCard, button: HTMLButtonElement) => {
    triggerRef.current = button;
    setActivePoster(poster);
  };

  const movePoster = (direction: number) => {
    setActivePoster((previous) => {
      if (!previous) return null;
      const index = LENS_BLOOM_POSTERS.findIndex((item) => item.src === previous.src);
      return LENS_BLOOM_POSTERS[(index + direction + LENS_BLOOM_POSTERS.length) % LENS_BLOOM_POSTERS.length];
    });
  };

  useEffect(() => {
    if (!modalOpen) return;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    const onKeyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setActivePoster(null);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        movePoster(1);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        movePoster(-1);
      }
    };

    window.addEventListener('keydown', onKeyboard);
    return () => {
      window.removeEventListener('keydown', onKeyboard);
      document.body.style.overflow = oldOverflow;
      triggerRef.current?.focus({ preventScroll: true });
    };
  }, [modalOpen]);

  const handleModalTab = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab') return;
    const controls = panelRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
    if (!controls?.length) return;
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <section id="posters" ref={archiveRef} className="tm-poster-archive" aria-labelledby="tm-ma-title">
      <div ref={stageRef} className="tm-poster-stage">
        <header className="tm-poster-heading">
          <h2 id="tm-ma-title">Poster archive</h2>
          <span className="tm-poster-count" aria-hidden="true">
            {String(currentIndex + 1).padStart(2, '0')} / {String(LENS_BLOOM_POSTERS.length).padStart(2, '0')}
          </span>
        </header>
        <div ref={trackRef} className="tm-poster-track">
          {LENS_BLOOM_POSTERS.map((poster) => (
            <button
              key={poster.src}
              className="tm-poster-card"
              type="button"
              aria-label={'View ' + poster.name + ' poster'}
              aria-haspopup="dialog"
              onClick={(event) => openPoster(poster, event.currentTarget)}
            >
              <img src={poster.src} alt="" width={Math.round(1000 * poster.aspect)} height={1000} />
              <span className="tm-poster-title">{poster.name}</span>
            </button>
          ))}
        </div>
      </div>

      {activePoster && createPortal(
        <div className="tm-ma-viewer" role="dialog" aria-modal="true" aria-labelledby="tm-ma-viewer-title">
          <button
            type="button"
            className="tm-ma-viewer-scrim"
            onClick={() => setActivePoster(null)}
            aria-label="Close poster preview"
            tabIndex={-1}
          />
          <div className="tm-ma-viewer-panel" ref={panelRef} onKeyDown={handleModalTab}>
            <div className="tm-ma-viewer-head">
              <span>PRINT ARCHIVE / {activePoster.roman}</span>
              <button type="button" ref={closeButtonRef} onClick={() => setActivePoster(null)}>
                CLOSE <X size={17} strokeWidth={1.6} aria-hidden="true" />
              </button>
            </div>
            <div className="tm-ma-viewer-body">
              <div className="tm-ma-viewer-picture">
                <img src={activePoster.src} alt={activePoster.name + ' original full-size poster'} />
              </div>
              <div className="tm-ma-viewer-notes">
                <h3 id="tm-ma-viewer-title">{activePoster.name}</h3>
                <p>{activePoster.project}</p>
                <p>{activePoster.description}</p>
                <div className="tm-ma-viewer-controls">
                  <button type="button" onClick={() => movePoster(-1)} aria-label="Previous poster">
                    <ArrowLeft size={20} strokeWidth={1.6} />
                  </button>
                  <button type="button" onClick={() => movePoster(1)} aria-label="Next poster">
                    <ArrowRight size={20} strokeWidth={1.6} />
                  </button>
                  <span>{LENS_BLOOM_POSTERS.findIndex((p) => p.src === activePoster.src) + 1} / {LENS_BLOOM_POSTERS.length}</span>
                </div>
              </div>
            </div>
          </div>
        </div>, document.body
      )}
    </section>
  );
};
