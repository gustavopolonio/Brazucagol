"use client";

import Image from "next/image";
import { useState, type ReactNode } from "react";

/**
 * An image whose address came from the server, or `fallback` when there is none or it does not load.
 * Render it with the address as `key`, so that a new image is tried after one that failed.
 */
export function RemoteImage({
  alt,
  fallback,
  imageUrl,
}: Readonly<{
  alt: string;
  fallback: ReactNode;
  imageUrl?: string;
}>) {
  const [hasFailed, setHasFailed] = useState(false);

  if (!imageUrl || hasFailed) {
    return fallback;
  }

  // `unoptimized`: the image can be in any host, and next/image throws for the ones not in next.config.ts.
  return (
    <Image
      alt={alt}
      className="h-full w-full object-contain"
      height={100}
      onError={() => setHasFailed(true)}
      src={imageUrl}
      unoptimized
      width={100}
    />
  );
}
