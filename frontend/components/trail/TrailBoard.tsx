import { Check, Shield, X } from "lucide-react";
import Image from "next/image";
import type { CSSProperties, ReactNode } from "react";

import { Button } from "@/components/ui/Button";
import { RemoteImage } from "@/components/ui/RemoteImage";
import { cn } from "@/lib/cn";

import { getBallPoint, getGoalkeeperPoint, getPieceStatus, TRAIL_STEPS, type BoardPoint, type TrailPieceStatus } from "./trailSteps";
import { TrailPitch } from "./TrailPitch";
import { TRAIL_PHASE_SECONDS, type TrailSequence } from "./trailSequence";

// A wide screen has the attack at the right, and a narrow one at the top.
const PLACE_CLASSES =
  "absolute -translate-x-1/2 -translate-y-1/2 landscape:top-(--across) landscape:left-(--along) portrait:top-[calc(100%-var(--along))] portrait:left-(--across)";
const PIECE_SIZE_CLASSES = "h-[clamp(44px,9cqmin,64px)] w-[clamp(44px,9cqmin,64px)]";

const PIECE_STATUS_CLASSES: Record<TrailPieceStatus, string> = {
  correct: "bg-white/25 ring-4 ring-[#7dff5a]",
  idle: "",
  picked: "bg-white/25 ring-4 ring-white",
  selectable:
    "bg-[rgba(255,213,57,0.55)] shadow-[0_0_14px_7px_rgba(255,213,57,0.6)] focus-visible:ring-4 focus-visible:ring-white enabled:hover:scale-115",
  wrong: "bg-white/25 ring-4 ring-[#ff4d3d]",
};

const PIECE_STATUS_TEXTS: Partial<Record<TrailPieceStatus, string>> = {
  correct: ", escolhida: certa",
  picked: ", escolhida",
  wrong: ", escolhida: errada",
};

const PIECE_STATUS_MARKS: Partial<Record<TrailPieceStatus, ReactNode>> = {
  correct: <Check className="h-full w-full rounded-full bg-[#1f8a1a] p-0.5" strokeWidth={4} />,
  wrong: <X className="h-full w-full rounded-full bg-[#c62a1c] p-0.5" strokeWidth={4} />,
};

function getPlaceStyle({ across, along }: BoardPoint): CSSProperties {
  return { "--across": `${across}%`, "--along": `${along}%` } as CSSProperties;
}

function ClubPiece({ crestImageUrl }: Readonly<{ crestImageUrl?: string }>) {
  return (
    <span aria-hidden className="block h-full w-full p-1 drop-shadow-[0_3px_3px_rgba(0,0,0,0.55)]">
      <RemoteImage
        alt=""
        fallback={
          <span className="flex h-full w-full items-center justify-center rounded-full border-2 border-[#10233f] bg-white text-[#10233f]">
            <Shield className="h-3/5 w-3/5" strokeWidth={2.5} />
          </span>
        }
        imageUrl={crestImageUrl}
        key={crestImageUrl}
      />
    </span>
  );
}

type TrailBoardProps = {
  crestImageUrl?: string;
  // Nothing can be picked, although it is the turn of the player.
  isLocked: boolean;
  onPick: (pieceId: string) => void;
  sequence: TrailSequence;
};

/** Everything here comes from the sequence. It fills the space of its parent, which must have a size. */
export function TrailBoard({ crestImageUrl, isLocked, onPick, sequence }: Readonly<TrailBoardProps>) {
  const isBallMoving = sequence.phase === "passing" || sequence.phase === "shot" || sequence.phase === "lost";
  const moveStyle = { transitionDuration: `${TRAIL_PHASE_SECONDS.passing}s` };

  return (
    <div className="relative overflow-hidden rounded-[18px] border border-[#8fce7c] shadow-[0_18px_40px_rgba(0,0,0,0.45)] [container-type:size] landscape:aspect-video landscape:w-[min(100cqw,177.77cqh,1180px)] portrait:aspect-[9/16] portrait:w-[min(100cqw,56.25cqh)]">
      {/* In a layer of its own, so that the grass is not drawn again while the ball moves. */}
      <div className="absolute inset-0 will-change-transform">
        <TrailPitch className="h-full w-full portrait:hidden" />
        <TrailPitch className="h-full w-full landscape:hidden" isUpright />
        <div className="absolute inset-0 shadow-[inset_0_0_50px_rgba(8,38,6,0.7)]" />
      </div>

      {TRAIL_STEPS.map(({ id, label, name, pieces }, stepIndex) => (
        <div aria-label={name} className="contents" key={id} role="group">
          <span
            aria-hidden
            className="absolute text-[clamp(10px,2.4cqmin,16px)] font-black tracking-[0.12em] whitespace-nowrap text-white/65 uppercase landscape:top-[5.5%] landscape:left-(--along) landscape:-translate-x-1/2 landscape:-translate-y-1/2 portrait:top-[calc(100%-var(--along))] portrait:left-[5.5%] portrait:-translate-x-1/2 portrait:-translate-y-1/2 portrait:rotate-180 portrait:[writing-mode:vertical-rl]"
            style={getPlaceStyle({ across: 0, along: pieces.reduce((total, piece) => total + piece.along, 0) / pieces.length })}
          >
            {label}
          </span>
          {pieces.map((piece, pieceIndex) => {
            const turnStatus = getPieceStatus(sequence, stepIndex, piece.id);
            const status = turnStatus === "selectable" && isLocked ? "idle" : turnStatus;

            return (
              <Button
                aria-label={`${name}, peça ${pieceIndex + 1} de ${pieces.length}${PIECE_STATUS_TEXTS[status] ?? ""}`}
                className={cn(PLACE_CLASSES, PIECE_SIZE_CLASSES, "touch-manipulation outline-none disabled:cursor-default disabled:opacity-100", PIECE_STATUS_CLASSES[status])}
                data-trail-piece={status}
                disabled={status !== "selectable"}
                key={piece.id}
                onClick={() => onPick(piece.id)}
                // The key that picked the piece before, still down, does not pick this one.
                onKeyDown={(event) => {
                  if (event.repeat && event.key === "Enter") event.preventDefault();
                }}
                radius="full"
                style={getPlaceStyle(piece)}
              >
                <ClubPiece crestImageUrl={crestImageUrl} />
                <span aria-hidden className="absolute -top-1 -right-1 h-[45%] w-[45%] text-white">{PIECE_STATUS_MARKS[status]}</span>
              </Button>
            );
          })}
        </div>
      ))}

      <span
        aria-hidden
        className={cn(
          PLACE_CLASSES,
          "flex h-[clamp(28px,6cqmin,44px)] w-[clamp(28px,6cqmin,44px)] items-center justify-center rounded-full border-2 border-[#7a5a12] bg-[radial-gradient(circle_at_35%_30%,#ffe9a3,#c9962c)] text-[clamp(12px,2.6cqmin,18px)] font-black text-[#4a3508] shadow-[0_3px_5px_rgba(0,0,0,0.5)] transition-[left,top] ease-out motion-reduce:transition-none",
        )}
        style={{ ...getPlaceStyle(getGoalkeeperPoint(sequence)), ...moveStyle }}
      >
        G
      </span>
      <span
        aria-hidden
        className={cn(PLACE_CLASSES, "pointer-events-none h-[clamp(18px,3.6cqmin,28px)] w-[clamp(18px,3.6cqmin,28px)] transition-[left,top] ease-out motion-reduce:transition-none")}
        style={{ ...getPlaceStyle(getBallPoint(sequence)), ...moveStyle }}
      >
        <Image
          alt=""
          className={cn("h-full w-full object-contain drop-shadow-[0_2px_2px_rgba(0,0,0,0.6)]", isBallMoving && "animate-spin motion-reduce:animate-none")}
          height={44}
          src="/images/ui/soccer-ball.png"
          width={44}
        />
      </span>
    </div>
  );
}
