import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Check, Copy, Send, X } from 'lucide-react';
import { studioEmail } from '../data/contact';
import { SERVICES_LIST } from '../data/services';
import './ProjectInquiryDialog.css';

interface ProjectInquiryDialogProps {
  open: boolean;
  onClose: () => void;
  serviceId: string;
  onSelectService: (id: string) => void;
  projectNotes: string;
  setProjectNotes: (notes: string) => void;
}

interface Receipt {
  name: string;
  email: string;
  serviceId: string;
  projectType: string;
  brief: string;
}

export function ProjectInquiryDialog({
  open, onClose, serviceId, onSelectService, projectNotes, setProjectNotes,
}: ProjectInquiryDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const thanksRef = useRef<HTMLHeadingElement>(null);
  const backdropPress = useRef(false);
  const sending = useRef<AbortController | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [copyStatus, setCopyStatus] = useState('');
  const service = SERVICES_LIST.find(item => item.id === serviceId) ?? SERVICES_LIST[0];
  const emailSubject = `TUMANEEN Inquiry: ${service.number} · ${service.title} — ${name.trim()}`;
  const emailBody = [
    `Name: ${name.trim()}`,
    `Email: ${email.trim()}`,
    `Project type: ${service.title}`,
    '',
    projectNotes.trim() || 'Looking forward to discussing this project.',
  ].join('\n');
  const emailDraftHref = `mailto:${studioEmail}?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(emailBody)}`;

  useEffect(() => () => sending.current?.abort(), []);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !open) return;
    const viewport = window.visualViewport;
    const updateViewport = () => {
      // Let pinch zoom pan naturally.
      if (viewport && viewport.scale !== 1) return;
      const height = viewport?.height ?? window.innerHeight;
      const top = viewport?.offsetTop ?? 0;
      dialog.style.setProperty('--tm-inquiry-viewport-height', `${height}px`);
      dialog.style.setProperty('--tm-inquiry-viewport-top', `${top}px`);
      dialog.style.setProperty('--tm-inquiry-viewport-bottom', `${Math.max(0, window.innerHeight - top - height)}px`);

      const focused = document.activeElement;
      if (!dialog.open || !(focused instanceof HTMLElement) ||
        !dialog.contains(focused) || !focused.matches('input, textarea')) return;
      const field = focused.getBoundingClientRect();
      const bounds = dialog.getBoundingClientRect();
      if (field.top < bounds.top + 12) {
        dialog.scrollTop -= bounds.top + 12 - field.top;
      } else if (field.bottom > bounds.bottom - 12) {
        dialog.scrollTop += field.bottom - bounds.bottom + 12;
      }
    };
    updateViewport();
    dialog.showModal();
    dialog.scrollTop = 0;
    closeRef.current?.focus({ preventScroll: true });
    viewport?.addEventListener('resize', updateViewport);
    viewport?.addEventListener('scroll', updateViewport);
    window.addEventListener('resize', updateViewport);
    return () => {
      viewport?.removeEventListener('resize', updateViewport);
      viewport?.removeEventListener('scroll', updateViewport);
      window.removeEventListener('resize', updateViewport);
      dialog.close();
      dialog.style.removeProperty('--tm-inquiry-viewport-height');
      dialog.style.removeProperty('--tm-inquiry-viewport-top');
      dialog.style.removeProperty('--tm-inquiry-viewport-bottom');
    };
  }, [open]);

  // A completed request can resolve after dismissal. Clear only its submitted draft.
  useEffect(() => {
    if (open || !receipt) return;
    setName('');
    setEmail('');
    if (projectNotes.trim() === receipt.brief) setProjectNotes('');
    setReceipt(null);
  }, [open, receipt, projectNotes, setProjectNotes]);

  const confirmation = receipt?.serviceId === service.id && receipt.brief === projectNotes.trim()
    ? receipt : null;

  useEffect(() => {
    if (open && confirmation) thanksRef.current?.focus();
  }, [open, confirmation]);

  useEffect(() => {
    if (!copyStatus) return;
    const timer = window.setTimeout(() => setCopyStatus(''), 2200);
    return () => window.clearTimeout(timer);
  }, [copyStatus]);

  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(studioEmail);
      setCopyStatus('Email copied');
    } catch {
      setCopyStatus('Use the email link to contact the studio.');
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    const submitted: Receipt = {
      name: name.trim(), email: email.trim(), serviceId: service.id,
      projectType: service.title, brief: projectNotes.trim(),
    };
    const controller = new AbortController();
    sending.current = controller;
    setPending(true);
    setError('');
    const timeout = window.setTimeout(() => controller.abort(), 15_000);
    const scope = `${service.number} · ${service.title}`;
    try {
      const response = await fetch(`https://formsubmit.co/ajax/${studioEmail}`, {
        method: 'POST',
        signal: controller.signal,
        referrerPolicy: 'origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          name: submitted.name,
          email: submitted.email,
          scope,
          message: submitted.brief || 'Looking forward to discussing this project.',
          _replyto: submitted.email,
          _subject: `TUMANEEN Inquiry: ${scope} — ${submitted.name}`,
          _url: window.location.origin + window.location.pathname,
          _captcha: 'false',
        }),
      });
      if (!response.ok) throw new Error('Inquiry delivery failed');
      const result = await response.json();
      if (result.success !== true && result.success !== 'true') throw new Error('Inquiry was declined');
      setReceipt(submitted);
    } catch {
      setError(controller.signal.aborted
        ? 'The email service is taking too long. We could not confirm delivery. Your details are still here. Please try again or send by email.'
        : 'We could not confirm delivery. Your details are still here. Please try again or send by email.');
    } finally {
      window.clearTimeout(timeout);
      sending.current = null;
      setPending(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      id="contact-form"
      className="tm-inquiry-dialog"
      aria-labelledby="tm-contact-title"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onPointerDown={event => { backdropPress.current = event.target === event.currentTarget; }}
      onClick={event => {
        const startedOutside = backdropPress.current;
        backdropPress.current = false;
        if (!startedOutside || event.target !== event.currentTarget) return;
        const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
        if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) onClose();
      }}
    >
      <div className="tm-inquiry-sheet">
        <div className="tm-paper-grain" aria-hidden="true" />
        <header className="tm-inquiry-header">
          <h2 id="tm-contact-title">Start a project</h2>
          <button ref={closeRef} type="button" className="tm-inquiry-close"
            aria-label="Close project inquiry" onClick={onClose}>
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <div className="tm-inquiry-email">
          <a href={`mailto:${studioEmail}`}>{studioEmail}</a>
          <button type="button" className="tm-inquiry-copy" aria-label={'Copy ' + studioEmail} onClick={copyEmail}>
            {copyStatus === 'Email copied' ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
          </button>
          <span role="status" className="tm-inquiry-copy-status">{copyStatus}</span>
        </div>
        {confirmation ? (
          <div className="tm-inquiry-result">
            <h3 ref={thanksRef} tabIndex={-1}>Thank you, {confirmation.name}.</h3>
            <dl>
              <dt>Reply to</dt><dd>{confirmation.email}</dd>
              <dt>Project type</dt><dd>{confirmation.projectType}</dd>
              {confirmation.brief && <><dt>Project brief</dt><dd>{confirmation.brief}</dd></>}
            </dl>
            <button type="button" className="tm-inquiry-action" onClick={() => {
              setReceipt(null); setName(''); setEmail(''); setProjectNotes('');
              closeRef.current?.focus({ preventScroll: true });
            }}>Write another note</button>
          </div>
        ) : (
          <form className="tm-inquiry-form" aria-busy={pending} onSubmit={submit}>
            <fieldset disabled={pending}>
              <legend>Project type</legend>
              <div className="tm-inquiry-types">
                {SERVICES_LIST.map(item => (
                  <button key={item.id} type="button" aria-pressed={service.id === item.id}
                    onClick={() => onSelectService(item.id)}>{item.shortTitle}</button>
                ))}
              </div>
            </fieldset>
            <div className="tm-inquiry-details">
              <label htmlFor="tm-client-name">Name
                <input id="tm-client-name" type="text" autoComplete="name" required pattern={'.*\\S.*'}
                  disabled={pending} value={name} onChange={event => setName(event.target.value)} />
              </label>
              <label htmlFor="tm-client-email">Email
                <input id="tm-client-email" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} required
                  disabled={pending} value={email} onChange={event => setEmail(event.target.value)} />
              </label>
            </div>
            <label htmlFor="tm-project-brief">Project brief (optional)
              <textarea id="tm-project-brief" rows={3} placeholder="What do you have in mind?"
                disabled={pending} value={projectNotes} onChange={event => setProjectNotes(event.target.value)} />
            </label>
            {error && (
              <div className="tm-inquiry-error">
                <p role="alert">{error}</p>
                <a href={emailDraftHref}>Open email draft</a>
              </div>
            )}
            <button type="submit" className="tm-inquiry-action" disabled={pending}>
              <Send size={15} aria-hidden="true" />{pending ? 'Sending…' : 'Send inquiry'}
            </button>
          </form>
        )}
      </div>
    </dialog>
  );
}


