import { type CSSProperties, useEffect, useMemo, useState } from 'react';

interface Props {
  iconUrl: string;
  alt: string;
  animated?: boolean;
  frameTime?: number;
  animationsEnabled?: boolean;
  className?: string;
  style?: CSSProperties;
  loading?: 'eager' | 'lazy';
  draggable?: boolean;
  onError?: () => void;
}

export function AnimatedIcon({ iconUrl, alt, animated = false, frameTime = 1, animationsEnabled = true, className, style: imageStyle, loading, draggable, onError }: Props) {
  const [frameCount, setFrameCount] = useState(1);

  useEffect(() => {
    if (!animated) {
      setFrameCount(1);
      return;
    }
    const img = new Image();
    img.onload = () => {
      const width = img.naturalWidth || 1;
      const height = img.naturalHeight || width;
      const guessedFrames = Math.max(1, Math.floor(height / Math.max(width, 1)));
      setFrameCount(guessedFrames);
    };
    img.src = iconUrl;
  }, [animated, iconUrl]);

  const durationMs = useMemo(() => {
    const ticks = Math.max(1, frameTime);
    return Math.max(300, frameCount * ticks * 50);
  }, [frameCount, frameTime]);

  if (!animated || frameCount <= 1) {
    return <img src={iconUrl} alt={alt} className={className} style={imageStyle} loading={loading} draggable={draggable} onError={onError} />;
  }

  const style: CSSProperties = {
    ...imageStyle,
    backgroundImage: `url(${iconUrl})`,
    animationDuration: animationsEnabled ? `${durationMs}ms` : '0ms',
    animationName: animationsEnabled ? 'icon-frames' : 'none',
    backgroundPositionY: '0%',
    ['--frame-count' as string]: String(frameCount),
  };

  return <span className={['animated-icon', className].filter(Boolean).join(' ')} style={style} role="img" aria-label={alt} />;
}
