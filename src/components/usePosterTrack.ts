import { useLayoutEffect, useRef, useState } from 'react';

export function usePosterTrack() {
  const archiveRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [currentIndex, setCurrentIndex] = useState(0);

  useLayoutEffect(() => {
    const archive = archiveRef.current;
    const stage = stageRef.current;
    const track = trackRef.current;
    if (!archive || !stage || !track) return;

    const cards = Array.from(track.querySelectorAll<HTMLButtonElement>('.tm-poster-card'));
    const motion = matchMedia('(prefers-reduced-motion: no-preference) and (min-height: 480px)');
    let centers: number[] = [];
    let travel = 0;
    let hold = 0;
    let lastPosition = -1;
    let frame = 0;

    function paint() {
      if (!archive || !stage || !track || !motion.matches || !travel) return;
      const position = Math.max(0, Math.min(travel, -archive.getBoundingClientRect().top - hold));
      if (position === lastPosition) return;
      lastPosition = position;
      track.style.transform = `translate3d(${-position}px, 0, 0)`;
      const radius = stage.clientWidth / 2 + cards[0].offsetWidth / 2;
      let nearest = 0;
      cards.forEach((card, index) => {
        // A print is upright as its center crosses the center of the viewport.
        const relative = Math.max(-1, Math.min(1, (centers[index] - position) / radius));
        card.style.setProperty('--poster-offset', relative.toFixed(4));
        card.style.setProperty('--poster-layer', String(Math.round(100 * (1 - Math.abs(relative)))));
        if (Math.abs(centers[index] - position) < Math.abs(centers[nearest] - position)) nearest = index;
      });
      setCurrentIndex(nearest);
    }

    const measure = () => {
      archive.dataset.layout = motion.matches ? 'moving' : 'grid';
      lastPosition = -1;
      if (!motion.matches) {
        archive.style.removeProperty('--poster-travel');
        track.style.removeProperty('transform');
        cards.forEach(card => {
          card.style.removeProperty('--poster-offset');
          card.style.removeProperty('--poster-layer');
        });
        setCurrentIndex(0);
        return;
      }
      // Measure untransformed positions so a resize never compounds the card drift.
      const firstCenter = cards[0].offsetLeft + cards[0].offsetWidth / 2;
      centers = cards.map(card => card.offsetLeft + card.offsetWidth / 2 - firstCenter);
      travel = centers[centers.length - 1];
      // Give both end prints a short, fully centered view at the page transitions.
      hold = Math.min(96, Math.round(stage.offsetHeight * .12));
      archive.style.setProperty('--poster-travel', `${travel + hold * 2}px`);
      paint();
    };
    const schedule = () => {
      if (frame || !motion.matches) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        paint();
      });
    };
    const showFocusedCard = (event: FocusEvent) => {
      const card = event.target;
      if (!motion.matches || !(card instanceof HTMLButtonElement) || !card.matches(':focus-visible')) return;
      const index = cards.indexOf(card);
      if (index < 0) return;
      const top = window.scrollY + archive.getBoundingClientRect().top + hold + centers[index];
      window.scrollTo({ top, behavior: 'instant' });
      paint();
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    observer.observe(track);
    motion.addEventListener('change', measure);
    window.addEventListener('scroll', schedule, { passive: true });
    track.addEventListener('focusin', showFocusedCard);
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', measure);
      window.removeEventListener('scroll', schedule);
      track.removeEventListener('focusin', showFocusedCard);
      cancelAnimationFrame(frame);
    };
  }, []);

  return { archiveRef, stageRef, trackRef, currentIndex };
}
