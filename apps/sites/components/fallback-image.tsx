"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

/**
 * Image qui cède la place à un repli quand elle ne se charge pas (photo de
 * fiche Google expirée, image supprimée, adresse collée erronée) : jamais
 * d'icône d'image cassée sur le site. Sans repli fourni, l'image disparaît.
 */
export function FallbackImage({
  src,
  className,
  style,
  referrerPolicy,
  fallback = null,
}: {
  src: string;
  className?: string;
  style?: CSSProperties;
  referrerPolicy?: "no-referrer";
  fallback?: ReactNode;
}) {
  const ref = useRef<HTMLImageElement>(null);
  const [broken, setBroken] = useState(false);

  // L'échec peut précéder l'hydratation : `onError` ne se déclenche alors plus, on relit l'état de l'image
  useEffect(() => {
    const img = ref.current;
    if (img && img.complete && img.naturalWidth === 0) setBroken(true);
  }, [src]);

  if (broken) return <>{fallback}</>;
  return (
    <img
      ref={ref}
      src={src}
      alt=""
      className={className}
      style={style}
      referrerPolicy={referrerPolicy}
      onError={() => setBroken(true)}
    />
  );
}
