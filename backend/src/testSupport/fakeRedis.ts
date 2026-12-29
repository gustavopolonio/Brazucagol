type SetArgument = string | number;

/**
 * In-memory Redis with only the commands used by the tested services, so an unexpected command fails the
 * test. Expirations follow `Date.now()`, so a test that mocks the clock can make a cooldown expire.
 * Lua scripts cannot run here, except the "delete if the token matches" ones: the others are covered by
 * the integration tests.
 */
export class FakeRedis {
  private readonly valueByKey = new Map<string, { value: string; expiresAt: number | null }>();
  private readonly scoreByMemberByKey = new Map<string, Map<string, number>>();
  readonly publishedMessages: Array<{ channel: string; payload: unknown }> = [];
  isDown = false;

  clear(): void {
    this.valueByKey.clear();
    this.scoreByMemberByKey.clear();
    this.publishedMessages.length = 0;
    this.isDown = false;
  }

  private assertAvailable(): void {
    if (this.isDown) {
      throw new Error("Redis is down.");
    }
  }

  private readLiveEntry(key: string) {
    this.assertAvailable();
    const entry = this.valueByKey.get(key);

    if (entry && entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
      this.valueByKey.delete(key);
      return undefined;
    }

    return entry;
  }

  private getSortedSet(key: string): Map<string, number> {
    this.assertAvailable();
    const scoreByMember = this.scoreByMemberByKey.get(key) ?? new Map<string, number>();
    this.scoreByMemberByKey.set(key, scoreByMember);
    return scoreByMember;
  }

  async set(key: string, value: string, ...options: SetArgument[]): Promise<"OK" | null> {
    const existingEntry = this.readLiveEntry(key);

    if (options.includes("NX") && existingEntry) {
      return null;
    }

    const expireOptionIndex = options.indexOf("EX");
    const expiresAt =
      expireOptionIndex === -1 ? null : Date.now() + Number(options[expireOptionIndex + 1]) * 1000;
    this.valueByKey.set(key, { value, expiresAt });
    return "OK";
  }

  async get(key: string): Promise<string | null> {
    return this.readLiveEntry(key)?.value ?? null;
  }

  async exists(key: string): Promise<number> {
    return this.readLiveEntry(key) ? 1 : 0;
  }

  async ttl(key: string): Promise<number> {
    const entry = this.readLiveEntry(key);

    if (!entry) {
      return -2;
    }

    return entry.expiresAt === null ? -1 : Math.round((entry.expiresAt - Date.now()) / 1000);
  }

  async del(...keys: string[]): Promise<number> {
    this.assertAvailable();
    return keys.filter((key) => this.valueByKey.delete(key)).length;
  }

  async eval(_script: string, keysCount: number, key: string, token: string): Promise<number> {
    if (keysCount !== 1) {
      throw new Error("Only the scripts that delete a key by its token are supported.");
    }

    return (await this.get(key)) === token ? this.del(key) : 0;
  }

  async zadd(key: string, ...commandArguments: SetArgument[]): Promise<number> {
    const scoreByMember = this.getSortedSet(key);
    const options = commandArguments.slice(0, -2);
    const score = Number(commandArguments.at(-2));
    const member = String(commandArguments.at(-1));
    const previousScore = scoreByMember.get(member);
    const isNewMember = previousScore === undefined;

    if ((options.includes("NX") && !isNewMember) || (options.includes("XX") && isNewMember)) {
      return 0;
    }

    scoreByMember.set(member, score);
    return isNewMember || (options.includes("CH") && previousScore !== score) ? 1 : 0;
  }

  async zscore(key: string, member: string): Promise<string | null> {
    const score = this.getSortedSet(key).get(member);
    return score === undefined ? null : String(score);
  }

  async zrem(key: string, member: string): Promise<number> {
    return this.getSortedSet(key).delete(member) ? 1 : 0;
  }

  async zrangebyscore(key: string, minimum: number, maximum: number): Promise<string[]> {
    return [...this.getSortedSet(key)]
      .filter(([, score]) => score >= minimum && score <= maximum)
      .sort(([, score], [, otherScore]) => score - otherScore)
      .map(([member]) => member);
  }

  // Only the full range with scores, as the reward services read it
  async zrevrange(key: string): Promise<string[]> {
    return [...this.getSortedSet(key)]
      .sort(([, score], [, otherScore]) => otherScore - score)
      .flatMap(([member, score]) => [member, String(score)]);
  }

  async publish(channel: string, message: string): Promise<number> {
    this.assertAvailable();
    this.publishedMessages.push({ channel, payload: JSON.parse(message) });
    return 1;
  }

  multi() {
    const queuedCommands: Array<() => Promise<unknown>> = [];
    const transaction = {
      zadd: (...commandArguments: Parameters<FakeRedis["zadd"]>) => {
        queuedCommands.push(() => this.zadd(...commandArguments));
        return transaction;
      },
      zrem: (...commandArguments: Parameters<FakeRedis["zrem"]>) => {
        queuedCommands.push(() => this.zrem(...commandArguments));
        return transaction;
      },
      set: (...commandArguments: Parameters<FakeRedis["set"]>) => {
        queuedCommands.push(() => this.set(...commandArguments));
        return transaction;
      },
      del: (...commandArguments: Parameters<FakeRedis["del"]>) => {
        queuedCommands.push(() => this.del(...commandArguments));
        return transaction;
      },
      exec: () => Promise.all(queuedCommands.map((runCommand) => runCommand())),
    };

    return transaction;
  }
}
