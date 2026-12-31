import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError, NO_RESPONSE_STATUS } from "../../lib/api-client.ts";
import { DEFAULT_AVATAR_3D_CONFIG, DEFAULT_CLUB_KIT, type Avatar3dConfig } from "../avatar3d/avatar3dConfig.ts";
import {
  filterClubs,
  getClubRegions,
  getCreatePlayerRefusal,
  getNextStep,
  getNicknameError,
  getPlayerCreatedAnswer,
  toClubChoice,
  toNewPlayerAvatar,
  type ClubChoice,
} from "./create-player-view.ts";

const API_CLUB = {
  division: { name: "Série A", number: 1 },
  id: "aurora-id",
  kit: null,
  logoUrl: "https://crests.test/aurora.png",
  name: "Aurora",
  primaryColor: "#112233",
  region: "SP",
  secondaryColor: "#FFFFFF",
  stadium: "Arena Aurora",
};

function createClub(name: string, region: string | null): ClubChoice {
  return { colors: [], divisionName: null, id: name, name, region, stadium: null };
}

const CLUBS = [createClub("Atlético", "MG"), createClub("São Paulo", "SP"), createClub("Santos", "SP"), createClub("Estrela", null)];

function getNames(clubs: ClubChoice[]): string[] {
  return clubs.map(({ name }) => name);
}

test("maps a club to the screen, with only http(s) crests and safe colors", () => {
  assert.deepEqual(toClubChoice(API_CLUB), {
    avatar3dKit: DEFAULT_CLUB_KIT,
    colors: ["#112233", "#FFFFFF"],
    divisionName: "Série A",
    id: "aurora-id",
    imageUrl: "https://crests.test/aurora.png",
    name: "Aurora",
    region: "SP",
    stadium: "Arena Aurora",
  });

  const unsafeClub = toClubChoice({
    ...API_CLUB,
    division: null,
    logoUrl: "javascript:alert(1)",
    primaryColor: "url(https://tracker.test)",
    secondaryColor: "#fff",
  });

  assert.equal(unsafeClub.imageUrl, undefined);
  assert.deepEqual(unsafeClub.colors, []);
  assert.equal(unsafeClub.divisionName, null);
});

test("the avatar wears the kit of the chosen club", () => {
  const kit = { ...DEFAULT_CLUB_KIT, socks: { bandColor: "#ffffff", color: "#112233" } };

  assert.deepEqual(toClubChoice({ ...API_CLUB, kit }).avatar3dKit, { ...kit, crestUrl: API_CLUB.logoUrl });
});

test("checks the nickname with the limits of the server, without the spaces around it", () => {
  assert.match(getNicknameError("   ") ?? "", /Digite um apelido/);
  assert.match(getNicknameError(" ab ") ?? "", /pelo menos 3/);
  assert.equal(getNicknameError(" abc "), null);
  assert.equal(getNicknameError("a".repeat(100)), null);
  assert.match(getNicknameError("a".repeat(101)) ?? "", /até 100/);
});

test("finds clubs without accents or upper case, and by state", () => {
  assert.deepEqual(getNames(filterClubs(CLUBS, { region: "", search: "" })), getNames(CLUBS));
  assert.deepEqual(getNames(filterClubs(CLUBS, { region: "", search: " SAO p" })), ["São Paulo"]);
  assert.deepEqual(getNames(filterClubs(CLUBS, { region: "", search: "atletico" })), ["Atlético"]);
  assert.deepEqual(getNames(filterClubs(CLUBS, { region: "SP", search: "" })), ["São Paulo", "Santos"]);
  assert.deepEqual(filterClubs(CLUBS, { region: "MG", search: "santos" }), []);
  assert.deepEqual(getClubRegions(CLUBS), ["MG", "SP"]);
});

test("goes through the steps in order, and back to the review after a change", () => {
  assert.equal(getNextStep("nickname", false), "club");
  assert.equal(getNextStep("club", false), "avatar");
  assert.equal(getNextStep("avatar", false), "review");
  assert.equal(getNextStep("nickname", true), "review");
  assert.equal(getNextStep("club", true), "review");
});

test("tells if the player got the free transfer pass, and does not claim it when it is not known", () => {
  const cases: [boolean | null, RegExp][] = [
    [true, /Você ganhou 1 Passe de Transferência/],
    [false, /você começa sem ele/],
    [null, /Veja no inventário se você recebeu/],
  ];

  for (const [isFreeTransferPassGranted, text] of cases) {
    const answer = getPlayerCreatedAnswer(isFreeTransferPassGranted);

    assert.equal(answer.step, "created");
    assert.match(answer.text, /^Jogador criado!/);
    assert.match(answer.text, text);
    assert.equal(answer.text.includes("Você ganhou"), isFreeTransferPassGranted === true);
  }
});

test("takes the player to the step that the server refused", () => {
  const cases: [number, string, string, RegExp][] = [
    [409, "Player name already taken.", "nickname", /já está em uso/],
    [404, "Club not found.", "club", /não existe mais/],
    [409, "Player already created for this account.", "created", /já tem um jogador/],
    [403, "Only gameplay accounts can create a player.", "review", /não pode criar/],
    [403, "Forbidden", "review", /não pode criar/],
    [401, "Unauthorized", "review", /sessão terminou/],
    [500, "Unexpected error", "review", /Não foi possível confirmar/],
    [400, "constructor", "review", /Não foi possível confirmar/],
  ];

  for (const [status, serverMessage, step, text] of cases) {
    const refusal = getCreatePlayerRefusal(new ApiError({ serverMessage, status }));

    assert.equal(refusal.step, step);
    assert.match(refusal.text, text);
    assert.ok(!refusal.text.includes(serverMessage));
  }
});

test("reads which field was not valid, also from an answer with another shape", () => {
  function getStep(responseBody: unknown) {
    return getCreatePlayerRefusal(new ApiError({ responseBody, serverMessage: "Invalid request data", status: 400 })).step;
  }

  assert.equal(getStep({ issues: [{ message: "Too small", path: "playerName" }] }), "nickname");
  assert.equal(getStep({ issues: [{ message: "Invalid UUID", path: "clubId" }] }), "club");

  for (const responseBody of [null, undefined, "text", {}, { issues: "none" }, { issues: [null, {}] }]) {
    assert.equal(getStep(responseBody), "review");
  }
});

test("goes back to the avatar when the server refuses it, and tells that the changes are kept", () => {
  for (const path of ["avatar", "avatar.hairId"]) {
    const refusal = getCreatePlayerRefusal(
      new ApiError({ responseBody: { issues: [{ message: "Invalid option", path }] }, serverMessage: "ValidationError", status: 400 }),
    );

    assert.equal(refusal.step, "avatar");
    assert.match(refusal.text, /não aceitou este visual.*continuam aqui/);
  }
});

test("a new player has the chosen look without the options that cost coins, or the default one", () => {
  const freeConfig: Avatar3dConfig = {
    ...DEFAULT_AVATAR_3D_CONFIG,
    beardId: "beard_stubble",
    dominantFoot: "left",
    hairId: "hair_spiky",
    shirtNumber: 0,
    skinColor: "#4b2a1d",
  };

  assert.deepEqual(toNewPlayerAvatar(null), DEFAULT_AVATAR_3D_CONFIG);
  assert.deepEqual(toNewPlayerAvatar(freeConfig), freeConfig);
  assert.deepEqual(
    toNewPlayerAvatar({
      ...freeConfig,
      beardId: "beard_full",
      bootId: "boot_03",
      eyesId: "eye_03",
      hairId: "hair_afro",
      shirtId: "tucked",
      sockLengthId: "knee",
    }),
    { ...freeConfig, beardId: "none", hairId: "hair_curly" },
  );
});

test("tells when the server did not answer or the answer cannot be read", () => {
  assert.match(
    getCreatePlayerRefusal(new ApiError({ serverMessage: null, status: NO_RESPONSE_STATUS })).text,
    /falar com o servidor/,
  );
  assert.deepEqual(getCreatePlayerRefusal(new TypeError("unexpected")), {
    step: "review",
    text: "Não foi possível criar o jogador. Tente novamente.",
  });
});
