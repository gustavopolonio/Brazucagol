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
