import type { CSSProperties, ReactNode } from 'react';
import { AnimatedIcon } from '../../components/AnimatedIcon';

export interface ItemSpriteProps {
  atlasStyle?: CSSProperties;
  atlasClassName?: string;
  imageUrl?: string | null;
  imageClassName?: string;
  imageStyle?: CSSProperties;
  loading?: 'eager' | 'lazy';
  draggable?: boolean;
  alt: string;
  animated?: boolean;
  frameTime?: number;
  animationsEnabled?: boolean;
  fallback?: ReactNode;
  onImageError?: () => void;
}

/** Shared atlas/static/fallback branch used by item-bearing surfaces. */
export function ItemSprite({
  atlasStyle,
  atlasClassName,
  imageUrl,
  imageClassName,
  imageStyle,
  loading,
  draggable,
  alt,
  animated = false,
  frameTime = 1,
  animationsEnabled = true,
  fallback = null,
  onImageError
}: ItemSpriteProps) {
  if (atlasStyle) {
    return <span className={['item-sprite', atlasClassName].filter(Boolean).join(' ')} style={atlasStyle} aria-hidden="true" />;
  }
  if (imageUrl) {
    return <AnimatedIcon iconUrl={imageUrl} alt={alt} animated={animated} frameTime={frameTime} animationsEnabled={animationsEnabled} className={imageClassName} style={imageStyle} loading={loading} draggable={draggable} onError={onImageError} />;
  }
  return fallback;
}
