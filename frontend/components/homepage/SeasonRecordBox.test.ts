import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { registerComponentLoader } from "../../lib/component-test-loader.ts";
import type { SeasonRecordCard } from "../awards/season-records-view.ts";

registerComponentLoader({ "next/image": "export default () => null;" });
const { SeasonRecordBox } = await import("./SeasonRecordBox.tsx");

type SeasonRecords = ComponentProps<typeof SeasonRecordBox>["seasonRecords"];

const HOUR_RECORD: SeasonRecordCard = {
  goals: 48,
  holders: [{ clubName: "Aurora Paulista", id: "player-1", playerName: "Canhotinha10" }],
  recordedAtText: "29/12/2026, 22:00",
  title: "Recorde da hora",
  type: "hour_goals",
};

function render(content: SeasonRecords["content"], isOutdated = false): string {
  return renderToStaticMarkup(createElement(SeasonRecordBox, {
    seasonRecords: { content, isOutdated, refresh: async () => {}, reload: () => {} },
    type: "hour_goals",
  }));
}

test("shows the holder, the value and the date of its own record", () => {
  const roundRecord: SeasonRecordCard = { ...HOUR_RECORD, goals: 152, title: "Recorde da rodada", type: "round_goals" };
  const html = render({ data: [roundRecord, HOUR_RECORD], status: "ready" });

  assert.match(html, /Recorde da hora na temporada.*Canhotinha10.*Aurora Paulista.*48 gols.*Registrado em 29\/12\/2026, 22:00 \(Brasília\)/);
  assert.doesNotMatch(html, /152|<button/);
});

test("shows three of the players with the same record, and how many more there are", () => {
  const holders = Array.from({ length: 5 }, (_, index) => ({ clubName: null, id: `player-${index}`, playerName: `Craque${index}` }));
  const html = render({ data: [{ ...HOUR_RECORD, goals: 1, holders }], status: "ready" });

  assert.match(html, /Craque0.*Sem time.*Craque2.*1 gol<.*e mais 2 com o mesmo recorde/);
  assert.doesNotMatch(html, /Craque3/);
});

test("tells why there is no record or no holder", () => {
  assert.match(render({ status: "loading" }), /Carregando\.\.\./);
  assert.match(render({ data: [], status: "ready" }), /Ainda não há recorde na temporada atual\./);
  assert.match(render({ data: [{ ...HOUR_RECORD, holders: [] }], status: "ready" }), /não joga mais\..*48 gols/);
});

test("offers to try again after a failure, and keeps the last record", () => {
  const failure = { isSessionRefused: false, message: "Não foi possível carregar os recordes." };

  assert.match(render({ failure, status: "failed" }), /Não foi possível carregar os recordes\..*Tentar novamente/);
  assert.match(render({ data: [HOUR_RECORD], status: "ready" }, true), /Não foi possível atualizar.*Tentar novamente.*Canhotinha10/);
});
