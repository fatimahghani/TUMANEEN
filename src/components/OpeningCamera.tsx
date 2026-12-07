import React, { useLayoutEffect, useRef } from 'react';
import { ExplorerSky } from './ExplorerSky';
import { documentTop } from '../utils/documentTop';
import { WALK_END, type ExplorerScroll } from './ExplorerForeground';
import './OpeningCamera.css';

interface OpeningCameraProps {
  home: (scroll: ExplorerScroll) => React.ReactNode;
  children: React.ReactNode;
}

export const OpeningCamera: React.FC<OpeningCameraProps> = ({ home, children }) => {
  const explorer = useRef<ExplorerScroll>({ progress: 0 });
  const sceneRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const homeRef = useRef<HTMLDivElement>(null);
  const projectsRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const scene = sceneRef.current, world = worldRef.current;
    const cover = homeRef.current, projects = projectsRef.current;
    if (!scene || !world || !cover || !projects) return;
    const motion = window.matchMedia('(prefers-reduced-motion: no-preference) and (min-height: 600px)');
    let start = 0, distance = 0, width = 0, frame = 0;

    const clear = () => {
      world.style.removeProperty('transform');
      projects.style.removeProperty('transform');
      scene.style.removeProperty('--camera-sky-x');
      scene.style.removeProperty('--camera-height');
      scene.style.removeProperty('--camera-viewport-height');
      scene.style.removeProperty('--camera-sky-height');
    };
    const paint = () => {
      const progress = distance ? Math.max(0, Math.min(1, (window.scrollY - start) / distance)) : 0;
      if (progress !== explorer.current.progress) {
        explorer.current.progress = progress;
        explorer.current.draw?.(progress);
      }
      if (!motion.matches || !distance) {
        clear();
        return;
      }
      // The explorer clears the cover before the camera turns toward Projects.
      const panProgress = Math.max(0, Math.min(1, (progress - WALK_END) / (.78 - WALK_END)));
      const pan = Math.round(panProgress * width);
      world.style.transform = `translate3d(${-pan}px, 0, 0)`;
      scene.style.setProperty('--camera-sky-x', `${-pan * .4}px`);
    };
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        paint();
      });
    };
    const measure = () => {
      scene.dataset.cameraMode = motion.matches ? 'pan' : 'native';
      start = documentTop(scene);
      distance = cover.offsetHeight;
      width = scene.clientWidth;
      // Keep Projects' logical document start after the full opening scroll,
      // while placing it alongside Home for the opening camera movement.
      if (motion.matches) {
        projects.style.transform = `translate3d(${width}px, ${-distance}px, 0)`;
        const contentHeight = Math.max(distance, projects.offsetHeight);
        // The pin outlasts the pan, keeping the full arrival screen visible.
        // At the original section anchor its bottom meets the sequence bottom,
        // and CSS releases the project column into natural vertical scrolling.
        scene.style.setProperty('--camera-viewport-height', `${contentHeight}px`);
        scene.style.setProperty('--camera-height', `${distance + contentHeight}px`);
        scene.style.setProperty('--camera-sky-height', `${cover.firstElementChild?.clientHeight ?? distance}px`);
      }
      paint();
    };
    const revealFocusedPanel = (event: FocusEvent) => {
      if (!motion.matches || !(event.target instanceof HTMLElement) || !event.target.matches(':focus-visible')) return;
      if (cover.contains(event.target) && window.scrollY > start + 1) {
        window.scrollTo({ top: start, behavior: 'instant' });
      } else if (projects.contains(event.target) && window.scrollY < start + distance - 1) {
        window.scrollTo({ top: start + distance, behavior: 'instant' });
      } else return;
      paint();
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(cover);
    observer.observe(projects);
    observer.observe(scene);
    motion.addEventListener('change', measure);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', schedule, { passive: true });
    // Reveal the right-hand panel before its cards handle vertical focus.
    scene.addEventListener('focusin', revealFocusedPanel, true);
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', measure);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', schedule);
      scene.removeEventListener('focusin', revealFocusedPanel, true);
      cancelAnimationFrame(frame);
      clear();
      delete scene.dataset.cameraMode;
    };
  }, []);

  return (
    <div className="tm-camera-sequence" ref={sceneRef}>
      <div className="tm-camera-viewport">
        <div className="tm-camera-space" aria-hidden="true">
          <ExplorerSky panorama />
        </div>
        <div className="tm-camera-world" ref={worldRef}>
          <div id="home" className="tm-camera-home" ref={homeRef}>{home(explorer.current)}</div>
          <div className="tm-camera-projects" ref={projectsRef}>{children}</div>
        </div>
      </div>
    </div>
  );
};
