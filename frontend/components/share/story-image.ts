/** The size of a Story. */
export const STORY_WIDTH = 1080;
export const STORY_HEIGHT = 1920;

const CENTER = STORY_WIDTH / 2;
const MAX_TEXT_WIDTH = 920;
const MIN_FONT_SIZE = 24;
const IMAGE_TIMEOUT_MILLISECONDS = 8_000;
const CREST_SIZE = 130;
/** Between the crest and the name of the club. */
const CREST_GAP = 28;

const YELLOW = "#ffd84a";
const GREEN = "#b8ef45";
const WHITE = "#ffffff";

// Instagram covers about 250 pixels at the top and 340 at the bottom of a Story with its own buttons.
const LAYOUT = {
  avatarBottom: 1135,
  avatarTop: 325,
  clubCenter: 1418,
  goalsBaseline: 1328,
  handleBaseline: 1588,
  inviteBaseline: 1532,
  levelBaseline: 1264,
  logoBaseline: 318,
  nameBaseline: 1202,
};

export type StoryTexts = {
  clubName: string | null;
  goals: string;
  handle: string;
  invite: string;
  level: string;
  name: string;
};

type StoryTextValues = {
  clubName: string | null;
  handle: string;
  inviteLink: string;
  level: { id: number; name: string | null };
  name: string;
  totalGoals: number;
};

type TextStyle = { baseline: number; color: string; maxFontSize: number; maxWidth?: number };

export function getStoryTexts({
  clubName,
  handle,
  inviteLink,
  level,
  name,
  totalGoals,
}: StoryTextValues): StoryTexts {
  return {
    clubName,
    goals: `${totalGoals.toLocaleString("pt-BR")} ${totalGoals === 1 ? "gol" : "gols"}`,
    handle: `@${handle}`,
    // Shorter, because nobody can touch a link that is in an image: it has to be typed.
    invite: `Jogue comigo: ${inviteLink.replace(/^https?:\/\//, "")}`,
    level: level.name ? `Nível ${level.id} · ${level.name}` : `Nível ${level.id}`,
    name,
  };
}

/** The biggest size, up to `maxFontSize`, that fits. The width of a text grows with the size of the font. */
export function getFittingFontSize(maxFontSize: number, widthAtMaxFontSize: number, maxWidth: number): number {
  return widthAtMaxFontSize <= maxWidth
    ? maxFontSize
    : Math.max(MIN_FONT_SIZE, Math.floor((maxFontSize * maxWidth) / widthAtMaxFontSize));
}

/** Where to draw an image so that it covers the whole Story, without changing its proportion. */
export function getCoverBox(imageWidth: number, imageHeight: number) {
  const scale = Math.max(STORY_WIDTH / imageWidth, STORY_HEIGHT / imageHeight);
  const width = imageWidth * scale;
  const height = imageHeight * scale;

  return { height, left: (STORY_WIDTH - width) / 2, top: (STORY_HEIGHT - height) / 2, width };
}

/**
 * Where to look for the crest, in order. The first address is of this app (the image optimizer of Next), because the
 * browser does not let a canvas with an image of another site become a file, unless that site allows it.
 */
export function getCrestSources(crestUrl: string): string[] {
  return [`/_next/image?url=${encodeURIComponent(crestUrl)}&w=256&q=75`, crestUrl];
}

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const timeout = window.setTimeout(
      () => reject(new Error("The image took too long to load")),
      IMAGE_TIMEOUT_MILLISECONDS,
    );

    image.crossOrigin = "anonymous";
    image.onload = () => {
      window.clearTimeout(timeout);
      resolve(image);
    };
    image.onerror = () => {
      window.clearTimeout(timeout);
      reject(new Error("The image could not be loaded"));
    };
    image.src = source;
  });
}

/** `null` when it cannot be loaded: the Story then has only the name of the club. */
export async function loadCrest(crestUrl: string | undefined): Promise<HTMLImageElement | null> {
  for (const source of crestUrl ? getCrestSources(crestUrl) : []) {
    try {
      return await loadImage(source);
    } catch {
      // The next source may work.
    }
  }

  return null;
}

/** Leaves the canvas ready to draw or to measure this text. */
function setFittingFont(
  context: CanvasRenderingContext2D,
  text: string,
  fontFamily: string,
  { maxFontSize, maxWidth = MAX_TEXT_WIDTH }: Pick<TextStyle, "maxFontSize" | "maxWidth">,
): void {
  context.font = `900 ${maxFontSize}px ${fontFamily}`;
  const fontSize = getFittingFontSize(maxFontSize, context.measureText(text).width, maxWidth);
  context.font = `900 ${fontSize}px ${fontFamily}`;
}

function drawCenteredText(
  context: CanvasRenderingContext2D,
  text: string,
  fontFamily: string,
  { baseline, color, ...fontStyle }: TextStyle,
): void {
  setFittingFont(context, text, fontFamily, fontStyle);
  context.fillStyle = color;
  // The last parameter only matters for a text that does not fit even in the smallest size.
  context.fillText(text, CENTER, baseline, fontStyle.maxWidth ?? MAX_TEXT_WIDTH);
}

/** Everything is measured in the size of a Story, and the canvas may have another one. */
function setStoryScale(context: CanvasRenderingContext2D): void {
  context.setTransform(context.canvas.width / STORY_WIDTH, 0, 0, context.canvas.height / STORY_HEIGHT, 0, 0);
}

function drawBackground(context: CanvasRenderingContext2D, background: HTMLImageElement): void {
  const { height, left, top, width } = getCoverBox(background.naturalWidth, background.naturalHeight);
  context.drawImage(background, left, top, width, height);

  // Dark at the ends, where the texts are, and clear around the avatar.
  const shade = context.createLinearGradient(0, 0, 0, STORY_HEIGHT);
  shade.addColorStop(0, "rgba(4, 28, 14, 0.9)");
  shade.addColorStop(0.24, "rgba(4, 28, 14, 0.35)");
  shade.addColorStop(0.52, "rgba(4, 28, 14, 0.1)");
  shade.addColorStop(0.63, "rgba(4, 28, 14, 0.82)");
  shade.addColorStop(1, "rgba(4, 28, 14, 0.95)");
  context.fillStyle = shade;
  context.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT);
}

function drawLogo(context: CanvasRenderingContext2D, fontFamily: string): void {
  const [firstPart, lastPart] = ["BRAZUCA", "GOL"];
  context.font = `900 104px ${fontFamily}`;
  const firstWidth = context.measureText(firstPart).width;
  const left = CENTER - (firstWidth + context.measureText(lastPart).width) / 2;

  context.textAlign = "left";
  context.fillStyle = YELLOW;
  context.fillText(firstPart, left, LAYOUT.logoBaseline);
  context.fillStyle = GREEN;
  context.fillText(lastPart, left + firstWidth, LAYOUT.logoBaseline);
  context.textAlign = "center";
}

/** In the middle of the Story, whatever the size of the canvas. */
export function drawStoryAvatar(context: CanvasRenderingContext2D, avatar: HTMLCanvasElement): void {
  setStoryScale(context);
  const height = LAYOUT.avatarBottom - LAYOUT.avatarTop;
  const width = (avatar.width / avatar.height) * height;

  context.drawImage(avatar, CENTER - width / 2, LAYOUT.avatarTop, width, height);
}

function drawClub(
  context: CanvasRenderingContext2D,
  clubName: string,
  crest: HTMLImageElement | null,
  fontFamily: string,
): void {
  const crestRoom = crest ? CREST_SIZE + CREST_GAP : 0;
  const maxWidth = MAX_TEXT_WIDTH - crestRoom;
  setFittingFont(context, clubName, fontFamily, { maxFontSize: 60, maxWidth });
  const textWidth = Math.min(context.measureText(clubName).width, maxWidth);
  const left = CENTER - (crestRoom + textWidth) / 2;

  if (crest) {
    // A SVG without a size says 0.
    const proportion = crest.naturalWidth && crest.naturalHeight ? crest.naturalWidth / crest.naturalHeight : 1;
    const width = proportion >= 1 ? CREST_SIZE : CREST_SIZE * proportion;
    const height = proportion >= 1 ? CREST_SIZE / proportion : CREST_SIZE;
    context.drawImage(crest, left + (CREST_SIZE - width) / 2, LAYOUT.clubCenter - height / 2, width, height);
  }

  context.textAlign = "left";
  context.textBaseline = "middle";
  context.fillStyle = WHITE;
  context.fillText(clubName, left + crestRoom, LAYOUT.clubCenter, maxWidth);
  context.textAlign = "center";
  context.textBaseline = "alphabetic";
}

function drawTexts(context: CanvasRenderingContext2D, texts: StoryTexts, crest: HTMLImageElement | null): void {
  const { fontFamily } = getComputedStyle(document.body);
  context.textAlign = "center";
  // The scale of the canvas does not change a shadow.
  context.shadowBlur = (12 * context.canvas.width) / STORY_WIDTH;
  context.shadowColor = "rgba(0, 0, 0, 0.75)";
  drawLogo(context, fontFamily);
  drawCenteredText(context, texts.name, fontFamily, { baseline: LAYOUT.nameBaseline, color: WHITE, maxFontSize: 92 });
  drawCenteredText(context, texts.level, fontFamily, { baseline: LAYOUT.levelBaseline, color: GREEN, maxFontSize: 44 });
  drawCenteredText(context, texts.goals, fontFamily, { baseline: LAYOUT.goalsBaseline, color: YELLOW, maxFontSize: 52 });

  if (texts.clubName) {
    drawClub(context, texts.clubName, crest, fontFamily);
  }

  drawCenteredText(context, texts.invite, fontFamily, { baseline: LAYOUT.inviteBaseline, color: WHITE, maxFontSize: 40 });
  drawCenteredText(context, texts.handle, fontFamily, { baseline: LAYOUT.handleBaseline, color: YELLOW, maxFontSize: 48 });
}

function createStoryCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");

  if (!context) {
    releaseCanvases(canvas);
    throw new Error("The browser cannot draw the image");
  }

  setStoryScale(context);

  return { canvas, context };
}

/** Everything that the Story shows around the avatar. */
export type StoryDrawing = {
  backgroundUrl: string;
  crestUrl: string | undefined;
  texts: StoryTexts;
};

/** Draws the Story and returns it as a PNG. Everything happens in the browser of the player. */
export async function createStoryImage({
  avatar,
  backgroundUrl,
  crestUrl,
  texts,
}: StoryDrawing & { avatar: HTMLCanvasElement }): Promise<Blob> {
  const [background, crest] = await Promise.all([loadImage(backgroundUrl), loadCrest(crestUrl)]);
  const { canvas, context } = createStoryCanvas(STORY_WIDTH, STORY_HEIGHT);
  drawBackground(context, background);
  drawStoryAvatar(context, avatar);
  drawTexts(context, texts, crest);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The image could not be saved"))), "image/png");
  });
}

/** Some phones have little memory for canvases, and only give it back when the canvas has no size. */
export function releaseCanvases(...canvases: HTMLCanvasElement[]): void {
  for (const canvas of canvases) {
    canvas.width = 0;
    canvas.height = 0;
  }
}

/** What is behind and in front of the avatar. In a video they never change, so they are drawn only once. */
export type StoryLayers = { background: HTMLCanvasElement; texts: HTMLCanvasElement };

/** Who gets the layers gives them back with `releaseCanvases`. */
export async function createStoryLayers(
  { backgroundUrl, crestUrl, texts }: StoryDrawing,
  { height, width }: { height: number; width: number },
): Promise<StoryLayers> {
  const [background, crest] = await Promise.all([loadImage(backgroundUrl), loadCrest(crestUrl)]);
  const backgroundLayer = createStoryCanvas(width, height);
  let textsLayer: ReturnType<typeof createStoryCanvas> | null = null;

  try {
    textsLayer = createStoryCanvas(width, height);
    drawBackground(backgroundLayer.context, background);
    drawTexts(textsLayer.context, texts, crest);

    return { background: backgroundLayer.canvas, texts: textsLayer.canvas };
  } catch (error) {
    releaseCanvases(backgroundLayer.canvas, ...(textsLayer ? [textsLayer.canvas] : []));
    throw error;
  }
}
