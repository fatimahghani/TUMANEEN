import { useEffect, useRef, useState } from 'react';
import { Menu, X } from 'lucide-react';
import './PortfolioMenu.css';

export const chapters = [
  { id: 'home', label: 'Home' },
  { id: 'project', label: 'Work' },
  { id: 'posters', label: 'Posters' },
  { id: 'process', label: 'Process' },
  { id: 'about', label: 'About me' },
] as const;

export type ChapterId = (typeof chapters)[number]['id'];

interface PortfolioMenuProps {
  activeChapter: ChapterId;
  disabled: boolean;
  onDarkSurface: boolean;
  onNavigate: (chapter: ChapterId) => void;
  onContact: (trigger: HTMLButtonElement | null) => void;
}

export function PortfolioMenu({ activeChapter, disabled, onDarkSurface, onNavigate, onContact }: PortfolioMenuProps) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const nav = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    nav.current?.querySelector<HTMLAnchorElement>('a[aria-current]')?.focus({ preventScroll: true });
  }, [open]);

  const close = () => {
    setOpen(false);
    toggle.current?.focus({ preventScroll: true });
  };

  return (
    <header
      className="tm-portfolio-menu"
      data-dark-surface={onDarkSurface}
      data-editorial-nav
      inert={disabled}
      onKeyDown={event => {
        if (open && event.key === 'Escape') {
          event.preventDefault();
          close();
        }
      }}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        type="button"
        className="tm-explorer-menu-button"
        ref={toggle}
        aria-label={open ? 'Close navigation' : 'Open navigation'}
        aria-expanded={open}
        aria-controls={open ? 'portfolio-navigation' : undefined}
        onClick={() => setOpen(value => !value)}
      >
        {open ? <X size={23} strokeWidth={1.5} /> : <Menu size={23} strokeWidth={1.5} />}
      </button>
      {open && (
        <>
          <button className="tm-explorer-menu-scrim" type="button" tabIndex={-1} aria-label="Dismiss navigation" onClick={close} />
          <nav ref={nav} id="portfolio-navigation" className="tm-explorer-nav" aria-label="Portfolio navigation">
            {chapters.map(({ id, label }) => (
              <a
                key={id}
                href={'#' + id}
                aria-current={id === activeChapter ? 'location' : undefined}
                onClick={event => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  close();
                  onNavigate(id);
                }}
              >{label}</a>
            ))}
            <button
              type="button"
              aria-haspopup="dialog"
              aria-controls="contact-form"
              onClick={() => {
                close();
                onContact(toggle.current);
              }}
            >
              Contact
            </button>
          </nav>
        </>
      )}
    </header>
  );
}
