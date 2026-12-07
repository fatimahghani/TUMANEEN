import { useEffect, useRef } from 'react';
import type { ExplorerRenderer } from './explorerRenderer';

export interface ExplorerScroll {
  progress: number;
  draw?: (progress: number) => void;
}

const ASSETS = import.meta.env.BASE_URL + 'assets/explorer/';
const PLATE_WIDTH = 2169;
const SEATED_X = 1405;
const PIXELS_PER_METRE = 391;
const STRIDE = .86 * PIXELS_PER_METRE;
const RISE_END = .14;
export const WALK_END = .36;

const clamp = (value: number) => Math.max(0, Math.min(1, value));

export function ExplorerForeground({ scroll }: { scroll: ExplorerScroll }) {
  const cropRef = useRef<HTMLDivElement>(null);
  const plateRef = useRef<HTMLDivElement>(null);
  const ledgeRef = useRef<HTMLDivElement>(null);
  const actorRef = useRef<HTMLDivElement>(null);
  const shadowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const crop = cropRef.current;
    const plate = plateRef.current;
    const ledge = ledgeRef.current;
    const actor = actorRef.current;
    const shadow = shadowRef.current;
    if (!crop || !plate || !ledge || !actor || !shadow) return;
    const motion = matchMedia('(prefers-reduced-motion: no-preference)');
    let controller: AbortController | undefined;
    let renderer: ExplorerRenderer | undefined;
    let scale = 1, travel = 0;

    const draw = (progress: number) => {
      if (!renderer) return;
      const stand = clamp(progress / RISE_END);
      const walk = clamp((progress - RISE_END) / (WALK_END - RISE_END));
      // Start the first step gently, then match each stride to ground distance.
      const distance = travel * (walk < .15 ? walk * walk / .2775 : (walk - .075) / .925);
      const x = SEATED_X + distance;
      const y = ledgeHeight(x);
      actor.style.transform = `translate3d(${x * scale}px, ${y * scale}px, 0) translate(-50%, -97%)`;
      shadow.style.transform = `translate3d(${(x + 14) * scale}px, ${(y + 1) * scale}px, 0) translate(-50%, -45%) rotate(7deg)`;
      actor.style.visibility = shadow.style.visibility = walk === 1 ? 'hidden' : '';
      if (walk < 1) renderer.setPose(stand, distance / STRIDE);
    };
    const measure = () => {
      scale = plate.clientWidth / PLATE_WIDTH;
      if (!scale) return;
      // Include half the model frame so even the trailing boot clears the cover.
      const rightEdge = (crop.clientWidth - plate.offsetLeft) / scale;
      travel = Math.max(0, rightEdge + PIXELS_PER_METRE * .8 - SEATED_X);
      draw(scroll.progress);
    };
    const stop = () => {
      crop.dataset.explorer = 'still';
      scroll.draw = undefined;
      controller?.abort();
      controller = undefined;
      renderer?.dispose();
      renderer = undefined;
      actor.replaceChildren();
    };
    const start = async () => {
      stop();
      if (!motion.matches) return;
      const request = new AbortController();
      controller = request;
      try {
        const rock = new Image();
        rock.src = ASSETS + 'explorer-ledge.webp';
        const [module] = await Promise.all([import('./explorerRenderer'), rock.decode()]);
        if (request.signal.aborted) return;
        const canvas = document.createElement('canvas');
        actor.replaceChildren(canvas);
        const next = await module.createExplorerRenderer(canvas, ASSETS + 'explorer.glb', stop, request.signal);
        if (request.signal.aborted) { next.dispose(); return; }
        renderer = next;
        ledge.style.backgroundImage = `url("${rock.src}")`;
        scroll.draw = draw;
        measure();
        crop.dataset.explorer = 'ready';
      } catch {
        if (!request.signal.aborted) stop();
      }
    };
    const observer = new ResizeObserver(measure);
    observer.observe(plate);
    observer.observe(crop);
    motion.addEventListener('change', start);
    void start();
    return () => {
      motion.removeEventListener('change', start);
      observer.disconnect();
      stop();
    };
  }, [scroll]);

  return (
    <div className="tm-explorer-foreground-crop" ref={cropRef} data-explorer="still" aria-hidden="true">
      <div className="tm-explorer-plate" ref={plateRef}>
        <img className="tm-explorer-foreground" src={ASSETS + 'astronaut.webp'} alt=""
          width={2169} height={661} decoding="sync" fetchPriority="high" draggable={false} />
        <div ref={ledgeRef} className="tm-explorer-ledge" />
        <div ref={shadowRef} className="tm-explorer-foot-shadow" />
        <div ref={actorRef} className="tm-explorer-actor" />
      </div>
    </div>
  );
}

// Upper edge of the walking ledge in the original foreground's pixel coordinates.
const RIDGE = [
  [1400, 472], [1450, 480], [1550, 501], [1600, 517], [1700, 539], [1800, 551],
  [1900, 562], [2100, 572], [2400, 584], [2850, 598], [3200, 612], [3380, 617],
  [3650, 614], [3930, 610], [4170, 613], [4390, 620], [4607, 619],
];
function ledgeHeight(x: number) {
  for (let i = 1; i < RIDGE.length; i++) {
    const [endX, endY] = RIDGE[i];
    if (x <= endX) {
      const [startX, startY] = RIDGE[i - 1];
      return startY + (endY - startY) * (x - startX) / (endX - startX);
    }
  }
  return RIDGE[RIDGE.length - 1][1];
}
