import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, ArrowUpRight, X } from 'lucide-react';
import { PORTFOLIO_PROJECTS, type PortfolioProject } from '../data/portfolioData';
import { LENS_BLOOM_POSTERS, type LensBloomPosterCard } from './PosterSection';
import { responsiveImageProps } from '../utils/responsiveImage';
import './ProjectsSection.css';

interface ProjectsSectionProps {
  onSelectProject: (projectId: string, trigger: HTMLElement | null) => void;
  isAllProjectsOpen?: boolean;
  onOpenAllProjects?: () => void;
  onCloseAllProjects?: () => void;
}

// One editorial case study for the three Urdu poster designs.
const POSTER_SERIES = ['Shanakht', 'Wajood', 'Chai']
  .map((name) => LENS_BLOOM_POSTERS.find((poster) => poster.name.startsWith(name)))
  .filter((poster): poster is LensBloomPosterCard => Boolean(poster));

type GalleryEntry =
  | { kind: 'case'; project: PortfolioProject }
  | { kind: 'poster-series'; id: 'poster-typography' };

const featuredIds = [
  'lumera-candle-identity',
  'riwaq-fragrance-identity',
  'roast-and-rhythm-cafe',
];

const galleryEntries: GalleryEntry[] = [
  ...featuredIds.flatMap((id): GalleryEntry[] => {
    const project = PORTFOLIO_PROJECTS.find((item) => item.id === id);
    return project ? [{ kind: 'case', project }] : [];
  }),
  { kind: 'poster-series', id: 'poster-typography' },
];

const entryTitle = (entry: GalleryEntry): string =>
  entry.kind === 'case' ? entry.project.title : 'Poster Typography';

// Match PortfolioTheme's gutter/heading and ProjectsSection's frame heights.
// A cover image needs the full source width behind its crop, not just the box width.
const COVER_FRAME_WIDTH = 'min(1100px, calc(100vw - clamp(40px, 8.2vw, 160px)))';
const GALLERY_INSET = 'clamp(24px, 4vw, 56px)';
const GALLERY_HEADING_SIZE = 'clamp(1.5rem, calc(1.3rem + .8vw), 2rem)';

function galleryCoverProps(source: string, index: number) {
  const image = responsiveImageProps(source, COVER_FRAME_WIDTH);
  const aspect = image.width && image.height ? image.width / image.height : 16 / 9;
  const sourceWidth = (height: string) => `max(${COVER_FRAME_WIDTH}, calc(${height} * ${aspect}))`;
  // The navigation button is 44px high; the first and last frames fill the screen.
  const screenHeight = index === 0
    ? `max(320px, calc(100svh - 84px - ${GALLERY_HEADING_SIZE} * 1.15 - ${GALLERY_INSET}))`
    : index === galleryEntries.length - 1
      ? `max(320px, calc(100svh - 104px - ${GALLERY_INSET} * 2))`
      : undefined;
  const sizes = (screenHeight ? `(min-height: 600px) ${sourceWidth(screenHeight)}, ` : '') +
    `(max-width: 600px) ${sourceWidth(`calc(${COVER_FRAME_WIDTH} * 5 / 4)`)}, ` +
    sourceWidth(`calc(${COVER_FRAME_WIDTH} * 2 / 3)`);
  return { ...image, sizes };
}

const posterStudySizes = (aspect: number) =>
  `(max-width: 580px) min(calc(100vw - 32px - clamp(40px, 7.2vw, 100px)), ${45 * aspect}svh), ` +
  `(max-width: 950px) min(calc(100vw - 272px - clamp(40px, 7.2vw, 100px)), ${52 * aspect}svh, ${570 * aspect}px), ` +
  `min(${52 * aspect}svh, ${570 * aspect}px)`;

export const ProjectsSection: React.FC<ProjectsSectionProps> = ({
  onSelectProject,
  isAllProjectsOpen,
  onOpenAllProjects,
  onCloseAllProjects,
}) => {
  const sectionRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const indexTrigger = useRef<HTMLButtonElement>(null);
  const handingOff = useRef(false);
  const [localIndexOpen, setLocalIndexOpen] = useState(false);
  const [posterStudyOpen, setPosterStudyOpen] = useState(false);
  const [posterSlide, setPosterSlide] = useState(0);
  const [loadCovers, setLoadCovers] = useState(false);

  const isIndexOpen = isAllProjectsOpen ?? localIndexOpen;
  const isAnyDialogOpen = isIndexOpen || posterStudyOpen;
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const lastTrigger = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onCloseAllProjects);
  onCloseRef.current = onCloseAllProjects;

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    if (!('IntersectionObserver' in window)) {
      setLoadCovers(true);
      return;
    }
    // Prepare the compact covers before the opening camera reaches the gallery.
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      setLoadCovers(true);
      observer.disconnect();
    }, { rootMargin: '1000px' });
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const section = sectionRef.current;
    const track = trackRef.current;
    if (!section || !track) return;

    const header = document.querySelector<HTMLElement>('[data-editorial-nav]');
    let focusFrame = 0;

    const revealControl = (control: HTMLElement) => {
      if (!control.closest('.tm-hung-study')) return;
      const rect = control.getBoundingClientRect();
      const top = (header?.offsetHeight ?? 0) + 12;
      const bottom = window.innerHeight - 12;
      let delta = 0;
      if (rect.height > bottom - top) delta = (rect.top + rect.bottom - top - bottom) / 2;
      else if (rect.top < top) delta = rect.top - top;
      else if (rect.bottom > bottom) delta = rect.bottom - bottom;
      if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: 'instant' });
    };

    const keepFocusVisible = (control: HTMLElement) => {
      revealControl(control);
      cancelAnimationFrame(focusFrame);
      focusFrame = requestAnimationFrame(() => {
        if (document.activeElement === control) revealControl(control);
      });
    };

    const measure = () => {
      section.style.setProperty('--gallery-header', (header?.offsetHeight ?? 96) + 'px');
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && track.contains(focused) && focused.matches(':focus-visible')) {
        keepFocusVisible(focused);
      }
    };

    const revealFocusedStudy = (event: FocusEvent) => {
      if (event.target instanceof HTMLElement && event.target.matches(':focus-visible')) {
        keepFocusVisible(event.target);
      }
    };

    const handleProjectKeys = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (!['Home', 'End', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      const studies = [...track.querySelectorAll<HTMLElement>('.tm-hung-study')];
      const currentStudy = document.activeElement?.closest<HTMLElement>('.tm-hung-study');
      const current = currentStudy ? studies.indexOf(currentStudy) : -1;
      let next = current + (['ArrowUp', 'ArrowLeft'].includes(event.key) ? -1 : 1);
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = studies.length - 1;
      const target = studies[Math.max(0, Math.min(next, studies.length - 1))];
      event.preventDefault();
      target?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    if (header) observer.observe(header);
    window.addEventListener('resize', measure);
    track.addEventListener('focusin', revealFocusedStudy);
    track.addEventListener('keydown', handleProjectKeys);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
      track.removeEventListener('focusin', revealFocusedStudy);
      track.removeEventListener('keydown', handleProjectKeys);
      cancelAnimationFrame(focusFrame);
    };
  }, []);

  const closeIndex = () => {
    if (onCloseRef.current) onCloseRef.current();
    else setLocalIndexOpen(false);
  };

  const closeDialogs = () => {
    if (posterStudyOpen) setPosterStudyOpen(false);
    else closeIndex();
  };

  const openIndex = () => {
    lastTrigger.current = indexTrigger.current;
    if (onOpenAllProjects) onOpenAllProjects();
    else setLocalIndexOpen(true);
  };

  const openEntry = (entry: GalleryEntry, button: HTMLButtonElement) => {
    const trigger = isIndexOpen ? indexTrigger.current : button;
    lastTrigger.current = trigger;
    if (isIndexOpen) closeIndex();

    switch (entry.kind) {
      case 'case':
        handingOff.current = isIndexOpen;
        onSelectProject(entry.project.id, trigger);
        break;
      case 'poster-series':
        setPosterSlide(0);
        setPosterStudyOpen(true);
        break;
    }
  };

  useEffect(() => {
    if (!isAnyDialogOpen) return;
    const priorOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus({ preventScroll: true });

    const handleKeys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (posterStudyOpen) setPosterStudyOpen(false);
        else if (onCloseRef.current) onCloseRef.current();
        else setLocalIndexOpen(false);
      }
      if (posterStudyOpen && POSTER_SERIES.length > 0) {
        if (event.key === 'ArrowRight') {
          event.preventDefault();
          setPosterSlide((index) => (index + 1) % POSTER_SERIES.length);
        } else if (event.key === 'ArrowLeft') {
          event.preventDefault();
          setPosterSlide((index) => (index - 1 + POSTER_SERIES.length) % POSTER_SERIES.length);
        }
      }
    };

    window.addEventListener('keydown', handleKeys);
    return () => {
      window.removeEventListener('keydown', handleKeys);
      document.body.style.overflow = priorOverflow;
      if (!handingOff.current) lastTrigger.current?.focus({ preventScroll: true });
      handingOff.current = false;
    };
  }, [isAnyDialogOpen, posterStudyOpen]);

  const handlePanelTab = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab') return;
    const controls = panelRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
    if (!controls?.length) return;
    const first = controls[0], last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const activePoster = POSTER_SERIES[posterSlide];

  return (
    <section ref={sectionRef} id="project" data-gallery-mode="vertical" className="tm-projects tm-epok-gallery tm-hanging-gallery" aria-labelledby="tm-gallery-title">
      <div className="tm-epok-shell tm-hung-shell">
        <h2 id="tm-gallery-title" className="tm-hung-heading">Selected projects</h2>

        <div className="tm-hung-window">
          <div
            className="tm-hung-strip"
            ref={trackRef}
            role="region"
            aria-label="Project case studies"
            tabIndex={0}
          >
            {galleryEntries.map((entry, index) => {
              const title = entryTitle(entry);
              const id = entry.kind === 'case' ? entry.project.id : entry.id;
              const cover = entry.kind === 'case' ? entry.project.slides[0].imageUrl : POSTER_SERIES[0].src;
              const category = entry.kind === 'case'
                ? entry.project.discipline === 'Packaging' ? 'Brand identity & packaging' : entry.project.discipline
                : 'Typography & print';
              const description = entry.kind === 'case'
                ? entry.project.tagline
                : 'Three stories, told through Urdu type.';

              return (
                <article
                  key={id}
                  className="tm-hung-study"
                  data-gallery-id={id}
                  data-gallery-kind={entry.kind}
                  data-gallery-title={title}
                >
                  <button
                    type="button"
                    className="tm-hung-paper"
                    onClick={(event) => openEntry(entry, event.currentTarget)}
                    aria-label={'Open ' + title + ' case study'}
                  >
                    {cover && <img {...galleryCoverProps(cover, index)} className="tm-box-cover" alt=""
                      loading={index === 0 || loadCovers ? 'eager' : 'lazy'} decoding="async" fetchPriority="low" draggable={false} />}
                    <span className="tm-box-number" aria-hidden="true">
                      {String(index + 1).padStart(2, '0')} / {String(galleryEntries.length).padStart(2, '0')}
                    </span>
                    <span className="tm-box-content">
                      <span className="tm-box-category">{category}</span>
                      <span className="tm-box-title">{title}</span>
                      {description && <span className="tm-box-description">{description}</span>}
                    </span>
                    <span className="tm-box-action" aria-hidden="true">
                      <ArrowUpRight size={24} strokeWidth={1.6} />
                    </span>
                  </button>
                </article>
              );
            })}
          </div>
        </div>
        <footer className="tm-epok-footer tm-hung-footer">
          <button type="button" ref={indexTrigger} onClick={openIndex}>
            View index
            <ArrowUpRight size={15} strokeWidth={1.6} aria-hidden="true" />
          </button>
        </footer>
      </div>

      {isIndexOpen && createPortal(
        <div className="tm-epok-overlay" role="dialog" aria-modal="true" aria-labelledby="tm-epok-index-title">
          <button className="tm-epok-overlay-scrim" type="button" onClick={closeIndex} aria-label="Close works index" tabIndex={-1} />
          <div className="tm-epok-overlay-panel" onKeyDown={handlePanelTab} ref={panelRef}>
            <div className="tm-epok-overlay-head">
              <span>01 / THE INDEX</span>
              <button type="button" onClick={closeIndex} ref={closeRef}>
                CLOSE <X size={17} aria-hidden="true" />
              </button>
            </div>
            <h2 id="tm-epok-index-title">Selected <em>work</em></h2>
            <div className="tm-epok-index-list">
              {galleryEntries.map((entry, index) => (
                <button
                  type="button"
                  className="tm-epok-index-row"
                  key={entry.kind === 'case' ? entry.project.id : entry.id}
                  onClick={(event) => openEntry(entry, event.currentTarget)}
                >
                  <span>{String(index + 1).padStart(2, '0')}</span>
                  <span className="tm-epok-index-name">{entryTitle(entry)}</span>
                  <span className="tm-epok-index-type">
                    {entry.kind === 'case' ? 'IDENTITY' : 'PRINT'}
                  </span>
                  <ArrowUpRight size={16} aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
        </div>,
        document.body
      )}

      {posterStudyOpen && activePoster && createPortal(
        <div className="tm-epok-overlay tm-epok-study-overlay" role="dialog" aria-modal="true" aria-labelledby="tm-epok-study-title">
          <button className="tm-epok-overlay-scrim" type="button" onClick={closeDialogs} aria-label="Close poster typography case study" tabIndex={-1} />
          <div className="tm-epok-study-panel" onKeyDown={handlePanelTab} ref={panelRef}>
            <div className="tm-epok-overlay-head">
              <span>04 / POSTER TYPOGRAPHY</span>
              <button type="button" ref={closeRef} onClick={closeDialogs}>
                CLOSE <X size={17} aria-hidden="true" />
              </button>
            </div>
            <div className="tm-epok-study-header">
              <h2 id="tm-epok-study-title">Poster <em>Typography</em></h2>
              <p>Three studies in Urdu lettering, culture and print.</p>
            </div>
            <div className="tm-epok-study-layout">
              <div className="tm-epok-study-art">
                <img {...responsiveImageProps(activePoster.src, posterStudySizes(activePoster.aspect))}
                  alt={activePoster.name + ' original poster artwork'} decoding="async" fetchPriority="high" />
              </div>
              <div className="tm-epok-study-meta">
                <span className="tm-epok-study-counter">PLATE {String(posterSlide + 1).padStart(2, '0')} / 03</span>
                <h3>{activePoster.name}</h3>
                <p>{activePoster.description}</p>
                <div className="tm-epok-study-actions">
                  <button
                    type="button"
                    onClick={() => setPosterSlide((index) => (index - 1 + POSTER_SERIES.length) % POSTER_SERIES.length)}
                    aria-label="Previous poster"
                  >
                    <ArrowLeft size={19} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPosterSlide((index) => (index + 1) % POSTER_SERIES.length)}
                    aria-label="Next poster"
                  >
                    <ArrowRight size={19} aria-hidden="true" />
                  </button>
                </div>
                <div className="tm-epok-study-thumbnails" aria-label="Poster plates">
                  {POSTER_SERIES.map((poster, index) => (
                    <button
                      type="button"
                      key={poster.src}
                      onClick={() => setPosterSlide(index)}
                      aria-label={'View ' + poster.name + ' plate'}
                      aria-pressed={index === posterSlide}
                    >
                      <img {...responsiveImageProps(poster.src, '(max-width: 580px) 57px, 82px')}
                        alt="" loading="lazy" decoding="async" />
                      <span>{String(index + 1).padStart(2, '0')}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}


    </section>
  );
};
