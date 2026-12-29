/**
 * Logs a browser in without Google, to test the app against a THROWAWAY local backend.
 * How to run it: "Checking against a throwaway backend" in frontend/README.md.
 *
 * It creates test users, players and sessions, so it refuses any database that is not local or whose name
 * does not start with `throwaway_`. Everything comes from the arguments: it must not import `@/env` (or any
 * module that does), which would load the `.env` of the project. That is also why its queries are here and
 * not in `repositories`.
 *
 * The session goes straight to the browser in a cookie and is never printed.
 */
import crypto from "node:crypto";
import { createServer } from "node:http";
import { parseArgs } from "node:util";
import { Client } from "pg";

const THROWAWAY_DATABASE_PREFIX = "throwaway_";
const LOCAL_HOSTNAMES = ["127.0.0.1", "localhost"];
const SESSION_DURATION_SECONDS = 60 * 60;

/** `player: false` with `hasPlayer: true` is a user that the client connects and the server rejects. */
const TEST_USERS = {
  "with-player": { hasPlayer: true, player: true },
  "without-player": { hasPlayer: false, player: false },
  "missing-player": { hasPlayer: true, player: false },
};

type TestUserName = keyof typeof TEST_USERS;

function isTestUserName(value: string): value is TestUserName {
  return Object.keys(TEST_USERS).includes(value);
}

function assertThrowawayDatabaseUrl(databaseUrl: string): void {
  const { hash, hostname, pathname, protocol, search } = new URL(databaseUrl);

  // The parameters of the URL can replace its host, so none is accepted.
  if (
    !["postgres:", "postgresql:"].includes(protocol) ||
    !LOCAL_HOSTNAMES.includes(hostname) ||
    !pathname.startsWith(`/${THROWAWAY_DATABASE_PREFIX}`) ||
    search ||
    hash
  ) {
    throw new Error(
      `Refused: --database-url must be a local database named ${THROWAWAY_DATABASE_PREFIX}*, without parameters.`
    );
  }
}

async function createTestSession(client: Client, userName: TestUserName): Promise<string> {
  const { hasPlayer, player } = TEST_USERS[userName];
  const token = crypto.randomBytes(32).toString("hex");

  const { rows } = await client.query<{ id: string }>(
    `insert into users (name, email, has_player) values ($1, $2, $3)
     on conflict (email) do update set has_player = excluded.has_player
     returning id`,
    [userName, `${userName}@throwaway.test`, hasPlayer]
  );
  const userId = rows[0].id;

  if (player) {
    await client.query(
      "insert into players (user_id, name) values ($1, $2) on conflict (user_id) do nothing",
      [userId, userName]
    );
  }

  await client.query(
    `insert into sessions (user_id, token, expires_at)
     values ($1, $2, now() + make_interval(secs => $3))`,
    [userId, token, SESSION_DURATION_SECONDS]
  );

  return token;
}

/** Same cookie that Better Auth sets over http after a login. */
function buildSessionCookie(token: string, authSecret: string): string {
  const signature = crypto.createHmac("sha256", authSecret).update(token).digest("base64");
  const value = encodeURIComponent(`${token}.${signature}`);

  return `better-auth.session_token=${value}; Max-Age=${SESSION_DURATION_SECONDS}; Path=/; HttpOnly; SameSite=Lax`;
}

async function startThrowawayLoginServer(): Promise<void> {
  const { values } = parseArgs({
    options: {
      "app-url": { type: "string" },
      "auth-secret": { type: "string" },
      "database-url": { type: "string" },
      port: { type: "string" },
    },
  });
  const {
    "app-url": appUrl,
    "auth-secret": authSecret,
    "database-url": databaseUrl,
    port,
  } = values;

  if (!appUrl || !authSecret || !databaseUrl || !port) {
    throw new Error("Required: --database-url, --auth-secret, --app-url and --port.");
  }

  assertThrowawayDatabaseUrl(databaseUrl);

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();

  const { rows } = await client.query<{ name: string }>("select current_database() as name");

  if (!rows[0].name.startsWith(THROWAWAY_DATABASE_PREFIX)) {
    await client.end();
    throw new Error("Refused: connected to a database that is not a throwaway one.");
  }

  createServer(async (request, response) => {
    const userName = (request.url ?? "").replace("/login/", "");

    if (!isTestUserName(userName)) {
      response.writeHead(404).end(`Use /login/<${Object.keys(TEST_USERS).join(" | ")}>`);
      return;
    }

    try {
      const token = await createTestSession(client, userName);
      response
        .writeHead(302, { Location: appUrl, "Set-Cookie": buildSessionCookie(token, authSecret) })
        .end();
    } catch {
      response
        .writeHead(500)
        .end("Could not create the session. Does the database have the schema?");
    }
  }).listen(Number(port), "127.0.0.1", () => {
    console.log(`Throwaway login on ${rows[0].name}: http://localhost:${port}/login/<user>`);
    console.log(`Users: ${Object.keys(TEST_USERS).join(", ")}`);
  });
}

void startThrowawayLoginServer();
