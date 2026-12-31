import { IMAGE_VARIANTS } from '../data/imageVariants';

const BASE_URL = import.meta.env.BASE_URL;

type ResponsiveImageProps = {
  src: string;
  srcSet?: string;
  sizes?: string;
  width?: number;
  height?: number;
  'data-artwork-source': string;
};

/** Match the same artwork whether its caller uses a public path or a versioned URL. */
export function artworkSource(source: string) {
  const path = source.split(/[?#]/, 1)[0];
  return path.startsWith(BASE_URL) ? path.slice(BASE_URL.length) : path.replace(/^\.?\//, '');
}

/** Let the browser select a display size; reserve the source file for explicit zoom. */
export function responsiveImageProps(source: string, sizes: string, original = false): ResponsiveImageProps {
  const key = artworkSource(source);
  const image = IMAGE_VARIANTS[key];
  const identity = { 'data-artwork-source': key };
  if (!image) return { src: source, ...identity };
  const dimensions = { width: image.width, height: image.height };
  if (original) return { src: `${BASE_URL}${key}`, ...dimensions, ...identity };
  const fallback = image.variants.find(variant => variant.width >= 1280) || image.variants[image.variants.length - 1];
  return {
    src: `${BASE_URL}${fallback.file}`,
    srcSet: image.variants.map(variant => `${BASE_URL}${variant.file} ${variant.width}w`).join(', '),
    sizes,
    ...dimensions,
    ...identity,
  };
}
