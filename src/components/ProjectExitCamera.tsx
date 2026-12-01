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
    let panDistance = 0;
    let width = 0;
    let lastPan = -1;
    let frame = 0;
    let wheelDirection = 0;
    let touchOrigin: number | null = null;

    const paint = () => {
      if (!motion.matches || !panDistance) return;
      const progress = Math.min(1, Math.max(0, (window.scrollY - start) / panDistance));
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
      // Reserve the last part of the pin for the fully visible archive.
      panDistance = screenHeight * .78;
      width = scene.clientWidth;
      const endOfProjects = departure.offsetHeight;
      start = documentTop(scene) + endOfProjects - screenHeight;
      scene.style.setProperty('--exit-screen', `${screenHeight}px`);
      scene.style.setProperty('--exit-pin-top', `${screenHeight - endOfProjects}px`);
      paint();
    };

    // When a wheel or swipe comes to rest between pages, finish in the
    // visitor's direction. Menu links, card focus and history control their
    // own destinations and never need to trigger this adjustment.
    const rememberWheel = (event: WheelEvent) => {
      touchOrigin = null;
      if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
        wheelDirection = 0;
      } else if (event.deltaY) {
        wheelDirection = Math.sign(event.deltaY);
      }
    };
    const rememberTouch = (event: TouchEvent) => {
      wheelDirection = 0;
      touchOrigin = event.touches.length === 1 ? window.scrollY : null;
    };
    const settleGesture = (event: Event) => {
      if (event.target !== document) return;
      const y = window.scrollY;
      const direction = touchOrigin === null ? wheelDirection : Math.sign(y - touchOrigin);
      wheelDirection = 0;
      touchOrigin = null;
      const arrivalY = start + panDistance;
      if (!direction || !motion.matches || y <= start || y >= arrivalY) return;
      window.scrollTo({ top: direction > 0 ? Math.ceil(arrivalY) : start, behavior: 'smooth' });
    };

    const revealFocusedPanel = (event: FocusEvent) => {
      wheelDirection = 0;
      touchOrigin = null;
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
    scene.addEventListener('wheel', rememberWheel, { passive: true });
    scene.addEventListener('touchstart', rememberTouch, { passive: true });
    document.addEventListener('scrollend', settleGesture);
    const observer = new ResizeObserver(measure);
    observer.observe(departure);
    motion.addEventListener('change', measure);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', schedule, { passive: true });
    scene.addEventListener('focusin', revealFocusedPanel, true);
    return () => {
      observer.disconnect();
      scene.removeEventListener('wheel', rememberWheel);
      scene.removeEventListener('touchstart', rememberTouch);
      document.removeEventListener('scrollend', settleGesture);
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
