export interface ServiceItem {
  id: string;
  number: string;
  title: string;
  summary: string;
  shortTitle: string;
}

export const SERVICES_LIST: ServiceItem[] = [
  { id: 'brand-identity', number: '01', title: 'Brand Identity', shortTitle: 'Branding',
    summary: 'Logos, palettes and type systems with guidelines for everyday use.' },
  { id: 'packaging-design', number: '02', title: 'Packaging Design', shortTitle: 'Packaging',
    summary: 'Labels, boxes and print-ready dielines.' },
  { id: 'ui-ux-design', number: '03', title: 'UI/UX Design', shortTitle: 'UI/UX',
    summary: 'Websites, app screens and interactive prototypes.' },
  { id: 'motion-graphics', number: '04', title: 'Motion Graphics', shortTitle: 'Motion',
    summary: 'Animated identities, social loops and interface details.' },
];
