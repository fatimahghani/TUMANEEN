/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  PORTFOLIO_PROJECTS,
  ProjectDiscipline,
} from './data/portfolioData';
import { CaseStudyModal } from './components/CaseStudyModal';
import { ReadingNookHero } from './components/ReadingNookHero';
import { chapters, PortfolioMenu, type ChapterId } from './components/PortfolioMenu';
import { OpeningCamera } from './components/OpeningCamera';
import { documentTop } from './utils/documentTop';
import './EditorialSystem.css';
import { CometCursor } from './components/CometCursor';
import { ProcessSection } from './components/ProcessSection';
import { ProjectsSection } from './components/ProjectsSection';
import { PosterSection } from './components/PosterSection';
import { AboutSection } from './components/AboutSection';
import { StudioFooter } from './components/StudioFooter';
import { ProjectInquiryDialog } from './components/ProjectInquiryDialog';

export default function App() {
  const [activeNav, setActiveNav] = useState<ChapterId>('home');
  const [menuOnFooter, setMenuOnFooter] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const caseStudyTrigger = useRef<HTMLElement | null>(null);
  const [isAllProjectsOpen, setIsAllProjectsOpen] = useState<boolean>(false);

  const [inquiryOpen, setInquiryOpen] = useState(false);
  const inquiryTrigger = useRef<HTMLElement | null>(null);
  const [serviceId, setServiceId] = useState('brand-identity');
  const [projectNotes, setProjectNotes] = useState('');

  // Brief ink-page transition when navigating between editorial chapters
  const [activeTransitionKey, setActiveTransitionKey] = useState<number | null>(null);
  const [revealedSection, setRevealedSection] = useState<{
    id: string;
    key: number;
  } | null>(null);
  const transitionTimersRef = useRef<number[]>([]);

  const clearTransitionTimers = useCallback(() => {
    transitionTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
    transitionTimersRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearTransitionTimers();
  }, [clearTransitionTimers]);

  useEffect(() => {
    const sections = chapters.map(({ id }) => ({ id, el: document.getElementById(id) })).reverse();
    const footer = document.getElementById('studio-footer');
    const handleScroll = () => {
      if (footer) setMenuOnFooter(footer.getBoundingClientRect().top <= 36);
      const readingLine = window.innerHeight * 0.38;
      const current = sections.find(({ el }) => el && documentTop(el) <= window.scrollY + readingLine);
      if (current) setActiveNav(current.id);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll);
    handleScroll();
    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
    };
  }, []);

  const activeModalProject = useMemo(
    () => PORTFOLIO_PROJECTS.find((p) => p.id === selectedProjectId) || null,
    [selectedProjectId]
  );

  const openCaseStudy = (id: string, trigger: HTMLElement | null) => {
    caseStudyTrigger.current = trigger;
    setSelectedProjectId(id);
  };

  const closeCaseStudy = () => {
    setSelectedProjectId(null);
    const trigger = caseStudyTrigger.current;
    requestAnimationFrame(() => trigger?.focus({ preventScroll: true }));
  };

  const handleNextModalProject = () => {
    if (!selectedProjectId) return;
    const idx = PORTFOLIO_PROJECTS.findIndex((p) => p.id === selectedProjectId);
    const nextIdx = (idx + 1) % PORTFOLIO_PROJECTS.length;
    setSelectedProjectId(PORTFOLIO_PROJECTS[nextIdx].id);
  };

  const handlePrevModalProject = () => {
    if (!selectedProjectId) return;
    const idx = PORTFOLIO_PROJECTS.findIndex((p) => p.id === selectedProjectId);
    const prevIdx = (idx - 1 + PORTFOLIO_PROJECTS.length) % PORTFOLIO_PROJECTS.length;
    setSelectedProjectId(PORTFOLIO_PROJECTS[prevIdx].id);
  };

  const scrollToSection = useCallback(
    (sectionId: ChapterId, { updateHistory = true, animate = true } = {}) => {
      setActiveNav(sectionId);
      const hash = '#' + sectionId;
      if (updateHistory && window.location.hash !== hash) {
        window.history.pushState(window.history.state, '', hash);
      }

      clearTransitionTimers();
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const landOnSection = (behavior: ScrollBehavior) => {
        const target = document.getElementById(sectionId);
        if (!target) return;
        window.scrollTo({ top: documentTop(target), behavior });
        target.tabIndex = -1;
        target.focus({ preventScroll: true });
      };
      if (!animate || reducedMotion || sectionId === 'home' || sectionId === 'project' || sectionId === 'posters') {
        setActiveTransitionKey(null);
        setRevealedSection(null);
        landOnSection(animate && !reducedMotion ? 'smooth' : 'instant');
        return;
      }
      const transitionKey = Date.now();
      setActiveTransitionKey(transitionKey);

      // Snap to target section immediately as the center-outward reveal begins
      const scrollTimer = window.setTimeout(() => {
        landOnSection('instant');
        setRevealedSection({ id: sectionId, key: transitionKey });
      }, 16);

      // Clear overlay right after the quick center reveal completes
      const endTimer = window.setTimeout(() => {
        setActiveTransitionKey(null);
      }, 310);

      const clearRevealTimer = window.setTimeout(() => {
        setRevealedSection(null);
      }, 420);

      transitionTimersRef.current.push(scrollTimer, endTimer, clearRevealTimer);
    },
    [clearTransitionTimers]
  );

  // Keep shared chapter links useful on reload and when using browser history.
  useEffect(() => {
    let frame = 0;
    let canAlignInitialLink = true;
    const initialHash = window.location.hash;
    const readChapter = () => chapters.find(({ id }) => '#' + id === window.location.hash)?.id;
    const alignChapter = (chapter: ChapterId) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => scrollToSection(chapter, { updateHistory: false, animate: false }));
    };
    const followHash = () => {
      canAlignInitialLink = false;
      cancelAnimationFrame(frame);
      const chapter = readChapter();
      if (chapter) alignChapter(chapter);
      // A history entry without a chapter keeps the browser's saved scroll position.
    };
    const alignInitialLink = () => {
      if (!canAlignInitialLink || window.location.hash !== initialHash) return;
      const chapter = readChapter();
      if (chapter) alignChapter(chapter);
    };
    const stopInitialAlignment = () => {
      canAlignInitialLink = false;
      cancelAnimationFrame(frame);
    };

    alignInitialLink();
    // Font wrapping can change the length of the chapters above About. Correct
    // the first landing after layout settles, without interrupting a visitor.
    void document.fonts.ready.then(alignInitialLink);
    window.addEventListener('load', alignInitialLink);
    window.addEventListener('hashchange', followHash);
    window.addEventListener('wheel', stopInitialAlignment, { passive: true });
    window.addEventListener('touchstart', stopInitialAlignment, { passive: true });
    window.addEventListener('pointerdown', stopInitialAlignment, { passive: true });
    window.addEventListener('keydown', stopInitialAlignment);
    return () => {
      canAlignInitialLink = false;
      cancelAnimationFrame(frame);
      window.removeEventListener('load', alignInitialLink);
      window.removeEventListener('hashchange', followHash);
      window.removeEventListener('wheel', stopInitialAlignment);
      window.removeEventListener('touchstart', stopInitialAlignment);
      window.removeEventListener('pointerdown', stopInitialAlignment);
      window.removeEventListener('keydown', stopInitialAlignment);
    };
  }, [scrollToSection]);

  const openInquiry = useCallback((trigger: HTMLElement | null) => {
    inquiryTrigger.current = trigger;
    setSelectedProjectId(null);
    setIsAllProjectsOpen(false);
    setInquiryOpen(true);
  }, []);

  const closeInquiry = useCallback(() => {
    setInquiryOpen(false);
    if (window.location.hash === '#contact-form') {
      window.history.replaceState(window.history.state, '', '#about');
    }
    const trigger = inquiryTrigger.current;
    requestAnimationFrame(() => {
      const target = trigger?.isConnected ? trigger : document.getElementById('tm-start-project');
      target?.focus({ preventScroll: true });
    });
  }, []);

  // The previous contact chapter was a bookmarkable destination.
  useEffect(() => {
    const followContactLink = (event?: HashChangeEvent) => {
      if (window.location.hash === '#contact-form') {
        const trigger = document.getElementById('tm-start-project');
        trigger?.scrollIntoView({ block: 'center', behavior: 'instant' });
        openInquiry(trigger);
      } else if (event && new URL(event.oldURL).hash === '#contact-form') {
        setInquiryOpen(false);
      }
    };
    followContactLink();
    window.addEventListener('hashchange', followContactLink);
    return () => window.removeEventListener('hashchange', followContactLink);
  }, [openInquiry]);

  const handleSelectScopeFromModal = (discipline: ProjectDiscipline, projectTitle: string) => {
    if (discipline === 'Packaging') setServiceId('packaging-design');
    else if (discipline === 'Brand Identity') setServiceId('brand-identity');
    const brief = `Inquiring about a ${discipline} project similar to "${projectTitle}".`;
    setProjectNotes(previous => previous.includes(brief) ? previous : [previous.trim(), brief].filter(Boolean).join('\n\n'));
    openInquiry(caseStudyTrigger.current);
  };

  return (
    <div className="tm-site min-h-screen flex flex-col">
      <CometCursor />
      {/* A short printed-page flick, without the previous cinematic flash. */}
      <AnimatePresence>
        {activeTransitionKey !== null && (
          <motion.div
            key={activeTransitionKey}
            initial={{ opacity: 0.62, scaleX: 0.02 }}
            animate={{ opacity: 0, scaleX: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.30, ease: [0.22, 1, 0.36, 1] }}
            className="tm-page-turn-flash fixed inset-0 z-[950] pointer-events-none origin-left"
            aria-hidden="true"
          />
        )}
      </AnimatePresence>

      <PortfolioMenu
        activeChapter={activeNav}
        onDarkSurface={menuOnFooter}
        disabled={!!selectedProjectId || isAllProjectsOpen}
        onNavigate={scrollToSection}
        onContact={openInquiry}
      />

      <main className="flex-1" inert={!!selectedProjectId}>
        <OpeningCamera home={
          <ReadingNookHero onExploreProjects={() => scrollToSection('project')} />
        }>
          <ProjectsSection
            onSelectProject={openCaseStudy}
            isAllProjectsOpen={isAllProjectsOpen}
            onOpenAllProjects={() => setIsAllProjectsOpen(true)}
            onCloseAllProjects={() => setIsAllProjectsOpen(false)}
          />
        </OpeningCamera>
        <PosterSection />

        {/* 4. PROCESS SECTION (03 · THE PROCESS) */}
        <div className={revealedSection?.id === 'process' ? 'section-reveal-active' : undefined}>
          <ProcessSection />
        </div>

        {/* 5. ABOUT ME SECTION (04 · THE DESIGNER) */}
        <div className={revealedSection?.id === 'about' ? 'section-reveal-active' : undefined}>
          <AboutSection onStartProject={openInquiry} />
        </div>

      </main>

      <StudioFooter onNavigate={scrollToSection} inert={!!selectedProjectId || isAllProjectsOpen} />

      <ProjectInquiryDialog
        open={inquiryOpen}
        onClose={closeInquiry}
        serviceId={serviceId}
        onSelectService={setServiceId}
        projectNotes={projectNotes}
        setProjectNotes={setProjectNotes}
      />

      <CaseStudyModal
        project={activeModalProject}
        onClose={closeCaseStudy}
        onNextProject={handleNextModalProject}
        onPrevProject={handlePrevModalProject}
        onSelectScope={handleSelectScopeFromModal}
      />
    </div>
  );
}

