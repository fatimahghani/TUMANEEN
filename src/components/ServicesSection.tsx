import { ArrowUpRight } from 'lucide-react';
import { SERVICES_LIST } from '../data/services';

interface ServicesSectionProps {
  serviceId: string;
  onSelectService: (id: string) => void;
  onInquire: (id: string, trigger: HTMLButtonElement) => void;
}

export function ServicesSection({ serviceId, onSelectService, onInquire }: ServicesSectionProps) {
  return (
    <>
      <section
        id="services"
        data-editorial-services=""
        aria-label="Design Services"
        className="tm-services relative pt-10 pb-20 md:pt-14 md:pb-24 bg-[#EFE6D6] text-[#24201D] overflow-hidden"
      >
        {/* Continuous Vertical Architectural Studio Margin Lines */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-4 sm:left-10 lg:left-16 w-px bg-[#5D182B]/[0.08]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-4 sm:right-10 lg:right-16 w-px bg-[#5D182B]/[0.08]"
        />

        <div className="w-full max-w-[1280px] mx-auto px-5 sm:px-6 md:px-12">
          <h2 className="font-display mb-6">Services</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-y border-[#5D182B]/15 divide-y sm:divide-y-0 sm:divide-x divide-[#5D182B]/15">
            {SERVICES_LIST.map((service) => {
              const isSelected = serviceId === service.id;
              return (
                <div
                  key={service.id}
                  data-selected={isSelected}
                  onClick={() => onSelectService(service.id)}
                  className={`tm-service-card group relative flex flex-col justify-between gap-6 p-6 transition-all duration-300 cursor-pointer ${
                    isSelected
                      ? 'bg-[#5D182B] text-[#F0E4D2]'
                      : 'bg-transparent hover:bg-[#5D182B]/[0.03] text-[#5D182B]'
                  }`}
                >
                  <div>
                    <h3 className="font-display">{service.title}</h3>
                    <p className="tm-service-summary text-sm leading-relaxed mt-3">{service.summary}</p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Inquire about ${service.title}`}
                    aria-haspopup="dialog"
                    onClick={(event) => {
                      event.stopPropagation();
                      onInquire(service.id, event.currentTarget);
                    }}
                    className={`w-full py-3 px-4 text-xs font-mono uppercase tracking-wider flex items-center justify-between transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#F0E4D2] text-[#5D182B] hover:bg-[#D9C0A8]'
                        : 'border border-[#5D182B]/25 text-[#5D182B] group-hover:bg-[#5D182B] group-hover:text-[#F0E4D2]'
                    }`}
                  >
                    <span>Inquire</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <footer className="tm-site-footer" role="contentinfo">
        <div className="mx-auto flex w-full max-w-[1280px] flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-6 md:px-12">
          <span className="text-xs">© 2026 TUMANEEN</span>
          <div className="flex flex-wrap gap-5 text-sm">
            {[
              ['Behance', 'https://www.behance.net/fatimahghani'],
              ['LinkedIn', 'https://www.linkedin.com/in/fatimahghani/'],
              ['Instagram', 'https://www.instagram.com/tumaneen/'],
            ].map(([name, href]) => (
              <a key={name} href={href} target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-1 underline underline-offset-4">
                {name}<ArrowUpRight size={13} aria-hidden="true" />
              </a>
            ))}
          </div>
        </div>
      </footer>
    </>
  );
}
