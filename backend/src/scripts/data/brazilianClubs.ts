/**
 * Real Brazilian clubs, 20 per division (season 2026 of the Campeonato Brasileiro).
 *
 * Trademark notice: the club names and crests are trademarks of their respective owners. They are
 * used here for private testing only and must be revisited before any public launch or monetization.
 * The crests are hotlinked from Wikimedia and must never be committed to this repository.
 *
 * Source: pt.wikipedia.org (division participants, home stadiums and crests).
 */
export type BrazilianClubDivision = "A" | "B" | "C" | "D";

export interface BrazilianClub {
  name: string;
  city: string;
  state: string;
  stadium: string;
  division: BrazilianClubDivision;
  logoUrl: string;
  primaryColor: string;
  secondaryColor: string;
}

export const brazilianClubs: BrazilianClub[] = [
  // Série A
  {
    name: "Athletico Paranaense",
    city: "Curitiba",
    state: "PR",
    stadium: "Arena da Baixada",
    division: "A",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/d/de/Club_Athletico_Paranaense_logo.svg/330px-Club_Athletico_Paranaense_logo.svg.png",
    primaryColor: "#C8102E",
    secondaryColor: "#1A1A1A",
  },
  {
    name: "Atlético Mineiro",
    city: "Belo Horizonte",
    state: "MG",
    stadium: "Arena MRV",
    division: "A",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/2/27/Clube_Atl%C3%A9tico_Mineiro_logo.svg/330px-Clube_Atl%C3%A9tico_Mineiro_logo.svg.png",
    primaryColor: "#000000",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Bahia",
    city: "Salvador",
    state: "BA",
    stadium: "Arena Fonte Nova",
    division: "A",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/2/2c/Esporte_Clube_Bahia_logo.svg/330px-Esporte_Clube_Bahia_logo.svg.png",
    primaryColor: "#0067B1",
    secondaryColor: "#ED1C24",
  },
  {
    name: "Botafogo",
    city: "Rio de Janeiro",
    state: "RJ",
    stadium: "Nilton Santos",
    division: "A",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/5/52/Botafogo_de_Futebol_e_Regatas_logo.svg/330px-Botafogo_de_Futebol_e_Regatas_logo.svg.png",
    primaryColor: "#000000",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Chapecoense",
    city: "Chapecó",
    state: "SC",
    stadium: "Arena Condá",
    division: "A",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/4/4e/Logo_Associa%C3%A7%C3%A3o_Chapecoense_de_Futebol.svg/330px-Logo_Associa%C3%A7%C3%A3o_Chapecoense_de_Futebol.svg.png",
    primaryColor: "#0A8A3C",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Corinthians",
    city: "São Paulo",
    state: "SP",
    stadium: "Neo Química Arena",
    division: "A",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/pt/thumb/b/b4/Corinthians_simbolo.png/330px-Corinthians_simbolo.png",
    primaryColor: "#000000",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Coritiba",
    city: "Curitiba",
    state: "PR",
    stadium: "Couto Pereira",
    division: "A",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/b/bd/Coritiba_Foot_Ball_Club_logo.svg/330px-Coritiba_Foot_Ball_Club_logo.svg.png",
    primaryColor: "#00544D",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Cruzeiro",
    city: "Belo Horizonte",
    state: "MG",
    stadium: "Mineirão",
    division: "A",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/9/90/Cruzeiro_Esporte_Clube_%28logo%29.svg/330px-Cruzeiro_Esporte_Clube_%28logo%29.svg.png",
    primaryColor: "#1F4E9E",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Flamengo",
    city: "Rio de Janeiro",
    state: "RJ",
    stadium: "Maracanã",
    division: "A",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/9/96/Clube_de_Regatas_do_Flamengo_logo.svg/330px-Clube_de_Regatas_do_Flamengo_logo.svg.png",
    primaryColor: "#C8200F",
    secondaryColor: "#000000",
  },
  {
    name: "Fluminense",
    city: "Rio de Janeiro",
    state: "RJ",
    stadium: "Maracanã",
    division: "A",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/1/12/Fluminense_Football_Club.svg/330px-Fluminense_Football_Club.svg.png",
    primaryColor: "#9B0022",
    secondaryColor: "#006633",
  },
  {
    name: "Grêmio",
    city: "Porto Alegre",
    state: "RS",
    stadium: "Arena do Grêmio",
    division: "A",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/0/08/Gremio_logo.svg/330px-Gremio_logo.svg.png",
    primaryColor: "#0D80BF",
    secondaryColor: "#000000",
  },
  {
    name: "Internacional",
    city: "Porto Alegre",
    state: "RS",
    stadium: "Beira-Rio",
    division: "A",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/c/c5/Sport_Club_Internacional_logo.svg/330px-Sport_Club_Internacional_logo.svg.png",
    primaryColor: "#E30613",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Mirassol",
    city: "Mirassol",
    state: "SP",
    stadium: "Maião",
    division: "A",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/5/50/Mirassol.png/330px-Mirassol.png",
    primaryColor: "#F5E01B",
    secondaryColor: "#006B3C",
  },
  {
    name: "Palmeiras",
    city: "São Paulo",
    state: "SP",
    stadium: "Nubank Parque",
    division: "A",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/6/68/Sociedade_Esportiva_Palmeiras_logo_%281_red_star%29.svg/330px-Sociedade_Esportiva_Palmeiras_logo_%281_red_star%29.svg.png",
    primaryColor: "#006437",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Red Bull Bragantino",
    city: "Bragança Paulista",
    state: "SP",
    stadium: "Cícero de Souza Marques",
    division: "A",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/pt/thumb/9/9e/RedBullBragantino.png/330px-RedBullBragantino.png",
    primaryColor: "#FFFFFF",
    secondaryColor: "#CE1141",
  },
  {
    name: "Remo",
    city: "Belém",
    state: "PA",
    stadium: "Mangueirão",
    division: "A",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/7/70/Clube_do_Remo.svg/330px-Clube_do_Remo.svg.png",
    primaryColor: "#0B1633",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Santos",
    city: "Santos",
    state: "SP",
    stadium: "Vila Belmiro",
    division: "A",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/0/0e/Santos_Futebol_Clube_logo_%28with_stars_and_crown%29.png/330px-Santos_Futebol_Clube_logo_%28with_stars_and_crown%29.png",
    primaryColor: "#FFFFFF",
    secondaryColor: "#000000",
  },
  {
    name: "São Paulo",
    city: "São Paulo",
    state: "SP",
    stadium: "Morumbis",
    division: "A",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/f/f4/S%C3%A3o_Paulo_Futebol_Clube_logo_%282022%29.svg/330px-S%C3%A3o_Paulo_Futebol_Clube_logo_%282022%29.svg.png",
    primaryColor: "#E30613",
    secondaryColor: "#000000",
  },
  {
    name: "Vasco da Gama",
    city: "Rio de Janeiro",
    state: "RJ",
    stadium: "São Januário",
    division: "A",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/pt/thumb/8/8b/EscudoDoVascoDaGama.svg/330px-EscudoDoVascoDaGama.svg.png",
    primaryColor: "#000000",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Vitória",
    city: "Salvador",
    state: "BA",
    stadium: "Barradão",
    division: "A",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/1/15/Esporte_Clube_Vit%C3%B3ria_%282024%29.svg/330px-Esporte_Clube_Vit%C3%B3ria_%282024%29.svg.png",
    primaryColor: "#EE1C25",
    secondaryColor: "#000000",
  },

  // Série B
  {
    name: "América Mineiro",
    city: "Belo Horizonte",
    state: "MG",
    stadium: "Independência",
    division: "B",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/a/a8/Am%C3%A9rica_Futebol_Clube_%28Belo_Horizonte%2C_Minas_Gerais%29_logo.svg/330px-Am%C3%A9rica_Futebol_Clube_%28Belo_Horizonte%2C_Minas_Gerais%29_logo.svg.png",
    primaryColor: "#006B3F",
    secondaryColor: "#000000",
  },
  {
    name: "Athletic",
    city: "São João del-Rei",
    state: "MG",
    stadium: "Joaquim Portugal",
    division: "B",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/f/f8/Athletic_Club_%28Minas_Gerais%29.svg/330px-Athletic_Club_%28Minas_Gerais%29.svg.png",
    primaryColor: "#000000",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Atlético Goianiense",
    city: "Goiânia",
    state: "GO",
    stadium: "Antônio Accioly",
    division: "B",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/9/91/Atl%C3%A9tico_Goianiense_logo_%28sem_estrelas%29.png/330px-Atl%C3%A9tico_Goianiense_logo_%28sem_estrelas%29.png",
    primaryColor: "#D2171E",
    secondaryColor: "#000000",
  },
  {
    name: "Avaí",
    city: "Florianópolis",
    state: "SC",
    stadium: "Ressacada",
    division: "B",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/8/8c/Ava%C3%AD_Futebol_Clube_logo.svg/330px-Ava%C3%AD_Futebol_Clube_logo.svg.png",
    primaryColor: "#00679A",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Botafogo-SP",
    city: "Ribeirão Preto",
    state: "SP",
    stadium: "Santa Cruz",
    division: "B",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/3/3e/Botafogo_Futebol_Clube.svg/330px-Botafogo_Futebol_Clube.svg.png",
    primaryColor: "#DA251D",
    secondaryColor: "#000000",
  },
  {
    name: "Ceará",
    city: "Fortaleza",
    state: "CE",
    stadium: "Arena Castelão",
    division: "B",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/3/38/Cear%C3%A1_Sporting_Club_logo.svg/330px-Cear%C3%A1_Sporting_Club_logo.svg.png",
    primaryColor: "#000000",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "CRB",
    city: "Maceió",
    state: "AL",
    stadium: "Rei Pelé",
    division: "B",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/f/fe/Clube_de_Regatas_Brasil_logo.svg/330px-Clube_de_Regatas_Brasil_logo.svg.png",
    primaryColor: "#D0202E",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Criciúma",
    city: "Criciúma",
    state: "SC",
    stadium: "Heriberto Hülse",
    division: "B",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/9/9b/Crici%C3%BAma_EC_2025_crest.svg/330px-Crici%C3%BAma_EC_2025_crest.svg.png",
    primaryColor: "#FFC20E",
    secondaryColor: "#000000",
  },
  {
    name: "Cuiabá",
    city: "Cuiabá",
    state: "MT",
    stadium: "Arena Pantanal",
    division: "B",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/9/96/Cuiab%C3%A1_Esporte_Clube.svg/330px-Cuiab%C3%A1_Esporte_Clube.svg.png",
    primaryColor: "#006B3A",
    secondaryColor: "#FFDD00",
  },
  {
    name: "Fortaleza",
    city: "Fortaleza",
    state: "CE",
    stadium: "Arena Castelão",
    division: "B",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/3/3d/Fortaleza_Esporte_Clube_logo.svg/330px-Fortaleza_Esporte_Clube_logo.svg.png",
    primaryColor: "#1F5FAA",
    secondaryColor: "#E3231B",
  },
  {
    name: "Goiás",
    city: "Goiânia",
    state: "GO",
    stadium: "Serrinha",
    division: "B",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/4/4a/Goi%C3%A1s_Esporte_Clube_logo.svg/330px-Goi%C3%A1s_Esporte_Clube_logo.svg.png",
    primaryColor: "#00511F",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Juventude",
    city: "Caxias do Sul",
    state: "RS",
    stadium: "Alfredo Jaconi",
    division: "B",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/2/2d/Esporte_Clube_Juventude_logo.svg/330px-Esporte_Clube_Juventude_logo.svg.png",
    primaryColor: "#008C45",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Londrina",
    city: "Londrina",
    state: "PR",
    stadium: "VGD",
    division: "B",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/pt/thumb/9/96/Londrina_EC.png/330px-Londrina_EC.png",
    primaryColor: "#0D9DDB",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Náutico",
    city: "Recife",
    state: "PE",
    stadium: "Aflitos",
    division: "B",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/pt/thumb/d/de/Simbolo-escudo-nautico.png/330px-Simbolo-escudo-nautico.png",
    primaryColor: "#CC0000",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Novorizontino",
    city: "Novo Horizonte",
    state: "SP",
    stadium: "Jorjão",
    division: "B",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/d/d1/FURIA_Novorizontino.svg/330px-FURIA_Novorizontino.svg.png",
    primaryColor: "#FFE81A",
    secondaryColor: "#000000",
  },
  {
    name: "Operário-PR",
    city: "Ponta Grossa",
    state: "PR",
    stadium: "Germano Krüger",
    division: "B",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/f/f0/Oper%C3%A1rio_Ferrovi%C3%A1rio_Esporte_Clube_logo.svg/330px-Oper%C3%A1rio_Ferrovi%C3%A1rio_Esporte_Clube_logo.svg.png",
    primaryColor: "#000000",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Ponte Preta",
    city: "Campinas",
    state: "SP",
    stadium: "Moisés Lucarelli",
    division: "B",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/0/07/Logo_AA_Ponte_Preta.svg/330px-Logo_AA_Ponte_Preta.svg.png",
    primaryColor: "#000000",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "São Bernardo",
    city: "São Bernardo do Campo",
    state: "SP",
    stadium: "1º de Maio",
    division: "B",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/8/88/S%C3%A3o_Bernardo_FC_2020_crest.png/330px-S%C3%A3o_Bernardo_FC_2020_crest.png",
    primaryColor: "#FFCB1F",
    secondaryColor: "#000000",
  },
  {
    name: "Sport",
    city: "Recife",
    state: "PE",
    stadium: "Ilha do Retiro",
    division: "B",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/pt/thumb/1/1a/Sport-clube-recife.svg/330px-Sport-clube-recife.svg.png",
    primaryColor: "#D01C1F",
    secondaryColor: "#000000",
  },
  {
    name: "Vila Nova",
    city: "Goiânia",
    state: "GO",
    stadium: "OBA",
    division: "B",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/c/c3/Vila_Nova_Logo_Oficial.svg/330px-Vila_Nova_Logo_Oficial.svg.png",
    primaryColor: "#EE1C2E",
    secondaryColor: "#FFFFFF",
  },

  // Série C
  {
    name: "Amazonas",
    city: "Manaus",
    state: "AM",
    stadium: "Carlos Zamith",
    division: "C",
    logoUrl: "https://upload.wikimedia.org/wikipedia/pt/7/74/AmazonasFC.png",
    primaryColor: "#FFC60B",
    secondaryColor: "#000000",
  },
  {
    name: "Anápolis",
    city: "Anápolis",
    state: "GO",
    stadium: "Jonas Duarte",
    division: "C",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/pt/thumb/8/85/An%C3%A1polis-GO_%28BRA%29.png/330px-An%C3%A1polis-GO_%28BRA%29.png",
    primaryColor: "#B00000",
    secondaryColor: "#000000",
  },
  {
    name: "Barra-SC",
    city: "Balneário Camboriú",
    state: "SC",
    stadium: "Arena Barra FC",
    division: "C",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/d/dd/Barra_FC_novo_escudo_2026.png/330px-Barra_FC_novo_escudo_2026.png",
    primaryColor: "#004A8F",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Botafogo-PB",
    city: "João Pessoa",
    state: "PB",
    stadium: "Almeidão",
    division: "C",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/b/b8/BotafogoPB_logo.png/330px-BotafogoPB_logo.png",
    primaryColor: "#000000",
    secondaryColor: "#E8323A",
  },
  {
    name: "Brusque",
    city: "Brusque",
    state: "SC",
    stadium: "Augusto Bauer",
    division: "C",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/b/ba/Brusque_Futebol_Clube_logo.svg/330px-Brusque_Futebol_Clube_logo.svg.png",
    primaryColor: "#FFDD00",
    secondaryColor: "#008C3A",
  },
  {
    name: "Caxias",
    city: "Caxias do Sul",
    state: "RS",
    stadium: "Centenário",
    division: "C",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/9/92/Escudo_Oficial_da_Sociedade_Esportiva_e_Recreativa_Caxias_do_Sul.svg/330px-Escudo_Oficial_da_Sociedade_Esportiva_e_Recreativa_Caxias_do_Sul.svg.png",
    primaryColor: "#8A0050",
    secondaryColor: "#006DB8",
  },
  {
    name: "Confiança",
    city: "Aracaju",
    state: "SE",
    stadium: "Batistão",
    division: "C",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/1/18/Associa%C3%A7%C3%A3o_Desportiva_Confian%C3%A7a_logo.svg/330px-Associa%C3%A7%C3%A3o_Desportiva_Confian%C3%A7a_logo.svg.png",
    primaryColor: "#0055A5",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Ferroviária",
    city: "Araraquara",
    state: "SP",
    stadium: "Fonte Luminosa",
    division: "C",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/2/20/Associa%C3%A7%C3%A3o_Ferrovi%C3%A1ria_de_Esportes_logo.svg/330px-Associa%C3%A7%C3%A3o_Ferrovi%C3%A1ria_de_Esportes_logo.svg.png",
    primaryColor: "#54191E",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Figueirense",
    city: "Florianópolis",
    state: "SC",
    stadium: "Orlando Scarpelli",
    division: "C",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/0/05/Figueirense_Futebol_Clube.svg/330px-Figueirense_Futebol_Clube.svg.png",
    primaryColor: "#000000",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Floresta",
    city: "Fortaleza",
    state: "CE",
    stadium: "Domingão",
    division: "C",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/pt/thumb/8/86/Floresta_Esporte_Clube.png/330px-Floresta_Esporte_Clube.png",
    primaryColor: "#006B38",
    secondaryColor: "#7DC83C",
  },
  {
    name: "Guarani",
    city: "Campinas",
    state: "SP",
    stadium: "Brinco de Ouro",
    division: "C",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/0/04/Guarani_Futebol_Clube_logo.svg/330px-Guarani_Futebol_Clube_logo.svg.png",
    primaryColor: "#006F51",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Inter de Limeira",
    city: "Limeira",
    state: "SP",
    stadium: "Limeirão",
    division: "C",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/b/b4/Inter_de_Limeira.svg/330px-Inter_de_Limeira.svg.png",
    primaryColor: "#000000",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Itabaiana",
    city: "Itabaiana",
    state: "SE",
    stadium: "Etelvino Mendonça",
    division: "C",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/b/b8/Associa%C3%A7%C3%A3o_Ol%C3%ADmpica_de_Itabaiana_logo.png/330px-Associa%C3%A7%C3%A3o_Ol%C3%ADmpica_de_Itabaiana_logo.png",
    primaryColor: "#0038D6",
    secondaryColor: "#F5141B",
  },
  {
    name: "Ituano",
    city: "Itu",
    state: "SP",
    stadium: "Novelli Júnior",
    division: "C",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/5/5d/Ituano_Futebol_Clube_logo.svg/330px-Ituano_Futebol_Clube_logo.svg.png",
    primaryColor: "#E2001A",
    secondaryColor: "#000000",
  },
  {
    name: "Maranhão",
    city: "São Luís",
    state: "MA",
    stadium: "Castelão",
    division: "C",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/pt/thumb/6/6d/Maranh%C3%A3o_Atl%C3%A9tico_Clube.png/330px-Maranh%C3%A3o_Atl%C3%A9tico_Clube.png",
    primaryColor: "#DF231C",
    secondaryColor: "#1D3C86",
  },
  {
    name: "Maringá",
    city: "Maringá",
    state: "PR",
    stadium: "Willie Davids",
    division: "C",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/b/b0/Escudo_do_Maring%C3%A1_FC_2026.png/330px-Escudo_do_Maring%C3%A1_FC_2026.png",
    primaryColor: "#000000",
    secondaryColor: "#E6B80B",
  },
  {
    name: "Paysandu",
    city: "Belém",
    state: "PA",
    stadium: "Mangueirão",
    division: "C",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/pt/thumb/2/2f/PaysanduSC.png/330px-PaysanduSC.png",
    primaryColor: "#0F70C8",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Santa Cruz",
    city: "Recife",
    state: "PE",
    stadium: "Arena de Pernambuco",
    division: "C",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/6/69/Santa_Cruz_Futebol_Clube_logo.svg/330px-Santa_Cruz_Futebol_Clube_logo.svg.png",
    primaryColor: "#E30613",
    secondaryColor: "#000000",
  },
  {
    name: "Volta Redonda",
    city: "Volta Redonda",
    state: "RJ",
    stadium: "Raulino de Oliveira",
    division: "C",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/0/08/Volta_Redonda_Futebol_Clube.svg/330px-Volta_Redonda_Futebol_Clube.svg.png",
    primaryColor: "#FFEC00",
    secondaryColor: "#000000",
  },
  {
    name: "Ypiranga de Erechim",
    city: "Erechim",
    state: "RS",
    stadium: "Colosso da Lagoa",
    division: "C",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/1/14/Ypiranga_Futebol_Clube.png/330px-Ypiranga_Futebol_Clube.png",
    primaryColor: "#009640",
    secondaryColor: "#FFF200",
  },

  // Série D
  {
    name: "ABC",
    city: "Natal",
    state: "RN",
    stadium: "Frasqueirão",
    division: "D",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/e/e8/ABC_FC_%28E%29_-_RN.svg/330px-ABC_FC_%28E%29_-_RN.svg.png",
    primaryColor: "#000000",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "América de Natal",
    city: "Natal",
    state: "RN",
    stadium: "Arena das Dunas",
    division: "D",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/f/f3/Am%C3%A9rica_Futebol_Clube_%28Natal%2C_Rio_Grande_do_Norte%29_logo.svg/330px-Am%C3%A9rica_Futebol_Clube_%28Natal%2C_Rio_Grande_do_Norte%29_logo.svg.png",
    primaryColor: "#E11B22",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Brasil de Pelotas",
    city: "Pelotas",
    state: "RS",
    stadium: "Bento Freitas",
    division: "D",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/d/db/Gr%C3%AAmio_Esportivo_Brasil_%28Pelotas%2C_Rio_Grande_do_Sul%29_logo_%281_silver_star%29.svg/330px-Gr%C3%AAmio_Esportivo_Brasil_%28Pelotas%2C_Rio_Grande_do_Sul%29_logo_%281_silver_star%29.svg.png",
    primaryColor: "#C9252C",
    secondaryColor: "#000000",
  },
  {
    name: "Brasiliense",
    city: "Taguatinga",
    state: "DF",
    stadium: "Boca do Jacaré",
    division: "D",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/pt/thumb/3/3a/Brasiliense_Futebol_Clube.png/330px-Brasiliense_Futebol_Clube.png",
    primaryColor: "#FFDE00",
    secondaryColor: "#009A3D",
  },
  {
    name: "CSA",
    city: "Maceió",
    state: "AL",
    stadium: "Rei Pelé",
    division: "D",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/f/fa/Centro_Sportivo_Alagoano_logo.png/330px-Centro_Sportivo_Alagoano_logo.png",
    primaryColor: "#00205B",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Ferroviário",
    city: "Fortaleza",
    state: "CE",
    stadium: "Presidente Vargas",
    division: "D",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/2/20/Escudo_do_Ferrovi%C3%A1rio_Atl%C3%A9tico_Clube.png/330px-Escudo_do_Ferrovi%C3%A1rio_Atl%C3%A9tico_Clube.png",
    primaryColor: "#E1251B",
    secondaryColor: "#000000",
  },
  {
    name: "Gama",
    city: "Gama",
    state: "DF",
    stadium: "Bezerrão",
    division: "D",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/7/7d/Sociedade_Esportiva_do_Gama_logo_%281_gold_star%29.svg/330px-Sociedade_Esportiva_do_Gama_logo_%281_gold_star%29.svg.png",
    primaryColor: "#00704A",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Joinville",
    city: "Joinville",
    state: "SC",
    stadium: "Arena Joinville",
    division: "D",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/pt/thumb/3/31/Joinville-SC.png/330px-Joinville-SC.png",
    primaryColor: "#C8102E",
    secondaryColor: "#000000",
  },
  {
    name: "Madureira",
    city: "Rio de Janeiro",
    state: "RJ",
    stadium: "Conselheiro Galvão",
    division: "D",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/e/ed/Madureira_EC_%28RJ%29.svg/330px-Madureira_EC_%28RJ%29.svg.png",
    primaryColor: "#1B0080",
    secondaryColor: "#B00A14",
  },
  {
    name: "Manaus",
    city: "Manaus",
    state: "AM",
    stadium: "Arena da Amazônia",
    division: "D",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/pt/thumb/a/a3/Escudo_do_Manaus_Futebol_Clube.png/330px-Escudo_do_Manaus_Futebol_Clube.png",
    primaryColor: "#009640",
    secondaryColor: "#000000",
  },
  {
    name: "Moto Club",
    city: "São Luís",
    state: "MA",
    stadium: "Castelão",
    division: "D",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/pt/thumb/6/64/Moto_Club_logo.png/330px-Moto_Club_logo.png",
    primaryColor: "#F00000",
    secondaryColor: "#000000",
  },
  {
    name: "Nova Iguaçu",
    city: "Nova Iguaçu",
    state: "RJ",
    stadium: "Laranjão",
    division: "D",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/pt/thumb/7/7a/NovaIguacuFC.png/330px-NovaIguacuFC.png",
    primaryColor: "#F7941D",
    secondaryColor: "#1A1A1A",
  },
  {
    name: "Noroeste",
    city: "Bauru",
    state: "SP",
    stadium: "Alfredão",
    division: "D",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/e/e6/Esporte_Clube_Noroeste.svg/330px-Esporte_Clube_Noroeste.svg.png",
    primaryColor: "#FF1010",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Portuguesa",
    city: "São Paulo",
    state: "SP",
    stadium: "Canindé",
    division: "D",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/6/61/Associa%C3%A7%C3%A3o_Portuguesa_de_Desportos.svg/330px-Associa%C3%A7%C3%A3o_Portuguesa_de_Desportos.svg.png",
    primaryColor: "#E01F26",
    secondaryColor: "#006B3F",
  },
  {
    name: "Sampaio Corrêa",
    city: "São Luís",
    state: "MA",
    stadium: "Castelão",
    division: "D",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/e/ea/Sampaio_Correa_Futebol_Clube_logo.svg/330px-Sampaio_Correa_Futebol_Clube_logo.svg.png",
    primaryColor: "#FFC800",
    secondaryColor: "#DE0A12",
  },
  {
    name: "Tombense",
    city: "Tombos",
    state: "MG",
    stadium: "Almeidão",
    division: "D",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/pt/thumb/8/85/TombenseFC.png/330px-TombenseFC.png",
    primaryColor: "#E01A22",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Treze",
    city: "Campina Grande",
    state: "PB",
    stadium: "Amigão",
    division: "D",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/0/04/Treze_Futebol_Clube_logo.svg/330px-Treze_Futebol_Clube_logo.svg.png",
    primaryColor: "#000000",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Uberlândia",
    city: "Uberlândia",
    state: "MG",
    stadium: "Parque do Sabiá",
    division: "D",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/d/d0/Uberl%C3%A2ndia_Esporte_Clube_logo.svg/330px-Uberl%C3%A2ndia_Esporte_Clube_logo.svg.png",
    primaryColor: "#008440",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "XV de Piracicaba",
    city: "Piracicaba",
    state: "SP",
    stadium: "Barão da Serra Negra",
    division: "D",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/c/c5/Esporte_Clube_XV_de_Novembro_de_Piracicaba_logo.svg/330px-Esporte_Clube_XV_de_Novembro_de_Piracicaba_logo.svg.png",
    primaryColor: "#000000",
    secondaryColor: "#FFFFFF",
  },
  {
    name: "Água Santa",
    city: "Diadema",
    state: "SP",
    stadium: "Arena Inamar",
    division: "D",
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/pt/thumb/b/b8/Ecaguasanta.png/330px-Ecaguasanta.png",
    primaryColor: "#00123A",
    secondaryColor: "#E0A526",
  },
];
