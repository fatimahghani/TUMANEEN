interface ServiceItem {
  id: string;
  number: string;
  title: string;
  shortTitle: string;
}

export const SERVICES_LIST: ServiceItem[] = [
  { id: 'brand-identity', number: '01', title: 'Brand Identity', shortTitle: 'Branding' },
  { id: 'packaging-design', number: '02', title: 'Packaging Design', shortTitle: 'Packaging' },
  { id: 'ui-ux-design', number: '03', title: 'UI/UX Design', shortTitle: 'UI/UX' },
  { id: 'motion-graphics', number: '04', title: 'Motion Graphics', shortTitle: 'Motion' },
];
