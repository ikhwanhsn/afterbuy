import { describe, expect, it } from "vitest";
import { guestEnv } from "./guestEnv";

describe("guestEnv", () => {
  it("maps AFTERBUY_* and drops every other host variable", () => {
    const env = guestEnv({
      PATH: "/bin",
      PORT: "10000",
      DATABASE_URL: "host-db",
      TELEGRAM_BOT_TOKEN: "host-bot",
      SOLANA_PRIVATE_KEY: "host-key",
      AFTERBUY_DATABASE_URL: "own-db",
      AFTERBUY_PORT: "1",
      AFTERBUY_LLM_MODEL: "",
    });
    expect(env).toEqual({ PATH: "/bin", DATABASE_URL: "own-db", WORKER_GUEST: "1" });
  });
});
