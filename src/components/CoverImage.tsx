import { useState } from 'react';
import { Disc3, Film } from 'lucide-react';

interface CoverImageProps {
  src: string;
  alt: string;
  isVideo?: boolean;
  className?: string;
}

export function CoverImage({ src, alt, isVideo = false, className = '' }: CoverImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`flex items-center justify-center bg-gradient-to-br from-[#1C1F26] to-[#111317] text-[#F26D3D]/80 ${className}`}
        aria-label={alt}
      >
        {isVideo ? <Film className="h-1/3 w-1/3" strokeWidth={1.6} /> : <Disc3 className="h-1/3 w-1/3" strokeWidth={1.6} />}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}
