"use client";

import { useState } from "react";

import { DEFAULT_AVATAR_3D_CONFIG, type Avatar3dConfig, type Avatar3dKit } from "@/components/avatar3d/avatar3dConfig";
import { Avatar3dViewer } from "@/components/avatar3d/Avatar3dViewer";
import { DEFAULT_AVATAR_3D_ZOOM } from "@/components/avatar3d/avatar3dZoom";

// PROTOTYPE: how the home kit of São Paulo looks on the avatar. Not linked from any screen.
const SAO_PAULO_HOME_KIT: Avatar3dKit = {
  shirtPattern: "chestBands",
  shirtColor: "#ffffff",
  shirtStripeColor: "#ffffff",
  shirtBandColors: ["#ff0000", "#000000"],
  shirtSideColor: "#ff0000",
  shirtTrimColor: "#ff0000",
  shirtCuffColor: "#ffffff",
  numberColor: "#000000",
  shortsPattern: "solid",
  shortsColor: "#ffffff",
  shortsStripeColor: "#ffffff",
  shortsTrimColor: "#ffffff",
  sockColor: "#ffffff",
  sockBandColor: "#ffffff",
  // The same link as in backend/src/scripts/data/brazilianClubs.ts
  crestUrl: "https://upload.wikimedia.org/wikipedia/commons/thumb/f/f4/S%C3%A3o_Paulo_Futebol_Clube_logo_%282022%29.svg/330px-S%C3%A3o_Paulo_Futebol_Clube_logo_%282022%29.svg.png",
};

const VIEWS: { id: string; title: string; build: Avatar3dConfig["build"]; azimuth: number }[] = [
  { id: "front", title: "Frente", build: "medium", azimuth: 0 },
  { id: "three-quarter", title: "3/4", build: "medium", azimuth: 0.7 },
  { id: "back", title: "Costas", build: "medium", azimuth: Math.PI },
  { id: "lean", title: "Magro", build: "lean", azimuth: 0 },
  { id: "fat", title: "Gordo", build: "fat", azimuth: 0 },
];

export default function KitPrototypePage() {
  const [crestPosition, setCrestPosition] = useState<"left" | "center">("left");
  const [clubKits] = useState({
    left: { ...SAO_PAULO_HOME_KIT, crestPosition: "left" as const },
    center: { ...SAO_PAULO_HOME_KIT, crestPosition: "center" as const },
  });

  return (
    <main className="min-h-screen bg-[#6f9f6a] p-4">
      <button className="mb-4 rounded bg-white px-3 py-2 text-black" onClick={() => setCrestPosition(crestPosition === "left" ? "center" : "left")} type="button">
        {crestPosition === "left" ? "Escudo no centro" : "Escudo no peito esquerdo"}
      </button>
      <div className="flex flex-wrap gap-4">
        {VIEWS.map(({ id, title, build, azimuth }) => (
          <figure id={id} key={id}>
            <Avatar3dViewer
              className="h-[760px] w-[420px]"
              clubKit={clubKits[crestPosition]}
              config={{ ...DEFAULT_AVATAR_3D_CONFIG, build }}
              zoom={{ ...DEFAULT_AVATAR_3D_ZOOM, azimuth }}
            />
            <figcaption className="text-center text-white">{title}</figcaption>
          </figure>
        ))}
      </div>
    </main>
  );
}
