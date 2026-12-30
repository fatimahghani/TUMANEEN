import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import './ProcessSection.css';

const STEPS = [
  {
    title: 'Discovery',
    description: 'We talk about your goals and audience, then gather visual references.',
    outcome: 'A clear brief and moodboard',
    image: 'discovery',
    alt: 'A space explorer examines a stone through a magnifying glass.',
  },
  {
    title: 'Direction',
    description: 'I sketch two or three visual directions, and we choose one to develop.',
    outcome: 'A chosen creative direction',
    image: 'strategy',
    alt: 'A gloved hand plots a course with drafting dividers.',
  },
  {
    title: 'Design',
    description: 'I bring the direction to life through the logo, colour, typography and layouts.',
    outcome: 'A cohesive visual identity',
    image: 'design',
    alt: 'A hand aligns a red star cut from paper.',
  },
  {
    title: 'Refine',
    description: 'We review the designs on mockups and fine-tune the details together.',
    outcome: 'Refined designs, ready for approval',
    image: 'build',
    alt: 'Tweezers position a red dish on a model space lander.',
  },
  {
    title: 'Launch',
    description: 'I prepare the final artwork and organise your files for print and digital use.',
    outcome: 'Ready-to-use brand files',
    image: 'launch',
    alt: 'A rocket lifts off above a billowing plume.',
  },
];

const IMAGE_ROOT = `${import.meta.env.BASE_URL}assets/process/`;
const LAST_STEP = STEPS.length - 1;
const MOVING_LAYOUT = '(prefers-reduced-motion: no-preference) and (min-width: 768px) and (min-height: 480px), (prefers-reduced-motion: no-preference) and (max-width: 767px) and (min-height: 680px)';
const clampUnit = (value: number) => Math.max(0, Math.min(1, value));
const stepNumber = (n: number) => String(n).padStart(2, '0');

export function ProcessSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [activeStep, setActiveStep] = useState(0);

  useLayoutEffect(() => {
    const section = sectionRef.current;
    const stage = stageRef.current;
    const track = trackRef.current;
    if (!section || !stage || !track) return;

    const frames = Array.from(track.querySelectorAll<HTMLElement>('.tm-process-frame'));
    const moving = matchMedia(MOVING_LAYOUT);
    const portraitStack = matchMedia('(max-width: 767px)');
    let travel = 0;
    let width = 0;
    let raf = 0;
    let previous = -1;

    const paint = () => {
      raf = 0;
      const top = section.getBoundingClientRect().top;
      if (!moving.matches || !travel) {
        // In reading mode the articles have their natural heights.
        const line = window.innerHeight * .5;
        const index = frames.findIndex(frame => frame.getBoundingClientRect().bottom > line);
        const current = index === -1 ? LAST_STEP : index;
        if (current !== previous) {
          setActiveStep(current);
          previous = current;
        }
        return;
      }

      const position = clampUnit(-top / travel) * LAST_STEP;
      if (position === previous) return;
      previous = position;

      const index = Math.floor(position);
      // Let each step settle briefly around its natural scroll destination.
      const t = clampUnit((position - index - .12) / .76);
      const slide = index + t * t * (3 - 2 * t);
      setActiveStep(Math.round(slide));
      stage.style.setProperty('--process-progress', String((slide + 1) / STEPS.length));

      if (portraitStack.matches) {
        frames.forEach((frame, i) => {
          const covered = clampUnit(slide - i);
          frame.style.setProperty('--process-rise', `${100 * clampUnit(i - slide)}%`);
          frame.style.setProperty('--process-depth', String(1 - .045 * covered));
          frame.style.setProperty('--process-shade', String(.26 * covered));
        });
      } else {
        track.style.setProperty('--process-x', `${-slide * width}px`);
      }
    };

    const measure = () => {
      previous = -1;
      width = stage.clientWidth;
      travel = section.offsetHeight - stage.offsetHeight;
      paint();
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(paint);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    observer.observe(section);
    moving.addEventListener('change', measure);
    portraitStack.addEventListener('change', measure);
    window.addEventListener('scroll', schedule, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      moving.removeEventListener('change', measure);
      portraitStack.removeEventListener('change', measure);
      window.removeEventListener('scroll', schedule);
    };
  }, []);

  const goTo = (index: number) => {
    const section = sectionRef.current;
    const stage = stageRef.current;
    if (!section || !stage || index < 0 || index > LAST_STEP) return;
    if (!matchMedia(MOVING_LAYOUT).matches) {
      trackRef.current?.children[index]?.scrollIntoView({ block: 'start', behavior: 'instant' });
      return;
    }
    const top = window.scrollY + section.getBoundingClientRect().top;
    const travel = section.offsetHeight - stage.offsetHeight;
    window.scrollTo({ top: top + travel * index / LAST_STEP, behavior: 'smooth' });
  };

  return (
    <section ref={sectionRef} id="process" className="tm-process" aria-labelledby="tm-process-title"
      data-active-step={activeStep + 1} style={{ '--process-steps': STEPS.length } as CSSProperties}>
      <h2 id="tm-process-title" className="sr-only">Process</h2>
      <div ref={stageRef} className="tm-process-stage">
        <div className="tm-process-window">
          <div ref={trackRef} className="tm-process-track">
            {STEPS.map((step, index) => (
              <article key={step.image} className="tm-process-frame" aria-labelledby={`tm-step-${step.image}`}>
                <picture className="tm-process-picture">
                  <img src={`${IMAGE_ROOT}space-${step.image}.webp`}
                    alt={step.alt} width={1536} height={1024} loading="lazy" decoding="async" />
                </picture>
                <div className="tm-process-caption">
                  <div className="tm-process-kicker"><span>{stepNumber(index + 1)}</span><span>My process</span></div>
                  <h3 id={`tm-step-${step.image}`}>{step.title}</h3>
                  <p className="tm-process-description">{step.description}</p>
                  <div className="tm-process-outcome"><span>What you get</span><strong>{step.outcome}</strong></div>
                </div>
              </article>
            ))}
          </div>
        </div>
        <div className="tm-process-controls">
          <span className="tm-process-scroll-hint" aria-hidden="true">Scroll to explore</span>
          <div className="tm-process-progress" aria-hidden="true"><span /></div>
          <button type="button" aria-label="Previous process step"
            disabled={activeStep === 0} onClick={() => goTo(activeStep - 1)}>
            <ArrowLeft size={18} aria-hidden="true" />
          </button>
          <span className="tm-process-count" aria-live="polite" aria-atomic="true">
            <span className="sr-only">Step </span>{stepNumber(activeStep + 1)} / {stepNumber(STEPS.length)}
          </span>
          <button type="button" aria-label="Next process step"
            disabled={activeStep === LAST_STEP} onClick={() => goTo(activeStep + 1)}>
            <ArrowRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
