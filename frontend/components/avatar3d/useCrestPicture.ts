import { useEffect, useState } from "react";

import { loadCrest } from "@/components/share/story-image";

import { removeWhiteBox } from "./crestImage";

type CrestPicture = {
  // Ready to print, or null: there is no crest, it is still loading or it could not be loaded.
  crest: HTMLCanvasElement | null;
  isLoading: boolean;
};

// Several avatars of the same page wear the same crest.
const crestPictures = new Map<string, Promise<HTMLCanvasElement | null>>();

async function createCrestPicture(crestUrl: string): Promise<HTMLCanvasElement | null> {
  const image = await loadCrest(crestUrl);
  if (!image) return null;
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(image, 0, 0);
  const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
  removeWhiteBox(imageData.data, canvas.width, canvas.height);
  context.putImageData(imageData, 0, 0);
  return canvas;
}

function getCrestPicture(crestUrl: string): Promise<HTMLCanvasElement | null> {
  const knownPicture = crestPictures.get(crestUrl);
  if (knownPicture) return knownPicture;
  const picture = createCrestPicture(crestUrl)
    .catch(() => null)
    .then((canvas) => {
      // The next avatar tries again.
      if (!canvas) crestPictures.delete(crestUrl);
      return canvas;
    });
  crestPictures.set(crestUrl, picture);
  return picture;
}

/** The crest to print on the shirt. A crest that cannot be loaded is left out. */
export function useCrestPicture(crestUrl: string | null | undefined): CrestPicture {
  const [loadedCrest, setLoadedCrest] = useState<{ crest: HTMLCanvasElement | null; crestUrl: string } | null>(null);

  useEffect(() => {
    if (!crestUrl) return;
    let isOutdated = false;
    getCrestPicture(crestUrl).then((crest) => {
      if (!isOutdated) setLoadedCrest({ crest, crestUrl });
    });
    return () => {
      isOutdated = true;
    };
  }, [crestUrl]);

  if (!crestUrl) return { crest: null, isLoading: false };
  return loadedCrest?.crestUrl === crestUrl ? { crest: loadedCrest.crest, isLoading: false } : { crest: null, isLoading: true };
}
