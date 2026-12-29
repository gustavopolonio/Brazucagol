import { useId } from "react";

const LENGTH = 160;
const WIDTH = 90;
const STRIPE_COUNT = 15;
const STRIPE_LENGTH = LENGTH / STRIPE_COUNT;
const NET_LINES_ALONG = [10, 12, 14];
const NET_LINES_ACROSS = [40.75, 45, 49.25];

/** The goal and the two areas of the player. The other ones are the same in the mirror. */
function PitchEnd() {
  return (
    <>
      <path d="M16 26H37V64H16M16 35H26V55H16" />
      <path d="M16 36.5H8V53.5H16" fill="#16351a" fillOpacity={0.55} />
      <path d={NET_LINES_ALONG.map((along) => `M${along} 36.5V53.5`).join("") + NET_LINES_ACROSS.map((across) => `M8 ${across}H16`).join("")} strokeOpacity={0.45} strokeWidth={0.25} />
    </>
  );
}

/** Only the drawing: the pieces and the ball are over it. `isUpright` is for a narrow screen, with the attack at the top. */
export function TrailPitch({ className, isUpright = false }: Readonly<{ className: string; isUpright?: boolean }>) {
  const grassFilterId = useId();

  return (
    <svg aria-hidden className={className} viewBox={isUpright ? `0 0 ${WIDTH} ${LENGTH}` : `0 0 ${LENGTH} ${WIDTH}`}>
      <filter height="100%" id={grassFilterId} width="100%" x="0" y="0">
        <feTurbulence baseFrequency="2.6" numOctaves="2" type="fractalNoise" />
        <feColorMatrix values="0 0 0 0 0  0 0 0 0 0.12  0 0 0 0 0  0 1.5 0 0 -0.55" />
      </filter>
      <g transform={isUpright ? `translate(0 ${LENGTH}) rotate(-90)` : undefined}>
        <rect fill="#36761d" height={WIDTH} width={LENGTH} />
        {Array.from({ length: Math.ceil(STRIPE_COUNT / 2) }, (_, index) => (
          <rect fill="#4c9a28" height={WIDTH} key={index} width={STRIPE_LENGTH} x={index * 2 * STRIPE_LENGTH} />
        ))}
        <rect filter={`url(#${grassFilterId})`} height={WIDTH} width={LENGTH} />
        <g fill="none" stroke="#eaf6e4" strokeWidth={0.9}>
          <path d="M16 10H144V80H16ZM80 10V80" />
          <circle cx={80} cy={45} r={15.5} />
          <circle cx={80} cy={45} fill="#eaf6e4" r={0.6} />
          <PitchEnd />
          <g transform={`translate(${LENGTH} 0) scale(-1 1)`}>
            <PitchEnd />
          </g>
        </g>
      </g>
    </svg>
  );
}
