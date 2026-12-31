import { type ClubKit } from "@/utils/clubKit";

/**
 * Home kits, by the name of the club in `brazilianClubs.ts`. Without sponsors nor brands: only the colors and the
 * pattern of the cloth. The trademark notice of that file is valid here too.
 */
export interface ClubKitData {
  /** Of the real kit */
  season: string;
  /** How sure the colors and the pattern are. "low": no picture of the kit of this season was found. */
  confidence: "high" | "medium" | "low";
  /** Where the kit was checked */
  sources: string[];
  /** What was checked in real pictures, and what was simplified for the avatar */
  notes: string;
  kit: ClubKit;
}

const solid = (color: string) => ({ type: "solid" as const, color });

export const clubKits: Partial<Record<string, ClubKitData>> = {
  // Série A
  "Athletico Paranaense": {
    season: "2026",
    confidence: "high",
    sources: [
      "https://www.footyheadlines.com/2026/02/athletico-paranaense-2026-home-kit.html",
      "https://pt.wikipedia.org/w/index.php?title=Club_Athletico_Paranaense&action=raw",
      "https://commons.wikimedia.org/wiki/File:Kit_body_cap26h.png",
    ],
    notes: "Front and back seen in photos. The color of the number was not seen on a real shirt.",
    kit: {
      shirt: {
        pattern: {
          type: "diagonalStripes",
          stripes: [
            { color: "#931829", width: 1 },
            { color: "#111113", width: 1 },
          ],
          repeats: 5,
          fadeColor: "#111113",
        },
        backColor: null,
        sleeveColor: "#111113",
        cuffColor: "#111113",
        collarColor: "#111113",
        side: null,
        numberColor: "#ffffff",
        numberOutlineColor: null,
        crestPosition: "leftChest",
        crestColor: "#ffffff",
      },
      shorts: {
        pattern: solid("#111113"),
        hemColor: "#931829",
        sideColor: "#111113",
        numberColor: "#ffffff",
      },
      socks: { color: "#e00000", bandColor: "#e00000" },
    },
  },
  "Atlético Mineiro": {
    season: "2026",
    confidence: "high",
    sources: [
      "https://www.footyheadlines.com/2025/12/new-no-more-adidas-nike-atletico-mineiro-2026-home-away-kits.html",
      "https://pt.wikipedia.org/wiki/Clube_Atl%C3%A9tico_Mineiro",
    ],
    notes: "Front and back seen in photos. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: {
          type: "verticalStripes",
          stripes: [
            { color: "#ffffff", width: 8 },
            { color: "#b08d4a", width: 1 },
            { color: "#15141a", width: 8 },
            { color: "#b08d4a", width: 1 },
          ],
          repeats: 9,
        },
        backColor: "#15141a",
        sleeveColor: "#15141a",
        cuffColor: "#ffffff",
        collarColor: "#ffffff",
        side: { color: "#ffffff", width: 0.05 },
        numberColor: "#ffffff",
        numberOutlineColor: null,
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#15141a"),
        hemColor: "#15141a",
        sideColor: "#ffffff",
        numberColor: "#ffffff",
      },
      socks: { color: "#000000", bandColor: "#000000" },
    },
  },
  Bahia: {
    season: "2026",
    confidence: "medium",
    sources: [
      "https://www.itatiaia.com.br/esportes/futebol/futebol-nacional/futebol-do-nordeste/ec-bahia/bahia-e-puma-lancam-nova-camisa-titular-para-temporada-2026/",
      "https://www.footylogos.com/kits/bahia-2026",
      "https://pt.wikipedia.org/w/index.php?title=Esporte_Clube_Bahia&action=raw",
    ],
    notes:
      "Front seen in photos, back not. Real cuffs and collar are half red and half navy. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: {
          type: "sash",
          color: "#ffffff",
          bands: [
            { color: "#1f3752", width: 1 },
            { color: "#dc131e", width: 1 },
          ],
          width: 0.32,
        },
        backColor: "#ffffff",
        sleeveColor: "#ffffff",
        cuffColor: "#1f3752",
        collarColor: "#dc131e",
        side: null,
        numberColor: "#1f3752",
        numberOutlineColor: null,
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#1b3fa0"),
        hemColor: "#1b3fa0",
        sideColor: "#1b3fa0",
        numberColor: "#ffffff",
      },
      socks: { color: "#dc131e", bandColor: "#dc131e" },
    },
  },
  Botafogo: {
    season: "2026",
    confidence: "high",
    sources: [
      "https://footyheadlines.com/2026/05/mizuno-botafogo-26-27-home-goalkeeper-kits.html",
      "https://pt.wikipedia.org/w/index.php?title=Botafogo_de_Futebol_e_Regatas&action=raw",
    ],
    notes:
      "Front and back seen in photos. The real sleeves have stripes too. The number has an outline to be read over the stripes; its real color was not seen. Shorts and socks from Wikipedia.",
    kit: {
      shirt: {
        pattern: {
          type: "verticalStripes",
          stripes: [
            { color: "#181925", width: 1 },
            { color: "#ffffff", width: 1 },
          ],
          repeats: 8,
        },
        backColor: null,
        sleeveColor: "#181925",
        cuffColor: "#ffffff",
        collarColor: "#181925",
        side: null,
        numberColor: "#ffffff",
        numberOutlineColor: "#181925",
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#000000"),
        hemColor: "#000000",
        sideColor: "#000000",
        numberColor: "#ffffff",
      },
      socks: { color: "#000000", bandColor: "#000000" },
    },
  },
  Chapecoense: {
    season: "2026",
    confidence: "high",
    sources: [
      "https://www.footylogos.com/kits/chapecoense-2026",
      "https://pt.wikipedia.org/wiki/Associa%C3%A7%C3%A3o_Chapecoense_de_Futebol",
      "https://commons.wikimedia.org/wiki/File:Kit_body_chapecoense26h.png",
    ],
    notes:
      "Front and back seen in photos. The white shoulders of the back are left out. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: {
          type: "verticalStripes",
          stripes: [
            { color: "#ffffff", width: 1 },
            { color: "#1e6351", width: 1 },
          ],
          repeats: 7,
        },
        backColor: "#1e6351",
        sleeveColor: "#1e6351",
        cuffColor: "#c4aa77",
        collarColor: "#1e6351",
        side: null,
        numberColor: "#ffffff",
        numberOutlineColor: null,
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#007744"),
        hemColor: "#007744",
        sideColor: "#007744",
        numberColor: "#ffffff",
      },
      socks: { color: "#007744", bandColor: "#007744" },
    },
  },
  Corinthians: {
    season: "2026",
    confidence: "high",
    sources: [
      "https://www.footyheadlines.com/2025/09/corinthians-26-27-kits.html",
      "https://pt.wikipedia.org/wiki/Sport_Club_Corinthians_Paulista",
    ],
    notes:
      "Front and back seen in photos. The piping of the sleeves is left out. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: solid("#fcfaf5"),
        backColor: null,
        sleeveColor: "#fcfaf5",
        cuffColor: "#fcfaf5",
        collarColor: "#fcfaf5",
        side: { color: "#000000", width: 0.012 },
        numberColor: "#000000",
        numberOutlineColor: null,
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#000000"),
        hemColor: "#000000",
        sideColor: "#000000",
        numberColor: "#ffffff",
      },
      socks: { color: "#fcfaf5", bandColor: "#fcfaf5" },
    },
  },
  Coritiba: {
    season: "2026",
    confidence: "medium",
    sources: [
      "https://www.footylogos.com/kits/coritiba-2026",
      "https://pt.wikipedia.org/w/index.php?title=Coritiba_Foot_Ball_Club&action=raw",
      "https://commons.wikimedia.org/wiki/File:Kit_body_coxa26h.png",
    ],
    notes:
      "Shirt seen in photos. The bands of the real back are left out, so that the number can be read, and so is the green strip on the sleeves. Shorts and socks are the ones of 2025. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: {
          type: "chestBands",
          color: "#f5f5f7",
          bands: [
            { color: "#1b5944", width: 50 },
            { color: "#f5f5f7", width: 7 },
            { color: "#1b5944", width: 50 },
          ],
          top: 0.29,
          height: 0.18,
        },
        backColor: "#f5f5f7",
        sleeveColor: "#f5f5f7",
        cuffColor: "#1b5944",
        collarColor: "#1b5944",
        side: null,
        numberColor: "#1b5944",
        numberOutlineColor: null,
        crestPosition: "center",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#000000"),
        hemColor: "#000000",
        sideColor: "#000000",
        numberColor: "#ffffff",
      },
      socks: { color: "#ffffff", bandColor: "#ffffff" },
    },
  },
  Cruzeiro: {
    season: "2026",
    confidence: "high",
    sources: [
      "https://www.mktesportivo.com/2026/01/cruzeiro-apresenta-camisa-titular-para-a-temporada-2026/",
      "https://www.tupi.fm/esportes/nova-camisa-do-cruzeiro-2026-e-lancada-veja-os-detalhes/",
      "https://www.footyheadlines.com/2026/01/cruzeiro-2026-home-kit.html",
      "https://mantosdofutebol.com.br/2026/01/camisa-titular-cruzeiro-2026-adidas/",
      "https://mantosdofutebol.com.br/2026/01/cruzeiro-divulga-explica-tipografia-nova-camisa-azul/",
      "https://pt.wikipedia.org/w/index.php?title=Cruzeiro_Esporte_Clube&action=raw",
    ],
    notes:
      "Front, back and number seen in photos. The real shirt has only the five stars of the crest. The color of the number of the shorts is assumed.",
    kit: {
      shirt: {
        pattern: solid("#1169e4"),
        backColor: null,
        sleeveColor: "#1169e4",
        cuffColor: "#0f57be",
        collarColor: "#0f57be",
        side: null,
        numberColor: "#e8ddb5",
        numberOutlineColor: null,
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#ffffff"),
        hemColor: "#ffffff",
        sideColor: "#ffffff",
        numberColor: "#1169e4",
      },
      socks: { color: "#ffffff", bandColor: "#ffffff" },
    },
  },
  Flamengo: {
    season: "2026",
    confidence: "medium",
    sources: [
      "https://www.footyheadlines.com/2025/12/adidas-flamengo-26-27-home-kit.html",
      "https://mantosdofutebol.com.br/2026/01/camisa-titular-flamengo-2026-adidas/",
      "https://www.lance.com.br/flamengo/flamengo-lanca-primeiro-uniforme-para-a-temporada-2026.html",
      "https://pt.wikipedia.org/w/index.php?title=Clube_de_Regatas_do_Flamengo&action=raw",
    ],
    notes:
      "Shirt, shorts and socks seen in photos. The red stripes of the shoulders belong to the brand and are left out. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: {
          type: "hoops",
          stripes: [
            { color: "#282727", width: 14 },
            { color: "#f0303d", width: 21 },
            { color: "#282727", width: 21 },
            { color: "#f0303d", width: 19 },
            { color: "#282727", width: 25 },
          ],
          repeats: 1,
        },
        backColor: null,
        sleeveColor: "#282727",
        cuffColor: "#282727",
        collarColor: "#282727",
        side: null,
        numberColor: "#ffffff",
        numberOutlineColor: null,
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#ffffff"),
        hemColor: "#ffffff",
        sideColor: "#e02c3a",
        numberColor: "#e02c3a",
      },
      socks: { color: "#d2132b", bandColor: "#1a1a1a" },
    },
  },
  Fluminense: {
    season: "2026",
    confidence: "high",
    sources: [
      "https://mantosdofutebol.com.br/2026/01/fluminense-novas-camisas-2026-puma/",
      "https://www.footyheadlines.com/2025/12/puma-fluminense-2026-home-away-kits.html",
      "https://pt.wikipedia.org/w/index.php?title=Fluminense_Football_Club&action=raw",
    ],
    notes:
      "Front, back, shorts and socks seen in photos. The real sleeves have stripes too. The number has an outline to be read over the stripes. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: {
          type: "verticalStripes",
          stripes: [
            { color: "#771726", width: 8 },
            { color: "#f6ede8", width: 1 },
            { color: "#024531", width: 8 },
            { color: "#f6ede8", width: 1 },
          ],
          repeats: 9,
        },
        backColor: null,
        sleeveColor: "#771726",
        cuffColor: "#f6ede8",
        collarColor: "#f6ede8",
        side: null,
        numberColor: "#ffffff",
        numberOutlineColor: "#771726",
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#ffffff"),
        hemColor: "#ffffff",
        sideColor: "#ffffff",
        numberColor: "#771726",
      },
      socks: { color: "#ffffff", bandColor: "#771726" },
    },
  },
  Grêmio: {
    season: "2026",
    confidence: "medium",
    sources: [
      "https://mantosdofutebol.com.br/2026/03/new-balance-apresenta-novas-camisas-do-gremio-para-2026-2027/",
      "https://maquinadoesporte.com.br/futebol/new-balance-e-gremio-lancam-primeiros-uniformes-de-nova-parceria/",
      "https://www.mktesportivo.com/2026/03/gremio-antecipa-detalhes-da-camisa-produzida-pela-new-balance/",
      "https://pt.wikipedia.org/w/index.php?title=Gr%C3%AAmio_Foot-Ball_Porto_Alegrense&action=raw",
    ],
    notes:
      "Front, shorts and socks seen in photos, back not. The real black stripes fade into the blue near the hem. The number has an outline to be read over the stripes. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: {
          type: "verticalStripes",
          stripes: [
            { color: "#039ed4", width: 7 },
            { color: "#ffffff", width: 1 },
            { color: "#0c1e2b", width: 7 },
            { color: "#ffffff", width: 1 },
          ],
          repeats: 8,
        },
        backColor: null,
        sleeveColor: "#0c1e2b",
        cuffColor: "#039ed4",
        collarColor: "#039ed4",
        side: null,
        numberColor: "#f5d36b",
        numberOutlineColor: "#0c1e2b",
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#0c1e2b"),
        hemColor: "#0c1e2b",
        sideColor: "#039ed4",
        numberColor: "#f5d36b",
      },
      socks: { color: "#0c1e2b", bandColor: "#039ed4" },
    },
  },
  Internacional: {
    season: "2026",
    confidence: "medium",
    sources: [
      "https://mantosdofutebol.com.br/2026/01/camisa-titular-internacional-2026-adidas/",
      "https://footyheadlines.com/2026/01/adidas-internacional-2026-home-kit.html",
      "https://pt.wikipedia.org/w/index.php?title=Sport_Club_Internacional&action=raw",
    ],
    notes:
      "Front, back, shorts and socks seen in photos. The white stripes of the shoulders belong to the brand and are left out. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: solid("#e8202a"),
        backColor: null,
        sleeveColor: "#e8202a",
        cuffColor: "#e8202a",
        collarColor: "#ffffff",
        side: null,
        numberColor: "#ffffff",
        numberOutlineColor: null,
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#ffffff"),
        hemColor: "#ffffff",
        sideColor: "#ffffff",
        numberColor: "#e8202a",
      },
      socks: { color: "#ffffff", bandColor: "#ffffff" },
    },
  },
  Mirassol: {
    season: "2026",
    confidence: "high",
    sources: [
      "https://mantosdofutebol.com.br/2026/02/camisas-mirassol-fc-2026-athleta/",
      "https://pt.wikipedia.org/w/index.php?title=Mirassol_Futebol_Clube&action=raw",
    ],
    notes:
      "Front, back, number, shorts and socks seen in photos. The stars of the shoulders are left out.",
    kit: {
      shirt: {
        pattern: solid("#f8d64a"),
        backColor: null,
        sleeveColor: "#f8d64a",
        cuffColor: "#1a3827",
        collarColor: "#1a3827",
        side: null,
        numberColor: "#1a3827",
        numberOutlineColor: null,
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#f8d64a"),
        hemColor: "#1a3827",
        sideColor: "#1a3827",
        numberColor: "#1a3827",
      },
      socks: { color: "#f8d64a", bandColor: "#f8d64a" },
    },
  },
  Palmeiras: {
    season: "2026",
    confidence: "medium",
    sources: [
      "https://mantosdofutebol.com.br/2026/01/palmeiras-puma-novas-camisas-2026/",
      "https://www.footyheadlines.com/2026/01/palmeiras-2026-kits.html",
      "https://pt.wikipedia.org/w/index.php?title=Sociedade_Esportiva_Palmeiras&action=raw",
    ],
    notes:
      "Front and back seen in photos. The red of the sides does not fade into the green near the arms. Shorts and socks from Wikipedia. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: solid("#015f3d"),
        backColor: null,
        sleeveColor: "#015f3d",
        cuffColor: "#015f3d",
        collarColor: "#ffffff",
        side: { color: "#c12c48", width: 0.09 },
        numberColor: "#ffffff",
        numberOutlineColor: null,
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#ffffff"),
        hemColor: "#ffffff",
        sideColor: "#ffffff",
        numberColor: "#015f3d",
      },
      socks: { color: "#015f3d", bandColor: "#015f3d" },
    },
  },
  "Red Bull Bragantino": {
    season: "2026",
    confidence: "medium",
    sources: [
      "https://www.footyheadlines.com/pt/vazacao-da-camisa-titular-do-red-bull-bragantino-2026.html",
      "https://pt.wikipedia.org/w/index.php?title=Red_Bull_Bragantino&action=raw",
      "https://marcaspelomundo.com.br/anunciantes/puma-e-red-bull-bragantino-lancam-uniforme-home-2026-que-estreia-hoje-contra-o-sao-paulo/",
    ],
    notes:
      "Front and back seen in photos. The red strokes of the front are left out: the lines of the sides stand for them. Shorts and socks from Wikipedia, in the red of the shirt. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: solid("#ffffff"),
        backColor: null,
        sleeveColor: "#ffffff",
        cuffColor: "#ffffff",
        collarColor: "#ffffff",
        side: { color: "#c80018", width: 0.04 },
        numberColor: "#c80018",
        numberOutlineColor: null,
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#c80018"),
        hemColor: "#c80018",
        sideColor: "#c80018",
        numberColor: "#ffffff",
      },
      socks: { color: "#ffffff", bandColor: "#ffffff" },
    },
  },
  Remo: {
    season: "2026",
    confidence: "medium",
    sources: [
      "https://www.lance.com.br/lancebiz/remo-lanca-nova-camisa-e-rende-homenagem-a-belem.html",
      "https://www.oliberal.com/esportes/remo/com-homenagem-a-belem-remo-divulga-camisa-oficial-da-temporada-de-2026-1.1080278",
      "https://www.mktesportivo.com/2026/02/assinada-pela-volt-sport-remo-lanca-camisa-inspirada-nos-410-anos-de-belem/",
      "https://pt.wikipedia.org/w/index.php?title=Clube_do_Remo&action=raw",
    ],
    notes:
      "Front, back, shorts and socks seen in photos. The real collar is navy with white edges. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: solid("#111533"),
        backColor: null,
        sleeveColor: "#111533",
        cuffColor: "#ffffff",
        collarColor: "#ffffff",
        side: null,
        numberColor: "#ffffff",
        numberOutlineColor: null,
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#ffffff"),
        hemColor: "#111533",
        sideColor: "#ffffff",
        numberColor: "#111533",
      },
      socks: { color: "#ffffff", bandColor: "#111533" },
    },
  },
  Santos: {
    season: "2026",
    confidence: "medium",
    sources: [
      "https://www.footyheadlines.com/pt/divulgada-a-camisa-titular-do-santos-para-2026.html",
      "https://pt.wikipedia.org/w/index.php?title=Santos_Futebol_Clube&action=raw",
    ],
    notes:
      "Front and back seen in photos. The real cuffs have only a gold line. Shorts and socks from Wikipedia. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: solid("#ffffff"),
        backColor: null,
        sleeveColor: "#ffffff",
        cuffColor: "#c8a15a",
        collarColor: "#ffffff",
        side: null,
        numberColor: "#000000",
        numberOutlineColor: null,
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#ffffff"),
        hemColor: "#ffffff",
        sideColor: "#ffffff",
        numberColor: "#000000",
      },
      socks: { color: "#ffffff", bandColor: "#ffffff" },
    },
  },
  "São Paulo": {
    season: "2026",
    confidence: "high",
    sources: [
      "https://www.footyheadlines.com/pt/vaza-da-camisa-titular-do-sao-paulo-2026.html",
      "https://pt.wikipedia.org/w/index.php?title=S%C3%A3o_Paulo_Futebol_Clube&action=raw",
      "https://commons.wikimedia.org/wiki/File:Kit_body_spfc26h.png",
    ],
    notes:
      "Front and back seen in photos. The bands of the real back are left out, so that the number can be read. The real collar is red and black. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: {
          type: "chestBands",
          color: "#ffffff",
          bands: [
            { color: "#ff0000", width: 50 },
            { color: "#ffffff", width: 18 },
            { color: "#000000", width: 50 },
          ],
          top: 0.29,
          height: 0.2,
        },
        backColor: "#ffffff",
        sleeveColor: "#ffffff",
        cuffColor: "#ffffff",
        collarColor: "#ff0000",
        side: { color: "#ff0000", width: 0.012 },
        numberColor: "#000000",
        numberOutlineColor: null,
        crestPosition: "center",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#ffffff"),
        hemColor: "#ffffff",
        sideColor: "#ff0000",
        numberColor: "#000000",
      },
      socks: { color: "#ffffff", bandColor: "#ffffff" },
    },
  },
  "Vasco da Gama": {
    season: "2026",
    confidence: "medium",
    sources: [
      "https://www.footyheadlines.com/2025/12/new-no-more-kappa-nike-vasco-da-gama-2026-home-kit.html",
      "https://pt.wikipedia.org/w/index.php?title=Predefini%C3%A7%C3%A3o:Info/Clube_de_futebol/Club_de_Regatas_Vasco_da_Gama&action=raw",
    ],
    notes:
      "Front and back seen in photos. White shorts in a photo, black ones in the drawing of Wikipedia. Socks from Wikipedia. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: {
          type: "sash",
          color: "#000000",
          bands: [{ color: "#ffffff", width: 1 }],
          width: 0.32,
        },
        backColor: "#000000",
        sleeveColor: "#000000",
        cuffColor: "#000000",
        collarColor: "#000000",
        side: { color: "#ffffff", width: 0.05 },
        numberColor: "#ffffff",
        numberOutlineColor: null,
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#ffffff"),
        hemColor: "#ffffff",
        sideColor: "#ffffff",
        numberColor: "#000000",
      },
      socks: { color: "#000000", bandColor: "#ffffff" },
    },
  },
  Vitória: {
    season: "2026",
    confidence: "high",
    sources: [
      "https://atarde.com.br/esportes/vitoria-lanca-nova-camisa-rubro-negra-para-temporada-2026-1386098",
      "https://www.mktesportivo.com/2026/04/vitoria-apresenta-nova-camisa-principal-em-parceria-com-a-volt-sport/",
      "https://pt.wikipedia.org/w/index.php?title=Esporte_Clube_Vit%C3%B3ria&action=raw",
    ],
    notes:
      "Front, back, shorts and socks seen in photos. The white piping of the sleeves is left out. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: {
          type: "verticalStripes",
          stripes: [
            { color: "#000000", width: 1 },
            { color: "#d90a2e", width: 1 },
          ],
          repeats: 4,
        },
        backColor: null,
        sleeveColor: "#000000",
        cuffColor: "#d90a2e",
        collarColor: "#000000",
        side: null,
        numberColor: "#ffffff",
        numberOutlineColor: null,
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#000000"),
        hemColor: "#d90a2e",
        sideColor: "#d90a2e",
        numberColor: "#ffffff",
      },
      socks: { color: "#000000", bandColor: "#d90a2e" },
    },
  },
  // Série B
  "América Mineiro": {
    season: "2026",
    confidence: "medium",
    sources: [
      "https://www.mktesportivo.com/2026/04/america-mg-apresenta-nova-camisa-1-para-2026/",
      "https://mantosdofutebol.com.br/2026/04/america-mineiro-volt-nova-camisa-titular-2026/",
      "https://www.footyheadlines.com/team/Am%C3%A9rica-MG",
    ],
    notes:
      "Front, shorts and socks seen in photos, of the back only the top. Its black band under the collar, the black panels of the sides, the black lines of the shoulders and the rings of the socks are left out. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: {
          type: "verticalStripes",
          stripes: [
            { color: "#1a1a1a", width: 1 },
            { color: "#3fb65c", width: 1 },
          ],
          repeats: 8,
        },
        backColor: null,
        sleeveColor: "#3fb65c",
        cuffColor: "#ffffff",
        collarColor: "#ffffff",
        side: null,
        numberColor: "#ffffff",
        numberOutlineColor: null,
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#1a1a1a"),
        hemColor: "#3fb65c",
        sideColor: "#1a1a1a",
        numberColor: "#ffffff",
      },
      socks: { color: "#ffffff", bandColor: "#3fb65c" },
    },
  },
  Athletic: {
    season: "2025",
    confidence: "low",
    sources: [
      "https://mantosdofutebol.com.br/2024/12/camisas-athletic-club-2025-kickball/",
      "https://www.footyheadlines.com/league/Brasileir%C3%A3o%20Serie%20B",
    ],
    notes:
      "Front and shorts seen in photos of 2025; a drawing of 2026 has the same shirt. The back, the socks and the colors of the numbers are assumed. The black strip on the sleeves is left out. The number has an outline to be read over the stripes.",
    kit: {
      shirt: {
        pattern: {
          type: "verticalStripes",
          stripes: [
            { color: "#ffffff", width: 1 },
            { color: "#222222", width: 1 },
          ],
          repeats: 8,
        },
        backColor: null,
        sleeveColor: "#ffffff",
        cuffColor: "#222222",
        collarColor: "#222222",
        side: null,
        numberColor: "#222222",
        numberOutlineColor: "#ffffff",
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#222222"),
        hemColor: "#222222",
        sideColor: "#222222",
        numberColor: "#ffffff",
      },
      socks: { color: "#222222", bandColor: "#222222" },
    },
  },
  "Atlético Goianiense": {
    season: "2026",
    confidence: "medium",
    sources: [
      "https://mantosdofutebol.com.br/2026/05/camisas-atletico-goianiense-2026-2027-dragao-premium/",
      "https://www.footyheadlines.com/team/Atletico%20Goianiense",
    ],
    notes:
      "Front and shorts seen in photos. The real band looks painted with a brush, with more strokes on the shoulder and near the hem: here it is one clean sash. The back and the colors of the numbers are assumed. Socks from the news.",
    kit: {
      shirt: {
        pattern: {
          type: "sash",
          color: "#d91a19",
          bands: [{ color: "#1f2020", width: 1 }],
          width: 0.32,
        },
        backColor: "#d91a19",
        sleeveColor: "#d91a19",
        cuffColor: "#1f2020",
        collarColor: "#1f2020",
        side: null,
        numberColor: "#ffffff",
        numberOutlineColor: null,
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#1f2020"),
        hemColor: "#1f2020",
        sideColor: "#1f2020",
        numberColor: "#ffffff",
      },
      socks: { color: "#d91a19", bandColor: "#d91a19" },
    },
  },
  Avaí: {
    season: "2026",
    confidence: "medium",
    sources: [
      "https://mantosdofutebol.com.br/2026/03/avai-nova-camisa-titular-2026-volt-sport/",
      "https://www.footyheadlines.com/team/Avai",
    ],
    notes:
      "Front and back seen in photos. Shorts and socks seen only in a photo of the kit of the women: the one of the men is assumed to be the same. The real back also has the stripes near the hem, which are left out. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: {
          type: "verticalStripes",
          stripes: [
            { color: "#0a62c2", width: 1 },
            { color: "#ffffff", width: 1 },
          ],
          repeats: 8,
        },
        backColor: "#0a62c2",
        sleeveColor: "#0a62c2",
        cuffColor: "#ffffff",
        collarColor: "#0a62c2",
        side: null,
        numberColor: "#ffffff",
        numberOutlineColor: null,
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#0a62c2"),
        hemColor: "#ffffff",
        sideColor: "#0a62c2",
        numberColor: "#ffffff",
      },
      socks: { color: "#0a62c2", bandColor: "#ffffff" },
    },
  },
  "Botafogo-SP": {
    season: "2026",
    confidence: "high",
    sources: [
      "https://mantosdofutebol.com.br/2026/01/camisa-titular-botafogo-sp-2026-volt-sport/",
      "https://www.footyheadlines.com/team/Botafogo-SP",
    ],
    notes:
      "Front, back and shorts seen in photos. The real cuffs and collar are white with thin red and black lines, and the hem of the shirt has a red line. The news says that the socks are white with black and red. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: {
          type: "chestBands",
          color: "#f4f4f4",
          bands: [
            { color: "#ca1011", width: 50 },
            { color: "#f4f4f4", width: 5 },
            { color: "#242424", width: 46 },
          ],
          top: 0.3,
          height: 0.18,
        },
        backColor: "#f4f4f4",
        sleeveColor: "#f4f4f4",
        cuffColor: "#ca1011",
        collarColor: "#f4f4f4",
        side: { color: "#ca1011", width: 0.012 },
        numberColor: "#242424",
        numberOutlineColor: null,
        crestPosition: "center",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#f4f4f4"),
        hemColor: "#ca1011",
        sideColor: "#f4f4f4",
        numberColor: "#242424",
      },
      socks: { color: "#f4f4f4", bandColor: "#ca1011" },
    },
  },
  Ceará: {
    season: "2026",
    confidence: "high",
    sources: [
      "https://mantosdofutebol.com.br/2026/09/camisas-ceara-sc-2026-2027-diadora/",
      "https://mais.opovo.com.br/jornal/esportes/2026/09/02/com-atraso-de-meses-ceara-lanca-novos-uniformes-para-2026.html",
      "https://www.footyheadlines.com/league/Brasileir%C3%A3o%20Serie%20B",
    ],
    notes:
      "Front and back seen in photos. The thin lines inside of the outer stripes, the white line of the shoulders and the stripes at the sides of the back are left out. Shorts and socks from the news. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: {
          type: "verticalStripes",
          stripes: [
            { color: "#111111", width: 1 },
            { color: "#ffffff", width: 1 },
          ],
          repeats: 8,
        },
        backColor: "#111111",
        sleeveColor: "#111111",
        cuffColor: "#ffffff",
        collarColor: "#111111",
        side: null,
        numberColor: "#ffffff",
        numberOutlineColor: null,
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#111111"),
        hemColor: "#111111",
        sideColor: "#111111",
        numberColor: "#ffffff",
      },
      socks: { color: "#111111", bandColor: "#111111" },
    },
  },
  CRB: {
    season: "2026",
    confidence: "medium",
    sources: [
      "https://mantosdofutebol.com.br/2026/03/crb-regatas-novas-camisas-2026/",
      "https://www.tnh1.com.br/noticia/nid/com-festa-e-tacas-do-penta-crb-lanca-colecao-de-uniformes-2026-veja-fotos/",
    ],
    notes:
      "Front seen in photos, back not: it is assumed to be white. The real band has wavy edges and drawings. The red cloth under the white collar is left out. Shorts and socks from the news, which does not say if the socks have a band. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: {
          type: "chestBands",
          color: "#ffffff",
          bands: [{ color: "#cf1429", width: 1 }],
          top: 0.265,
          height: 0.25,
        },
        backColor: "#ffffff",
        sleeveColor: "#ffffff",
        cuffColor: "#cf1429",
        collarColor: "#ffffff",
        side: null,
        numberColor: "#cf1429",
        numberOutlineColor: null,
        crestPosition: "center",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#cf1429"),
        hemColor: "#cf1429",
        sideColor: "#cf1429",
        numberColor: "#ffffff",
      },
      socks: { color: "#ffffff", bandColor: "#ffffff" },
    },
  },
  Criciúma: {
    season: "2026",
    confidence: "high",
    sources: [
      "https://mantosdofutebol.com.br/2026/03/criciuma-volt-camisa-titular-2026-inspirada-titulo-1986/",
      "https://www.4oito.com.br/noticia/nova-camisa-do-criciuma-homenageia-titulo-historico-e-ja-esta-a-venda-85976",
      "https://portalmakingof.com.br/criciuma-lanca-camisa-1-para-2026-inspirada-no-historico-titulo-estadual-de-1986/",
    ],
    notes:
      "Front, back, number of the back, shorts and socks seen in photos. The real socks have only the band at the top. The color of the number of the shorts is assumed.",
    kit: {
      shirt: {
        pattern: {
          type: "hoops",
          stripes: [
            { color: "#121212", width: 13 },
            { color: "#ffffff", width: 2 },
            { color: "#fbd726", width: 17 },
            { color: "#ffffff", width: 2 },
            { color: "#121212", width: 29 },
            { color: "#ffffff", width: 37 },
          ],
          repeats: 1,
        },
        backColor: null,
        sleeveColor: "#fbd726",
        cuffColor: "#121212",
        collarColor: "#ffffff",
        side: null,
        numberColor: "#ffffff",
        numberOutlineColor: "#121212",
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#121212"),
        hemColor: "#ffffff",
        sideColor: "#121212",
        numberColor: "#fbd726",
      },
      socks: { color: "#121212", bandColor: "#fbd726" },
    },
  },
  Cuiabá: {
    season: "2026",
    confidence: "medium",
    sources: [
      "https://www.footyheadlines.com/pt/5816/lancada-a-camisa-titular-do-cuiaba-26-27-da-kappa.html",
    ],
    notes:
      "Front, back and number of the back seen in photos. The real number has no outline: here it needs one to be read over the hoops. The green of the hoops is the darkest one near the sides of the shirt, sampled from the photo of the back in the changing room. Shorts and socks from the news. The color of the number of the shorts is assumed.",
    kit: {
      shirt: {
        pattern: { type: "fadingHoops", color: "#f7ce06", hoopColor: "#194715", repeats: 4 },
        backColor: null,
        sleeveColor: "#f7ce06",
        cuffColor: "#0f6a1f",
        collarColor: "#0f6a1f",
        side: null,
        numberColor: "#0f6a1f",
        numberOutlineColor: "#f7ce06",
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#0f6a1f"),
        hemColor: "#0f6a1f",
        sideColor: "#0f6a1f",
        numberColor: "#f7ce06",
      },
      socks: { color: "#f7ce06", bandColor: "#f7ce06" },
    },
  },
  Fortaleza: {
    season: "2026",
    confidence: "medium",
    sources: [
      "https://mantosdofutebol.com.br/2026/03/fortaleza-camisa-titular-2026-2027-volt-sport/",
      "https://diariodonordeste.verdesmares.com.br/jogada/fortaleza-lanca-novo-uniforme-para-a-temporada-2026-veja-imagens-1.3752965",
    ],
    notes:
      "Front, back and shorts with their number seen in photos. The red strip and the gold line of the shoulders are left out. The real cuffs are red, white and blue. The number of the back has an outline to be read over the hoops, and its color is assumed. Socks from the news.",
    kit: {
      shirt: {
        pattern: {
          type: "hoops",
          stripes: [
            { color: "#0b50b0", width: 13 },
            { color: "#ffffff", width: 1.2 },
            { color: "#cf2531", width: 16 },
            { color: "#ffffff", width: 1.2 },
            { color: "#0b50b0", width: 10 },
            { color: "#ffffff", width: 1.2 },
            { color: "#cf2531", width: 10 },
            { color: "#ffffff", width: 1.2 },
            { color: "#0b50b0", width: 10 },
            { color: "#ffffff", width: 1.2 },
            { color: "#cf2531", width: 10 },
            { color: "#ffffff", width: 1.2 },
            { color: "#0b50b0", width: 10 },
            { color: "#ffffff", width: 1.2 },
            { color: "#cf2531", width: 13 },
          ],
          repeats: 1,
        },
        backColor: null,
        sleeveColor: "#0b50b0",
        cuffColor: "#ffffff",
        collarColor: "#0b50b0",
        side: null,
        numberColor: "#ffffff",
        numberOutlineColor: "#0b50b0",
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#123f9a"),
        hemColor: "#123f9a",
        sideColor: "#123f9a",
        numberColor: "#ffffff",
      },
      socks: { color: "#ffffff", bandColor: "#ffffff" },
    },
  },
  Goiás: {
    season: "2026",
    confidence: "medium",
    sources: [
      "https://mantosdofutebol.com.br/2026/08/camisa-titular-goias-2026-2027-diadora/",
      "https://www.footyheadlines.com/8810175433/goias-26-27-home-kit-released.html",
      "https://www.mktesportivo.com/2026/08/goias-e-diadora-apresentam-novo-uniforme-para-a-temporada-26-27/",
    ],
    notes:
      "Front seen in photos, of the back only the top. The white line of the sleeves is left out. Shorts and socks from the news. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: solid("#217049"),
        backColor: null,
        sleeveColor: "#217049",
        cuffColor: "#ffffff",
        collarColor: "#ffffff",
        side: null,
        numberColor: "#ffffff",
        numberOutlineColor: null,
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#ffffff"),
        hemColor: "#ffffff",
        sideColor: "#ffffff",
        numberColor: "#217049",
      },
      socks: { color: "#217049", bandColor: "#217049" },
    },
  },
  Juventude: {
    season: "2026",
    confidence: "medium",
    sources: [
      "https://mantosdofutebol.com.br/2025/11/camisas-ec-juventude-2026-19treze/",
      "https://www.mktesportivo.com/2025/11/juventude-apresenta-nova-colecao-para-a-temporada-2026/",
      "https://pt.wikipedia.org/w/index.php?title=Esporte_Clube_Juventude&action=raw",
    ],
    notes:
      "Front seen in photos, back not. The real sleeves have stripes too, and the collar and the cuffs a green line. The number has an outline to be read over the stripes. Shorts and socks from the news. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: {
          type: "verticalStripes",
          stripes: [
            { color: "#2b7a41", width: 1 },
            { color: "#ffffff", width: 1 },
          ],
          repeats: 8,
        },
        backColor: null,
        sleeveColor: "#2b7a41",
        cuffColor: "#ffffff",
        collarColor: "#ffffff",
        side: null,
        numberColor: "#ffffff",
        numberOutlineColor: "#2b7a41",
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#ffffff"),
        hemColor: "#ffffff",
        sideColor: "#ffffff",
        numberColor: "#2b7a41",
      },
      socks: { color: "#ffffff", bandColor: "#ffffff" },
    },
  },
  Londrina: {
    season: "2026",
    confidence: "medium",
    sources: [
      "https://mantosdofutebol.com.br/2026/03/londrina-athleta-nova-camisa-titular-2026/",
      "https://www.folhadelondrina.com.br/esporte/com-idolos-do-clube-londrina-lanca-nova-camisa-3292387e.html",
      "https://www.bonde.com.br/bondenews/londrina/londrina-ec-troca-fornecedora-e-vai-anunciar-novo-uniforme",
    ],
    notes:
      "Front, back, number of the back, shorts and socks seen in photos. The blue changes a lot from one photo to the other: this one is in the middle. The shorts have the blue of the shirt, because both are equal in the photo of the players. The real socks have only the band at the top. The number of the shorts was not seen: white, because the red of the back can hardly be read over the blue.",
    kit: {
      shirt: {
        pattern: {
          type: "verticalStripes",
          stripes: [
            { color: "#2f86dc", width: 1 },
            { color: "#ffffff", width: 1 },
          ],
          repeats: 4,
        },
        backColor: null,
        sleeveColor: "#2f86dc",
        cuffColor: "#ffffff",
        collarColor: "#ffffff",
        side: null,
        numberColor: "#c1121f",
        numberOutlineColor: "#ffffff",
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#2f86dc"),
        hemColor: "#ffffff",
        sideColor: "#2f86dc",
        numberColor: "#ffffff",
      },
      socks: { color: "#ffffff", bandColor: "#2f86dc" },
    },
  },
  Náutico: {
    season: "2026",
    confidence: "medium",
    sources: [
      "https://mantosdofutebol.com.br/2026/04/nautico-lanca-primeiras-camisas-assinadas-pela-reebok/",
      "https://www.mktesportivo.com/2026/04/nautico-apresenta-novas-camisas-da-reebok-e-inicia-parceria-com-a-marca/",
      "https://www.itatiaia.com.br/esportes/futebol/futebol-nacional/futebol-do-nordeste/nautico/com-nova-fornecedora-nautico-lanca-uniformes-para-temporada-2026/",
    ],
    notes:
      "Front and back seen in photos. The blue line of the collar and the plain red top of the back are left out. The number has an outline to be read over the stripes. Shorts and socks from the news. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: {
          type: "verticalStripes",
          stripes: [
            { color: "#c20e22", width: 1 },
            { color: "#ffffff", width: 1 },
          ],
          repeats: 12,
        },
        backColor: null,
        sleeveColor: "#c20e22",
        cuffColor: "#ffffff",
        collarColor: "#c20e22",
        side: null,
        numberColor: "#ffffff",
        numberOutlineColor: "#c20e22",
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#ffffff"),
        hemColor: "#c20e22",
        sideColor: "#ffffff",
        numberColor: "#c20e22",
      },
      socks: { color: "#ffffff", bandColor: "#c20e22" },
    },
  },
  Novorizontino: {
    season: "2026",
    confidence: "medium",
    sources: [
      "https://mantosdofutebol.com.br/2026/01/gremio-novorizontino-novas-camisas-2026-physicus/",
      "https://www.sportbilly.com.br/camisetas/camisa-gremio-novorizontino-2026/",
    ],
    notes:
      "Front and shorts seen in photos. By the news the back is yellow, with stripes only near the hem, which are left out. The hoops of the socks and the colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: {
          type: "verticalStripes",
          stripes: [
            { color: "#1d1b1d", width: 8 },
            { color: "#f0b92e", width: 0.8 },
            { color: "#1d1b1d", width: 0.7 },
            { color: "#f0b92e", width: 6.5 },
            { color: "#1d1b1d", width: 0.7 },
            { color: "#f0b92e", width: 0.8 },
          ],
          repeats: 6,
        },
        backColor: "#f0b92e",
        sleeveColor: "#f0b92e",
        cuffColor: "#f0b92e",
        collarColor: "#1d1b1d",
        side: null,
        numberColor: "#1d1b1d",
        numberOutlineColor: null,
        crestPosition: "center",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#1d1b1d"),
        hemColor: "#1d1b1d",
        sideColor: "#1d1b1d",
        numberColor: "#f0b92e",
      },
      socks: { color: "#1d1b1d", bandColor: "#f0b92e" },
    },
  },
  "Operário-PR": {
    season: "2026",
    confidence: "medium",
    sources: [
      "https://mantosdofutebol.com.br/2026/01/camisas-operario-ferroviario-2026-karilu/",
      "https://www.umdoisesportes.com.br/futebol-paranaense/time-da-serie-b-abandona-estrategia-e-apresenta-camisa-revolucionaria/",
    ],
    notes:
      "Front seen in photos, and the number in a close picture of the back. The white stripes at the sides of the back are left out. The real cuffs and collar are black with white lines. Shorts and socks from the news. The color of the number of the shorts is assumed.",
    kit: {
      shirt: {
        pattern: {
          type: "verticalStripes",
          stripes: [
            { color: "#18171a", width: 5 },
            { color: "#ececee", width: 3 },
          ],
          repeats: 7,
        },
        backColor: "#18171a",
        sleeveColor: "#18171a",
        cuffColor: "#ececee",
        collarColor: "#18171a",
        side: null,
        numberColor: "#ececee",
        numberOutlineColor: null,
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#18171a"),
        hemColor: "#18171a",
        sideColor: "#18171a",
        numberColor: "#ececee",
      },
      socks: { color: "#18171a", bandColor: "#18171a" },
    },
  },
  "Ponte Preta": {
    season: "2026",
    confidence: "medium",
    sources: ["https://mantosdofutebol.com.br/2026/03/camisas-ponte-preta-2026-diadora/"],
    notes:
      "Front seen in photos, back not: it is assumed to have no sash. The thin black vertical lines of the cloth and of the shoulders are left out. Shorts and socks from the news. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: {
          type: "sash",
          color: "#ffffff",
          bands: [{ color: "#151213", width: 1 }],
          width: 0.36,
        },
        backColor: "#ffffff",
        sleeveColor: "#ffffff",
        cuffColor: "#ffffff",
        collarColor: "#ffffff",
        side: null,
        numberColor: "#151213",
        numberOutlineColor: null,
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#ffffff"),
        hemColor: "#ffffff",
        sideColor: "#ffffff",
        numberColor: "#151213",
      },
      socks: { color: "#ffffff", bandColor: "#ffffff" },
    },
  },
  "São Bernardo": {
    season: "2026",
    confidence: "medium",
    sources: [
      "https://mantosdofutebol.com.br/2026/05/sao-bernardo-fc-junpe-novas-camisas-2026/",
      "https://abcdoabc.com.br/apos-4-anos-sao-bernardo-fc-novos-uniformes/",
    ],
    notes:
      "Front, shorts and socks seen in photos, back not. The yellow is between the one of the shirt in the poster of the launch (#f9ec03) and the one in the photo of the shirt in the goal net (#ddbb02). The real socks have more black hoops, and the panels of the sides yellow details. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: solid("#f5dc05"),
        backColor: null,
        sleeveColor: "#f5dc05",
        cuffColor: "#17160e",
        collarColor: "#17160e",
        side: { color: "#17160e", width: 0.06 },
        numberColor: "#17160e",
        numberOutlineColor: null,
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#17160e"),
        hemColor: "#17160e",
        sideColor: "#17160e",
        numberColor: "#f5dc05",
      },
      socks: { color: "#f5dc05", bandColor: "#17160e" },
    },
  },
  Sport: {
    season: "2026",
    confidence: "medium",
    sources: [
      "https://mantosdofutebol.com.br/2026/03/camisas-do-sport-recife-2026-2027-sao-lancadas-pela-kappa/",
      "https://www.diariodepernambuco.com.br/esportes-dp/sport/2026/03/11709470-sport-apresenta-novos-uniformes-para-a-temporada-2026-em-parceria-com-a-kappa.html",
    ],
    notes:
      "Front and back seen in photos. The red lines of the back and the yellow ones of the collar and of the cuffs are left out. Shorts and socks from the news, which does not say how the socks mix red and black. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: {
          type: "hoops",
          stripes: [
            { color: "#171516", width: 14 },
            { color: "#cc2720", width: 16 },
            { color: "#171516", width: 8 },
            { color: "#cc2720", width: 9 },
            { color: "#171516", width: 8 },
            { color: "#cc2720", width: 9 },
            { color: "#171516", width: 8 },
            { color: "#cc2720", width: 9 },
            { color: "#171516", width: 8 },
            { color: "#cc2720", width: 8 },
            { color: "#171516", width: 3 },
          ],
          repeats: 1,
        },
        backColor: "#171516",
        sleeveColor: "#171516",
        cuffColor: "#cc2720",
        collarColor: "#171516",
        side: null,
        numberColor: "#f0b31b",
        numberOutlineColor: null,
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#171516"),
        hemColor: "#171516",
        sideColor: "#171516",
        numberColor: "#f0b31b",
      },
      socks: { color: "#cc2720", bandColor: "#171516" },
    },
  },
  "Vila Nova": {
    season: "2026",
    confidence: "medium",
    sources: ["https://mantosdofutebol.com.br/2026/04/camisa-titular-vila-nova-2026-2027-volt/"],
    notes:
      "Front seen in photos, of the back only the top. The gold line of the sleeves and the red ones of the collar and of the cuffs are left out. Shorts and socks from the news. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: solid("#e03740"),
        backColor: null,
        sleeveColor: "#e03740",
        cuffColor: "#d9b88f",
        collarColor: "#d9b88f",
        side: null,
        numberColor: "#ffffff",
        numberOutlineColor: null,
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#e03740"),
        hemColor: "#e03740",
        sideColor: "#e03740",
        numberColor: "#ffffff",
      },
      socks: { color: "#e03740", bandColor: "#e03740" },
    },
  },
  // Série D
  "XV de Jaú": {
    season: "2024",
    confidence: "low",
    sources: [
      "https://pt.wikipedia.org/w/index.php?title=Esporte_Clube_XV_de_Novembro_(Ja%C3%BA)&action=raw",
      "https://mantosdofutebol.com.br/2024/01/novo-escudo-xv-de-jau-novas-camisas-2024-icone-sports/",
      "https://commons.wikimedia.org/wiki/File:Kit_body_xvdejau27h.png",
    ],
    notes:
      "The newest kit found is the one of 2024: front seen in a photo, back not. Shorts and socks from Wikipedia, but the news of 2024 says that they are green. The colors of the numbers are assumed.",
    kit: {
      shirt: {
        pattern: solid("#016a25"),
        backColor: null,
        sleeveColor: "#016a25",
        cuffColor: "#d4a72c",
        collarColor: "#d4a72c",
        side: null,
        numberColor: "#d4a72c",
        numberOutlineColor: null,
        crestPosition: "leftChest",
        crestColor: null,
      },
      shorts: {
        pattern: solid("#ffffff"),
        hemColor: "#ffffff",
        sideColor: "#ffffff",
        numberColor: "#016a25",
      },
      socks: { color: "#ffffff", bandColor: "#ffffff" },
    },
  },
};
