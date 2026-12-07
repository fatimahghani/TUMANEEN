import { useEffect, useRef, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import { ArrowUp, ArrowUpRight } from 'lucide-react';
import { studioEmail } from '../data/contact';
import { chapters, type ChapterId } from './PortfolioMenu';
import atlas from '../assets/fonts/brush-atlas.json';
import './StudioFooter.css';

const socials = [
  { name: 'Behance', url: 'https://www.behance.net/fatimahghani' },
  { name: 'Instagram', url: 'https://www.instagram.com/tumaneen/' },
  { name: 'LinkedIn', url: 'https://www.linkedin.com/in/fatimahghani/' },
];

// Keep the ink bounds of the original masthead scans, including their irregular edges.
const inkWidths = { T: 264, U: 262, M: 349, A: 289, N: 277, E: 214 };
const letters = Array.from('TUMANEEN') as (keyof typeof inkWidths)[];
const motionQuery = '(min-width: 64rem) and (prefers-reduced-motion: no-preference)';

function BrushSignature() {
  const signature = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mark = signature.current;
    if (!mark) return;
    const motion = window.matchMedia(motionQuery);
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && motion.matches) {
        mark.classList.add('tm-footer-reveal');
        observer.disconnect();
      }
    }, { threshold: .18 });
    const updateObserver = () => {
      observer.disconnect();
      if (motion.matches && !mark.classList.contains('tm-footer-reveal')) observer.observe(mark);
    };
    updateObserver();
    motion.addEventListener('change', updateObserver);
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', updateObserver);
    };
  }, []);

  const liftInk = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' ||
        !window.matchMedia(motionQuery).matches) return;
    const mark = event.currentTarget;
    const rect = mark.getBoundingClientRect();
    const cursor = (event.clientX - rect.left) / rect.width;
    const vertical = (event.clientY - rect.top) / rect.height - .5;
    Array.from(mark.children).forEach((node, index) => {
      const distance = Math.abs(cursor - (index + .5) / letters.length);
      const influence = Math.max(0, 1 - distance * 4.5);
      (node as HTMLElement).style.setProperty('--lift', `${-influence * (.55 + vertical * .5)}em`);
    });
  };

  return (
    <div className="tm-footer-signature" ref={signature} role="img" aria-label="TUMANEEN"
      onPointerMove={liftInk}
      onPointerLeave={event => {
        for (const node of event.currentTarget.children) (node as HTMLElement).style.removeProperty('--lift');
      }}>
      {letters.map((letter, index) => {
        const width = inkWidths[letter];
        const x = atlas.glyphs[letter] * atlas.cellWidth;
        const style = {
          flexGrow: width,
          '--delay': `${index * 24}ms`,
          '--mask-size': `${atlas.width / width * 100}% 100%`,
          '--mask-pos': `${x / (atlas.width - width) * 100}% center`,
        } as CSSProperties;
        return <span className="tm-footer-glyph" style={style} key={index} aria-hidden="true"><i /></span>;
      })}
    </div>
  );
}

interface StudioFooterProps {
  onNavigate: (chapter: ChapterId) => void;
  inert: boolean;
}

export function StudioFooter({ onNavigate, inert }: StudioFooterProps) {
  const followChapter = (event: MouseEvent<HTMLAnchorElement>, chapter: ChapterId) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onNavigate(chapter);
    const target = document.getElementById(chapter);
    if (target) {
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
    }
  };

  return (
    <footer id="studio-footer" className="tm-site-footer" inert={inert}>
      <div className="tm-footer-intro">
        <h2>Contact</h2>
        <div className="tm-footer-invite">
          <p>Tell me about<br />your next project.</p>
          <a className="tm-footer-email" href={`mailto:${studioEmail}`}>
            {studioEmail} <ArrowUpRight aria-hidden="true" size={19} />
          </a>
        </div>
      </div>

      <div className="tm-footer-directory">
        <div className="tm-footer-emblem" aria-hidden="true" />
        <nav aria-label="Footer navigation">
          {chapters.filter(chapter => chapter.id !== 'home').map(({ id, label }) => (
            <a key={id} href={'#' + id} onClick={event => followChapter(event, id)}>{label}</a>
          ))}
        </nav>
        <nav aria-label="Social links">
          {socials.map(({ name, url }) => (
            <a key={url} href={url} target="_blank" rel="noopener noreferrer">{name}</a>
          ))}
        </nav>
      </div>

      <BrushSignature />

      <div className="tm-footer-credits">
        <span>© 2026 TUMANEEN</span>
        <a href="#home" onClick={event => followChapter(event, 'home')}>
          Back to top <ArrowUp size={16} aria-hidden="true" />
        </a>
      </div>
    </footer>
  );
}
