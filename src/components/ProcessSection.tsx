import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { responsiveImageProps } from '../utils/responsiveImage';
import './ProcessSection.css';

const STEPS = [
  {
    key: 'discovery', title: 'Discovery', headline: 'Start with your story.',
    description: 'We talk about your goals and audience, then gather visual references.',
    outcome: 'A clear brief and moodboard',
    alt: 'An open research notebook, a magnifying glass and paper colour swatches.',
  },
  {
    key: 'direction', title: 'Direction', headline: 'Find the right direction.',
    description: 'I explore two or three visual directions, and we choose one to develop.',
    outcome: 'A chosen creative direction',
    alt: 'Drafting dividers beside two sketched logo directions and colour samples.',
  },
  {
    key: 'design', title: 'Design', headline: 'Shape the identity.',
    description: 'I bring the direction to life through the logo, colour, typography and layouts.',
    outcome: 'A cohesive visual identity',
    alt: 'A burgundy paper star beside an Aa type specimen and colour swatches.',
  },
  {
    key: 'refine', title: 'Refine', headline: 'Make every detail count.',
    description: 'We review the designs on mockups and fine-tune the details together.',
    outcome: 'Refined designs, ready for approval',
    alt: 'A printed logo proof, a pencil and an eraser for the final refinements.',
  },
  {
    key: 'launch', title: 'Launch', headline: 'Ready for the world.',
    description: 'I prepare the final artwork and organise your files for print and digital use.',
    outcome: 'Ready-to-use brand files',
    alt: 'A closed project envelope with a rocket stamp and finished brand cards.',
  },
];

const IMAGE_ROOT = `${import.meta.env.BASE_URL}assets/process/`;
const COMPACT_LAYOUT = '(max-width: 767px)';
const stepNumber = (index: number) => String(index + 1).padStart(2, '0');

export function ProcessSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [activeStep, setActiveStep] = useState(0);
  const [compact, setCompact] = useState(false);
  const [loadArtwork, setLoadArtwork] = useState(false);

  useEffect(() => {
    const media = window.matchMedia(COMPACT_LAYOUT);
    const update = () => setCompact(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    if (!('IntersectionObserver' in window)) {
      setLoadArtwork(true);
      return;
    }
    // Prepare the other files as the archive approaches, before a tab is opened.
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      setLoadArtwork(true);
      observer.disconnect();
    }, { rootMargin: '600px' });
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next: number;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowRight': next = (index + 1) % STEPS.length; break;
      case 'ArrowUp':
      case 'ArrowLeft': next = (index + STEPS.length - 1) % STEPS.length; break;
      case 'Home': next = 0; break;
      case 'End': next = STEPS.length - 1; break;
      default: return;
    }
    event.preventDefault();
    setActiveStep(next);
    tabRefs.current[next]?.focus({ preventScroll: true });
  };

  return (
    <section ref={sectionRef} id="process" className="tm-process"
      aria-labelledby="tm-process-title" data-active-step={activeStep + 1}>
      <h2 id="tm-process-title" className="sr-only">Process</h2>
      <div className="tm-process-stage">
        <div className="tm-process-tabs" role="tablist" aria-label="Design process stages"
          aria-orientation={compact ? 'horizontal' : 'vertical'}>
          {STEPS.map((step, index) => (
            <button key={step.key} ref={element => { tabRefs.current[index] = element; }}
              className="tm-process-tab" id={`tm-process-tab-${step.key}`} type="button"
              role="tab" aria-selected={activeStep === index}
              aria-controls={`tm-process-panel-${step.key}`} tabIndex={activeStep === index ? 0 : -1}
              onPointerEnter={event => {
                if (event.pointerType === 'mouse') setActiveStep(index);
              }}
              onClick={() => setActiveStep(index)} onKeyDown={event => handleTabKeyDown(event, index)}>
              <span className="tm-process-tab-number" aria-hidden="true">{stepNumber(index)}</span>
              <span>{step.title}</span>
            </button>
          ))}
        </div>
        <div className="tm-process-sheet">
          {STEPS.map((step, index) => (
            <article key={step.key} className="tm-process-frame" id={`tm-process-panel-${step.key}`}
              role="tabpanel" aria-labelledby={`tm-process-tab-${step.key}`}
              tabIndex={activeStep === index ? 0 : -1} hidden={activeStep !== index} data-step={step.key}>
              <div className="tm-process-caption">
                <div className="tm-process-kicker" aria-hidden="true">{stepNumber(index)}</div>
                <h3>{step.headline}</h3>
                <p className="tm-process-description">{step.description}</p>
                <div className="tm-process-outcome">
                  <span>What you get</span>
                  <strong>{step.outcome}</strong>
                </div>
              </div>
              <picture className="tm-process-picture">
                <img {...responsiveImageProps(`${IMAGE_ROOT}archive-${step.key}.webp`, '(max-width: 480px) calc(100vw - 80px), 352px')} alt={step.alt}
                  loading={loadArtwork ? 'eager' : 'lazy'} decoding="async" />
              </picture>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
