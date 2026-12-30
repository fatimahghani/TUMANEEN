export interface BrandShowcase {
  displayName: string;
  hero: { file: string; title: string; caption: string };
  headline: string;
  introduction: string;
  applicationHeading: string;
  images: {
    file: string;
    title: string;
    caption: string;
    layout: 'wide' | 'left' | 'right';
    crop?: { x: number; y: number; width: number; height: number };
  }[];
  details: { file: string; title: string; caption: string }[];
}

// Crops are percentage bounds for presentation only. The full source boards remain in details.
export const BRAND_SHOWCASES: Record<string, BrandShowcase> = {
  'lumera-candle-identity': {
    displayName: 'LUMERA',
    hero: {
      file: 'behance-lumera-fs-09.jpg',
      title: 'Marigold Night',
      caption: 'A lit candle and illustrated box, surrounded by marigolds.',
    },
    headline: 'Where light becomes ritual.',
    introduction:
      'LUMERA is a scented candle identity inspired by light, memory and everyday ritual. A radiant sun, arched labels and nocturnal illustrations connect three scent atmospheres across ceramic vessels, packaging and printed pieces.',
    applicationHeading: 'Objects for everyday rituals',
    images: [
      {
        file: 'behance-lumera-fs-03.jpg',
        title: 'Ceramic vessels',
        caption: 'Three blush ceramic candles, with arched labels and gold lids, suspended from a natural branch.',
        layout: 'left',
      },
      {
        file: 'behance-lumera-fs-04.jpg',
        title: 'Paper and print',
        caption: 'Botanical stationery and a framed campaign poster extend the identity beyond the vessel.',
        layout: 'right',
      },
      {
        file: 'behance-lumera-fs-05.jpg',
        title: 'The scent collection',
        caption: 'Illustrated packaging and candle details arranged against a starry backdrop.',
        layout: 'wide',
      },
      {
        file: 'behance-lumera-fs-06.jpg',
        title: 'Ritual matchboxes',
        caption: 'Gold sun, arch and botanical motifs on deep brown matchboxes.',
        layout: 'left',
      },
      {
        file: 'behance-lumera-fs-08.jpg',
        title: 'A glow at dusk',
        caption: 'The identity across an arched storefront concept, lit from within.',
        layout: 'right',
      },
    ],
    details: [
      {
        file: 'behance-lumera-fs-01.jpg',
        title: 'Identity and story',
        caption: 'The radiant sun emblem, wordmark and Light. Memory. Ritual. brand story.',
      },
      {
        file: 'behance-lumera-fs-02.jpg',
        title: 'Three scent atmospheres',
        caption: 'After the Rain, Casa Rosa and Marigold Night, with their individual scent notes.',
      },
      {
        file: 'behance-lumera-cover.jpg',
        title: 'The candle collection',
        caption: 'Three lit candles arranged on pale stone, with teal, plum and brown labels.',
      },
      {
        file: 'behance-lumera-fs-07.jpg',
        title: 'Storefront study',
        caption: 'An alternate view of the illuminated arched storefront concept.',
      },
      {
        file: 'behance-lumera-fs-10.jpg',
        title: 'Identity cards',
        caption: 'The sun emblem and contact details across burgundy and ivory cards.',
      },
    ],
  },
  'riwaq-fragrance-identity': {
    displayName: 'RIWAQ',
    hero: {
      file: 'behance-riwaq-cover.jpg',
      title: 'The fragrance collection',
      caption: 'Four fragrances, arranged on stone steps in warm architectural light.',
    },
    headline: 'A fragrance rooted in place.',
    introduction:
      'RIWAQ brings architectural arches and desert heritage into a fragrance identity. Arabic calligraphy and a high-contrast Latin serif carry through four scent atmospheres: Layl, Sahra, Noor and Ajwad, with glass bottles and arched packaging.',
    applicationHeading: 'From bottle to everyday ritual',
    images: [
      {
        file: 'behance-riwaq-07.jpg',
        title: 'The complete collection',
        caption: 'Bottles, boxes and a gift bag together in a sunlit architectural setting.',
        layout: 'wide',
        crop: { x: 3.2, y: 18.4, width: 55.9, height: 70 },
      },
      {
        file: 'behance-riwaq-05.jpg',
        title: 'Arch packaging',
        caption: 'Ivory boxes with arched windows, arranged on warm stone steps.',
        layout: 'left',
        crop: { x: 3, y: 19.6, width: 58.4, height: 74.4 },
      },
      {
        file: 'behance-riwaq-09.jpg',
        title: 'Noor, in morning light',
        caption: 'A quiet morning setting for the Noor bottle.',
        layout: 'right',
        crop: { x: 0.1, y: 27.9, width: 33.4, height: 50.7 },
      },
      {
        file: 'behance-riwaq-08.jpg',
        title: 'Layl, after dark',
        caption: 'The Layl bottle beside a lantern in a night scene.',
        layout: 'left',
        crop: { x: 21.1, y: 7.4, width: 30.7, height: 85.2 },
      },
      {
        file: 'behance-riwaq-09.jpg',
        title: 'Sahra, in afternoon light',
        caption: 'The Sahra bottle in a warm afternoon setting.',
        layout: 'right',
        crop: { x: 34.1, y: 27.9, width: 31.6, height: 50.7 },
      },
    ],
    details: [
      {
        file: 'behance-riwaq-01.jpg',
        title: 'Identity and introduction',
        caption: 'The fragrance collection and the Inspired by Land, Rooted in Culture introduction.',
      },
      {
        file: 'behance-riwaq-02.jpg',
        title: 'The dual-script identity',
        caption: 'Arabic calligraphy, Latin lettering and the logo construction study.',
      },
      {
        file: 'behance-riwaq-03.jpg',
        title: 'A desert palette',
        caption: 'Crimson, sand, espresso, ivory and brass alongside architectural landscape imagery.',
      },
      {
        file: 'behance-riwaq-04.jpg',
        title: 'Four scent atmospheres',
        caption: 'Mood and colour studies for Layl, Sahra, Noor and Ajwad.',
      },
      {
        file: 'behance-riwaq-05.jpg',
        title: 'Packaging design',
        caption: 'The complete arch packaging board with material and form notes.',
      },
      {
        file: 'behance-riwaq-06.jpg',
        title: 'Bottle design',
        caption: 'The four-bottle lineup with notes on glass, caps and the monogram.',
      },
      {
        file: 'behance-riwaq-07.jpg',
        title: 'Collection in context',
        caption: 'The complete collection scene with bottles, outer boxes and a gift bag.',
      },
      {
        file: 'behance-riwaq-08.jpg',
        title: 'Atmospheric scenes',
        caption: 'Three settings, from lantern light to travel and a sunlit arch.',
      },
      {
        file: 'behance-riwaq-09.jpg',
        title: 'Morning, afternoon, night',
        caption: 'The full lifestyle triptych for Noor, Sahra and Layl.',
      },
      {
        file: 'behance-riwaq-10.jpg',
        title: 'Closing identity',
        caption: 'The final RIWAQ identity and project credits.',
      },
    ],
  },
  'roast-and-rhythm-cafe': {
    displayName: 'Roast & Rhythm',
    hero: {
      file: 'behance-roast-fs-11c.jpg',
      title: 'Packed with personality',
      caption: 'A terracotta cup, kraft takeaway box, coffee tin and bag bring the collection together.',
    },
    headline: 'Coffee aur guftagu.',
    introduction:
      'Roast & Rhythm is a café identity inspired by everyday chai breaks, coffee rituals and the rhythm of city life. Playful typography, warm colours and illustrated details connect the menu, cups, takeaway packaging and café spaces.',
    applicationHeading: 'The identity around the café',
    images: [
      {
        file: 'behance-roast-fs-07.jpg',
        title: 'The takeaway cup',
        caption: 'A terracotta cup framed with intricate borders and the Roast & Rhythm wordmark.',
        layout: 'left',
        crop: { x: 42.8, y: 0, width: 57.2, height: 100 },
      },
      {
        file: 'behance-roast-fs-06.jpg',
        title: 'A modern mehfil',
        caption: 'A framed café menu, coffee cup and printed table details.',
        layout: 'right',
        crop: { x: 40.1, y: 0, width: 59.9, height: 100 },
      },
      {
        file: 'behance-roast-fs-11a.jpg',
        title: 'Worn around the café',
        caption: 'The wordmark and monogram on shirts, caps and aprons.',
        layout: 'wide',
      },
      {
        file: 'behance-roast-fs-10.jpg',
        title: 'A place to gather',
        caption: 'The café storefront concept, with the wordmark above arched windows and outdoor tables.',
        layout: 'left',
        crop: { x: 38.9, y: 0, width: 61.1, height: 100 },
      },
      {
        file: 'behance-roast-fs-11b.jpg',
        title: 'Coffee and conversation',
        caption: 'Café interior concepts with illustrated wall art, menus and branded tableware.',
        layout: 'right',
      },
    ],
    details: [
      {
        file: 'behance-roast-fs-01.jpg',
        title: 'Identity overview',
        caption: 'The wordmark, coffee character and packaging collection.',
      },
      {
        file: 'behance-roast-fs-02.jpg',
        title: 'A moment in your rhythm',
        caption: 'The café story, inspired by chai breaks, coffee rituals and city life.',
      },
      {
        file: 'behance-roast-fs-03.jpg',
        title: 'Logo, monogram and character',
        caption: 'The primary wordmark, R&R monogram and playful coffee-cup character.',
      },
      {
        file: 'behance-roast-fs-04.jpg',
        title: 'Warm, bold, full of soul',
        caption: 'The espresso, terracotta, chai beige, tea leaf, kraft and cream palette.',
      },
      {
        file: 'behance-roast-fs-05.jpg',
        title: 'Typography in use',
        caption: 'Display and supporting type across a menu, poster and packaging label.',
      },
      {
        file: 'behance-roast-fs-06.jpg',
        title: 'Menu design',
        caption: 'The full menu board and café table setting.',
      },
      {
        file: 'behance-roast-fs-07.jpg',
        title: 'Cup design',
        caption: 'The complete takeaway cup board, including the cup in an everyday setting.',
      },
      {
        file: 'behance-roast-fs-08.jpg',
        title: 'Takeaway packaging',
        caption: 'Illustrated kraft boxes and terracotta cups at the counter and in hand.',
      },
      {
        file: 'behance-roast-fs-09.jpg',
        title: 'Table details',
        caption: 'The menu, mug, coaster, napkins and packaging in a café setting.',
      },
      {
        file: 'behance-roast-fs-10.jpg',
        title: 'Storefront design',
        caption: 'The full storefront concept and exterior signage study.',
      },
      {
        file: 'behance-roast-fs-12.jpg',
        title: 'Project credits',
        caption: 'Brand identity and packaging designed by Fatimah Ghani.',
      },
    ],
  },
};
