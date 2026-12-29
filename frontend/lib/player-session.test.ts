import assert from "node:assert/strict";
import { test } from "node:test";

import { LOADING_PLAYER_SESSION, resolvePlayerSession, type PlayerSession } from "./player-session.ts";

const NOTHING_LOADED = { data: null, error: null, isPending: false };
const READY_SESSION: PlayerSession = { status: "ready", userId: "user-1" };

test("only a user with a player is ready", () => {
  const withPlayer = { ...NOTHING_LOADED, data: { user: { hasPlayer: true, id: "user-1" } } };
  const withoutPlayer = { ...NOTHING_LOADED, data: { user: { hasPlayer: false, id: "user-1" } } };

  assert.deepEqual(resolvePlayerSession(LOADING_PLAYER_SESSION, withPlayer), READY_SESSION);
  assert.equal(resolvePlayerSession(LOADING_PLAYER_SESSION, withoutPlayer).status, "withoutPlayer");
  assert.deepEqual(resolvePlayerSession(READY_SESSION, NOTHING_LOADED), { status: "loggedOut", userId: null });
});

test("the last known session is kept while it is loaded again and when that fails", () => {
  const pending = { ...NOTHING_LOADED, isPending: true };
  const failed = { ...NOTHING_LOADED, error: new Error("Failed to fetch") };

  assert.equal(resolvePlayerSession(LOADING_PLAYER_SESSION, pending).status, "loading");
  assert.equal(resolvePlayerSession(READY_SESSION, pending), READY_SESSION);
  assert.equal(resolvePlayerSession(READY_SESSION, failed), READY_SESSION);

  const unavailable = resolvePlayerSession(LOADING_PLAYER_SESSION, failed);
  assert.equal(unavailable.status, "unavailable");
  assert.equal(resolvePlayerSession(unavailable, pending).status, "loading");
});

test("an answer that is not a session is a failure, and does not log anybody out", () => {
  for (const data of ["<html>", {}, { user: null }, { user: {} }, { user: { hasPlayer: true, id: 1 } }]) {
    const unreadable = { ...NOTHING_LOADED, data };

    assert.equal(resolvePlayerSession(LOADING_PLAYER_SESSION, unreadable).status, "unavailable");
    assert.equal(resolvePlayerSession(READY_SESSION, unreadable), READY_SESSION);
  }
});
