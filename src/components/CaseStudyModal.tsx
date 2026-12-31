import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PORTFOLIO_PROJECTS, type PortfolioProject } from '../data/portfolioData';
import { BRAND_SHOWCASES } from '../data/brandShowcase';
import { responsiveImageProps } from '../utils/responsiveImage';
import './CaseStudyModal.css';

interface CaseStudyModalProps {
  project: PortfolioProject | null;
  onClose: () => void;
  onNextProject: () => void;
  onPrevProject: () => void;
  onSelectScope: (discipline: PortfolioProject['discipline'], projectTitle: string) => void;
}

type Artwork = {
  file: string;
  title: string;
  caption: string;
  crop?: { x: number; y: number; width: number; height: number };
};

const focusableSelector = 'button:not(:disabled), a[href], summary, [tabindex]:not([tabindex="-1"])';
const ARTICLE_WIDTH = 'min(1440px, calc(100vw - clamp(40px, 9.6vw, 168px)))';
const NEXT_ARTWORK_SIZES = `(max-width: 760px) calc(${ARTICLE_WIDTH} * .72), calc((${ARTICLE_WIDTH} - 40px) / 2.3)`;
const VIEWER_SIZES = '(max-width: 760px) min(calc(100vw - 24px), calc((100dvh - 160px) * 16 / 9)), ' +
  'min(calc(100vw - 48px), calc((100dvh - 145px) * 16 / 9))';

function artworkSizes(artwork: Artwork, layout: 'wide' | 'left' | 'right', compact: boolean) {
  const desktopWidth = compact ? `calc((${ARTICLE_WIDTH} - 36px) / 2)`
    : layout === 'left' ? `calc((${ARTICLE_WIDTH} - 220px) * 7 / 12 + 120px)`
    : layout === 'right' ? `calc((${ARTICLE_WIDTH} - 220px) / 3 + 60px)`
    : ARTICLE_WIDTH;
  // A cropped source is enlarged behind its frame; request enough source pixels.
  const scale = 100 / (artwork.crop?.width ?? 100);
  return `(max-width: 760px) calc(${ARTICLE_WIDTH} * ${scale}), calc(${desktopWidth} * ${scale})`;
}

function ArtworkFigure({ artwork, layout = 'wide', priority = false, compact = false, onExpand }: {
  artwork: Artwork;
  layout?: 'wide' | 'left' | 'right';
  priority?: boolean;
  compact?: boolean;
  onExpand: (artwork: Artwork, trigger: HTMLButtonElement) => void;
}) {
  const crop = artwork.crop;
  // Only the displayed window is cropped; the full original remains available.
  const frameStyle: React.CSSProperties | undefined = crop
    ? { aspectRatio: `${(16 / 9) * crop.width / crop.height}` } : undefined;
  const imageStyle: React.CSSProperties | undefined = crop ? {
    width: `${10000 / crop.width}%`, height: `${10000 / crop.height}%`,
    left: `${-100 * crop.x / crop.width}%`, top: `${-100 * crop.y / crop.height}%`,
  } : undefined;
  return (
    <figure className={`tm-brand-artwork tm-brand-artwork--${layout}${compact ? ' tm-brand-artwork--compact' : ''}`}>
      <button type="button" className={`tm-brand-artwork__media${crop ? ' tm-brand-artwork__media--crop' : ''}`}
        style={frameStyle} aria-label={`View full artwork: ${artwork.title}`}
        onClick={event => onExpand(artwork, event.currentTarget)}>
        <img {...responsiveImageProps(artwork.file, artworkSizes(artwork, layout, compact))} alt={artwork.title}
          loading={priority ? 'eager' : 'lazy'} decoding="async" fetchPriority={priority ? 'high' : 'auto'} style={imageStyle} />
        <span className="tm-brand-artwork__expand" aria-hidden="true">View artwork <span>+</span></span>
      </button>
      <figcaption>
        <span className="tm-brand-artwork__title">{artwork.title}</span>
        {!compact && <span className="tm-brand-artwork__caption">{artwork.caption}</span>}
      </figcaption>
    </figure>
  );
}

export const CaseStudyModal: React.FC<CaseStudyModalProps> = ({ project, onClose, onNextProject, onPrevProject, onSelectScope }) => {
  const [expandedArtwork, setExpandedArtwork] = useState<Artwork | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const artworkCloseRef = useRef<HTMLButtonElement>(null);
  const artworkTriggerRef = useRef<HTMLButtonElement | null>(null);
  const artworkStageRef = useRef<HTMLDivElement>(null);
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const isOpen = Boolean(project);

  useEffect(() => {
    if (!isOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previousOverflow; };
  }, [isOpen]);

  useLayoutEffect(() => {
    setExpandedArtwork(null);
    setZoomed(false);
    if (pageRef.current) pageRef.current.scrollTop = 0;
    if (detailsRef.current) detailsRef.current.open = false;
    closeRef.current?.focus({ preventScroll: true });
  }, [project?.id]);

  useLayoutEffect(() => {
    if (expandedArtwork) artworkCloseRef.current?.focus({ preventScroll: true });
  }, [expandedArtwork]);

  useLayoutEffect(() => {
    const stage = artworkStageRef.current;
    if (!stage) return;
    stage.scrollLeft = zoomed ? Math.max(0, (stage.scrollWidth - stage.clientWidth) / 2) : 0;
    stage.scrollTop = 0;
  }, [zoomed]);

  const closeArtwork = () => {
    setExpandedArtwork(null);
    setZoomed(false);
    const trigger = artworkTriggerRef.current;
    requestAnimationFrame(() => trigger?.focus({ preventScroll: true }));
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKeys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (expandedArtwork) closeArtwork(); else onClose();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const controls = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(focusableSelector))
        .filter(control => control.getClientRects().length > 0 && !control.closest('[inert]'));
      const first = controls[0], last = controls[controls.length - 1];
      if (!first) return;
      if (!dialogRef.current.contains(document.activeElement)) {
        event.preventDefault(); first.focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault(); last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first.focus();
      }
    };
    document.addEventListener('keydown', handleKeys);
    return () => document.removeEventListener('keydown', handleKeys);
  }, [isOpen, expandedArtwork, onClose]);

  if (!project) return null;
  const showcase = BRAND_SHOWCASES[project.id];
  if (!showcase) return null;
  const currentIndex = PORTFOLIO_PROJECTS.findIndex(item => item.id === project.id);
  const nextProject = PORTFOLIO_PROJECTS[(currentIndex + 1) % PORTFOLIO_PROJECTS.length];
  const nextShowcase = BRAND_SHOWCASES[nextProject.id];
  const openArtwork = (artwork: Artwork, trigger: HTMLButtonElement) => {
    artworkTriggerRef.current = trigger;
    setZoomed(false);
    setExpandedArtwork(artwork);
  };

  return (
    <div ref={dialogRef} className="tm-brand-showcase" role="dialog" aria-modal="true" aria-labelledby="tm-brand-title">
      <div ref={pageRef} className="tm-brand-showcase__page" inert={Boolean(expandedArtwork)}>
        <header className="tm-brand-showcase__nav">
          <button ref={closeRef} type="button" onClick={onClose}>Back to projects</button>
          <span className="tm-brand-showcase__wordmark" aria-label="TUMANEEN portfolio">TUMANEEN</span>
        </header>
        <article className="tm-brand-showcase__article" key={project.id}>
          <header className="tm-brand-showcase__intro">
            <div className="tm-brand-showcase__meta"><span>{project.location}</span><span>{project.year}</span></div>
            <div className="tm-brand-showcase__title-row">
              <h2 id="tm-brand-title">{showcase.displayName}</h2>
              {project.tagline && <p>{project.tagline}</p>}
            </div>
          </header>
          <div className="tm-brand-showcase__hero"><ArtworkFigure artwork={showcase.hero} priority onExpand={openArtwork} /></div>
          <section className="tm-brand-showcase__story" aria-labelledby="tm-brand-idea">
            <div><p className="tm-brand-showcase__eyebrow">The idea</p><h3 id="tm-brand-idea">{showcase.headline}</h3></div>
            <p className="tm-brand-showcase__description">{showcase.introduction}</p>
          </section>
          <section className="tm-brand-showcase__work" aria-labelledby="tm-brand-applications">
            <h3 id="tm-brand-applications" className="tm-brand-showcase__section-title">{showcase.applicationHeading}</h3>
            <div className="tm-brand-showcase__gallery">
              {showcase.images.map((artwork, index) => <ArtworkFigure key={`${artwork.file}-${index}`} artwork={artwork} layout={artwork.layout} onExpand={openArtwork} />)}
            </div>
          </section>
          {project.extractedPalette && (
            <section className="tm-brand-showcase__palette" aria-labelledby="tm-brand-palette">
              <div className="tm-brand-showcase__palette-heading"><h3 id="tm-brand-palette">In colour.</h3><p>The tones that tie it together.</p></div>
              <ul className="tm-brand-showcase__swatches" aria-label={`${project.title} colour palette`}>
                {project.extractedPalette.map(swatch => (
                  <li key={swatch.hex}>
                    <span className="tm-brand-showcase__colour" style={{ background: swatch.hex }} aria-hidden="true" />
                    <span>{swatch.name}</span><span className="tm-brand-showcase__hex">{swatch.hex}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {showcase.details.length > 0 && (
            <details ref={detailsRef} className="tm-brand-showcase__details">
              <summary><span>Explore the identity details</span><span className="tm-brand-showcase__details-sign" aria-hidden="true">+</span></summary>
              <p className="tm-brand-showcase__details-intro">A closer look at the logo, typography, and supporting artwork. Select any image to explore it in full.</p>
              <div className="tm-brand-showcase__details-grid">
                {showcase.details.map(artwork => <ArtworkFigure key={artwork.file} artwork={artwork} compact onExpand={openArtwork} />)}
              </div>
            </details>
          )}
          <footer className="tm-brand-showcase__footer">
            <div className="tm-brand-showcase__credits">
              <p>Designed by Fatimah Ghani</p>
              <div>
                {project.behanceUrl && <a href={project.behanceUrl} target="_blank" rel="noopener noreferrer">View on Behance</a>}
                <button type="button" onClick={() => onSelectScope(project.discipline, project.title)}>Start a similar project</button>
              </div>
            </div>
            <button className="tm-brand-showcase__next" type="button" onClick={onNextProject}>
              <span><span className="tm-brand-showcase__eyebrow">Next project</span><span className="tm-brand-showcase__next-title">{nextShowcase.displayName}</span></span>
              <img {...responsiveImageProps(nextShowcase.hero.file, NEXT_ARTWORK_SIZES)} alt="" loading="lazy" decoding="async" />
            </button>
            <div className="tm-brand-showcase__bottom"><button type="button" onClick={onPrevProject}>Previous project</button><button type="button" onClick={onClose}>Back to all projects</button></div>
          </footer>
        </article>
      </div>
      {expandedArtwork && (
        <div className="tm-brand-artwork-viewer" role="dialog" aria-modal="true" aria-labelledby="tm-artwork-title">
          <header>
            <h3 id="tm-artwork-title">{expandedArtwork.title}</h3>
            <div>
              <button type="button" aria-pressed={zoomed} onClick={() => setZoomed(value => !value)}>{zoomed ? 'Fit artwork' : 'Zoom in'}</button>
              <button ref={artworkCloseRef} type="button" onClick={closeArtwork}>Close artwork</button>
            </div>
          </header>
          <div ref={artworkStageRef} className={`tm-brand-artwork-viewer__stage${zoomed ? ' is-zoomed' : ''}`} tabIndex={0} aria-label="Artwork view">
            <img {...responsiveImageProps(expandedArtwork.file, VIEWER_SIZES, zoomed)}
              alt={expandedArtwork.caption || expandedArtwork.title} decoding="async" fetchPriority="high" />
          </div>
        </div>
      )}
    </div>
  );
};
