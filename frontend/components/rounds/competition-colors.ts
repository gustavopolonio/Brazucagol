export type CompetitionColors = {
  accentEnd: string;
  accentStart: string;
  textColor: string;
};

export const competitionColors = {
  copaBrazuca: { accentEnd: "#2563eb", accentStart: "#6ee7f9", textColor: "#eff6ff" },
  copaDoBrasil: { accentEnd: "#f97316", accentStart: "#ffd36b", textColor: "#522100" },
  league: { accentEnd: "#8fd61a", accentStart: "#d8ff68", textColor: "#1e3a03" },
} satisfies Record<string, CompetitionColors>;
