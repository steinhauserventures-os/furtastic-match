import { useState } from 'react';

interface BreedImageProps {
  slug: string;
  emoji: string;
  size?: number;
  circular?: boolean;
  /** Stretch to fill the parent container (width/height: 100%) instead of a
   * fixed pixel size — for large showcase placements (e.g. the reveal's
   * top-match portrait) where the parent controls the box via aspect-ratio. */
  fill?: boolean;
  /** Browser hint for how wide the image shows, used with `fill` to pick a
   * file from srcset. Fixed-size images work it out from `size`. */
  sizes?: string;
  /** Top-of-page image: load right away instead of waiting until it scrolls into view. */
  priority?: boolean;
}

// Resized WebP copies made by scripts/make-webp.py (keep these widths in sync).
const BREED_WIDTHS = [96, 256, 512, 800];
const srcSet = (slug: string) => BREED_WIDTHS.map((w) => `/breeds/w/${slug}-${w}.webp ${w}w`).join(', ');

export default function BreedImage({ slug, emoji, size = 88, circular = true, fill = false, sizes, priority = false }: BreedImageProps) {
  const [imgError, setImgError] = useState(false);
  const boxStyle = fill ? { width: '100%', height: '100%' } : { width: size, height: size };

  if (!imgError) {
    return (
      <img
        src={`/breeds/w/${slug}-512.webp`}
        srcSet={srcSet(slug)}
        sizes={fill ? (sizes ?? '100vw') : `${size}px`}
        alt={slug}
        // width/height reserve the space so the page does not jump; with `fill`
        // the CSS stretches it to the box and these only set the 1:1 shape.
        width={fill ? 800 : size}
        height={fill ? 800 : size}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        fetchPriority={priority ? 'high' : 'auto'}
        onError={() => setImgError(true)}
        style={{
          ...boxStyle,
          borderRadius: circular ? '50%' : '12px',
          objectFit: 'cover',
          border: circular ? '2.5px solid #e1f5ee' : 'none',
          flexShrink: 0,
          display: 'block',
        }}
      />
    );
  }

  return (
    <div style={{
      ...boxStyle,
      borderRadius: circular ? '50%' : '12px',
      background: '#e1f5ee',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontSize: fill ? '96px' : size * 0.4,
      flexShrink: 0,
    }}>
      {emoji}
    </div>
  );
}
