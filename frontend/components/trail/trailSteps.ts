import type { TrailSequence } from "./trailSequence.ts";

/** In percent of the board: `along` goes from the goal of the player to the other one, `across` from one side to the other. */
export type BoardPoint = { along: number; across: number };

export type TrailPiece = BoardPoint & { id: string };

export type TrailStep = {
  id: "defence" | "midfield" | "attack";
  // Of the column in the board.
  label: string;
  // Starts the name of its pieces.
  name: string;
  // Of the status, while the player chooses.
  prompt: string;
  pieces: readonly TrailPiece[];
};

/** `selectable` and `idle` pieces were not picked. A picked one only says if it is the wrong one when the ball gets there. */
export type TrailPieceStatus = "correct" | "idle" | "picked" | "selectable" | "wrong";

// Far enough from each other for a finger, even in the board of a small phone (200 pixels wide).
export const TRAIL_STEPS: readonly TrailStep[] = [
  {
    id: "defence",
    label: "Zaga",
    name: "Zaga",
    prompt: "Sua vez: escolha uma peça na zaga",
    pieces: [
      { id: "defence-1", along: 33.5, across: 23 },
      { id: "defence-2", along: 21, across: 39 },
      { id: "defence-3", along: 21, across: 61 },
      { id: "defence-4", along: 33.5, across: 77 },
    ],
  },
  {
    id: "midfield",
    label: "Meio · 3 faixas",
    name: "Meio",
    prompt: "Sua vez: escolha uma peça no meio",
    pieces: [
      { id: "midfield-1", along: 55, across: 31 },
      { id: "midfield-2", along: 42, across: 50 },
      { id: "midfield-3", along: 55, across: 69 },
    ],
  },
  {
    id: "attack",
    label: "Ataque",
    name: "Ataque",
    prompt: "Sua vez: escolha uma peça no ataque",
    pieces: [
      { id: "attack-1", along: 72, across: 26 },
      { id: "attack-2", along: 69, across: 50 },
      { id: "attack-3", along: 72, across: 74 },
    ],
  },
];

const BALL_START: BoardPoint = { along: 13, across: 50 };
const GOALKEEPER_START: BoardPoint = { along: 86.5, across: 50 };

// Beside the piece that has it, on the side of the attack.
const BALL_DISTANCE_FROM_PIECE = 5.5;
const NET_ALONG = 93;
// How far from the middle of the goal the ball ends, and the goalkeeper when he goes to the other side.
const SHOT_DISTANCE_FROM_MIDDLE = 6;

function getPickedPiece({ pickedPieceIds }: TrailSequence): TrailPiece | null {
  const stepIndex = pickedPieceIds.length - 1;

  return TRAIL_STEPS[stepIndex]?.pieces.find(({ id }) => id === pickedPieceIds[stepIndex]) ?? null;
}

/** The side of the goal to which that piece shoots. */
function getShotAcross({ across }: BoardPoint): number {
  return 50 + (across > 50 ? SHOT_DISTANCE_FROM_MIDDLE : -SHOT_DISTANCE_FROM_MIDDLE);
}

function hasShot({ isMoveOver, pickedPieceIds }: TrailSequence): boolean {
  return isMoveOver && pickedPieceIds.length === TRAIL_STEPS.length;
}

/** Where the ball is, or goes to. */
export function getBallPoint(sequence: TrailSequence): BoardPoint {
  const piece = getPickedPiece(sequence);

  // It waits for the result.
  if (!piece || sequence.isGoal === null) {
    return BALL_START;
  }

  if (!sequence.isMoveOver) {
    return { along: piece.along + BALL_DISTANCE_FROM_PIECE, across: piece.across };
  }

  if (hasShot(sequence)) {
    // The goalkeeper holds the one of a wrong piece.
    return { along: sequence.wrongStepIndex === null ? NET_ALONG : GOALKEEPER_START.along - 2, across: getShotAcross(piece) };
  }

  // Cut before the next piece, it leaves the pitch by the nearest side.
  return { along: piece.along + 13, across: piece.across > 50 ? 95 : 5 };
}

export function getGoalkeeperPoint(sequence: TrailSequence): BoardPoint {
  const piece = getPickedPiece(sequence);

  if (!piece || !hasShot(sequence)) {
    return GOALKEEPER_START;
  }

  const shotAcross = getShotAcross(piece);

  return { along: GOALKEEPER_START.along, across: sequence.wrongStepIndex === null ? 100 - shotAcross : shotAcross };
}

export function getPieceStatus(sequence: TrailSequence, stepIndex: number, pieceId: string): TrailPieceStatus {
  const { phase, pickedPieceIds, revealedStepCount, wrongStepIndex } = sequence;

  if (pickedPieceIds[stepIndex] === pieceId) {
    if (stepIndex >= revealedStepCount) {
      return "picked";
    }

    return stepIndex === wrongStepIndex ? "wrong" : "correct";
  }

  return (phase === "ready" || phase === "choosing") && stepIndex === pickedPieceIds.length ? "selectable" : "idle";
}
