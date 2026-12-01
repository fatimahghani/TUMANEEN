import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { documentTop } from '../utils/documentTop';
import './ProjectExitCamera.css';

interface ProjectExitCameraProps {
  children: ReactNode;
  posters: ReactNode;
}

export function ProjectExitCamera({ children, posters }: ProjectExitCameraProps) {
  const sceneRef = useRef<HTMLDivElement>(null);
  const departureRef = useRef<HTMLDivElement>(null);
  const arrivalRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const scene = sceneRef.current;
    const departure = departureRef.current;
    const arrival = arrivalRef.current;
    if (!scene || !departure || !arrival) return;

    const motion = window.matchMedia('(prefers-reduced-motion: no-preference) and (min-height: 600px)');
    let start = 0;
    let screenHeight = 0;
    let width = 0;
    let lastPan = -1;
    let frame = 0;

    const paint = () => {
      if (!motion.matches || !screenHeight) return;
      const progress = Math.min(1, Math.max(0, (window.scrollY - start) / screenHeight));
      const pan = Math.round(progress * width);
      if (pan !== lastPan) {
        scene.style.setProperty('--exit-x', `-${pan}px`);
        lastPan = pan;
      }
    };

    const schedule = () => {
      if (frame || !motion.matches) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        paint();
      });
    };

    const measure = () => {
      scene.dataset.exitMode = motion.matches ? 'pan' : 'native';
      if (!motion.matches) return;
      screenHeight = document.documentElement.clientHeight;
      width = scene.clientWidth;
      const endOfProjects = departure.offsetHeight;
      start = documentTop(scene) + endOfProjects - screenHeight;
      scene.style.setProperty('--exit-screen', `${screenHeight}px`);
      scene.style.setProperty('--exit-pin-top', `${screenHeight - endOfProjects}px`);
      paint();
    };

    const revealFocusedPanel = (event: FocusEvent) => {
      const target = event.target;
      if (!motion.matches || !(target instanceof HTMLElement) || !target.matches(':focus-visible')) return;
      const end = start + screenHeight;
      if (arrival.contains(target) && window.scrollY < end) {
        window.scrollTo({ top: end, behavior: 'instant' });
      } else if (departure.contains(target) && window.scrollY > start) {
        window.scrollTo({ top: start, behavior: 'instant' });
      }
      // The focused control must be on the correct panel before its own
      // keyboard handler measures its vertical position.
      paint();
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(departure);
    motion.addEventListener('change', measure);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', schedule, { passive: true });
    scene.addEventListener('focusin', revealFocusedPanel, true);
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', measure);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', schedule);
      scene.removeEventListener('focusin', revealFocusedPanel, true);
      cancelAnimationFrame(frame);
      delete scene.dataset.exitMode;
      scene.style.removeProperty('--exit-x');
      scene.style.removeProperty('--exit-screen');
      scene.style.removeProperty('--exit-pin-top');
    };
  }, []);

  return (
    <div className="tm-exit-sequence" ref={sceneRef}>
      <div className="tm-exit-stage">
        <div className="tm-exit-departure" ref={departureRef}>{children}</div>
        <div className="tm-exit-arrival" ref={arrivalRef}>{posters}</div>
      </div>
    </div>
  );
}
