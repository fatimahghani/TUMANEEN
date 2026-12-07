import React from 'react';
import { ArrowRight } from 'lucide-react';
import { RotatingMoon } from './RotatingMoon';
import { ExplorerMasthead } from './ExplorerMasthead';
import { ExplorerSky } from './ExplorerSky';
import { ExplorerForeground, type ExplorerScroll } from './ExplorerForeground';
import './ReadingNookHero.css';

interface ReadingNookHeroProps {
  onExploreProjects: () => void;
  scroll: ExplorerScroll;
}

export const ReadingNookHero: React.FC<ReadingNookHeroProps> = ({ onExploreProjects, scroll }) => {
  return (
    <section className="tm-hero tm-explorer-hero" aria-labelledby="tm-hero-title" data-coded-hero="true">
      <ExplorerSky />
      <ExplorerMasthead />
      <RotatingMoon />
      <ExplorerForeground scroll={scroll} />
      <p className="tm-explorer-tagline"><span className="tm-explorer-tagline-line">Visual</span><span className="tm-explorer-tagline-line">Explorer</span><span className="tm-explorer-tagline-rule" aria-hidden="true" /></p>

      <a
        href="#project"
        className="tm-explorer-next"
        aria-label="Explore selected projects"
        onClick={event => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          onExploreProjects();
        }}
      >
        <ArrowRight size={34} strokeWidth={1.2} />
      </a>
    </section>
  );
};
