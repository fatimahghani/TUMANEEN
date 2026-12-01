import React from 'react';
import { ArrowRight } from 'lucide-react';
import { RotatingMoon } from './RotatingMoon';
import { ExplorerMasthead } from './ExplorerMasthead';
import { ExplorerSky } from './ExplorerSky';
import './ReadingNookHero.css';

interface ReadingNookHeroProps {
  onExploreProjects: () => void;
}

// The existing transparent astronaut/rock is the only composited image.
// The new sky, lettering, grain and layout are HTML/SVG/CSS; the moon is WebGL.
const FOREGROUND = import.meta.env.BASE_URL + 'assets/explorer/astronaut.webp';

export const ReadingNookHero: React.FC<ReadingNookHeroProps> = ({ onExploreProjects }) => {
  return (
    <section className="tm-hero tm-explorer-hero" aria-labelledby="tm-hero-title" data-coded-hero="true">
      <ExplorerSky />
      <ExplorerMasthead />
      <RotatingMoon />
      <div className="tm-explorer-foreground-crop">
        <img className="tm-explorer-foreground" src={FOREGROUND} alt="" aria-hidden="true" decoding="sync" fetchPriority="high" draggable={false} />
      </div>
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
