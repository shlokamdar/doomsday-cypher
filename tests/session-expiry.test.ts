import { describe, expect, it } from "vitest";
import { handleFile, handleRpc, handleState, type ServerDeps } from "../src/server/handler";
import { fileKey, MemoryStore } from "../src/server/store";
import { DEMO_ADMIN_PW, DEMO_PLAYER_PW, input, T0 } from "./helpers";

const SECRET = "test-secret-0123456789abcdef";
const HOUR = 3600_000;

async function setup() {
  const clock = { t: T0 };
  const deps: ServerDeps = { store: new MemoryStore(), secret: SECRET, seed: "demo", now: () => clock.t };
  const rpc = async (token: string | null, method: string, args: unknown[]) => {
    const r = await handleRpc({ method: "POST", url: "/api/rpc", headers: token ? { authorization: `Bearer ${token}` } : {}, body: { method, args } }, deps);
    return { status: r.status, body: JSON.parse(r.body!) };
  };
  return { clock, deps, rpc };
}

describe("expired sessions", () => {
  it("a poll after the login expires is not answered 'nothing changed', so the page logs the player out", async () => {
    const { clock, deps, rpc } = await setup();
    const admin = (await rpc(null, "login", [null, "admin", DEMO_ADMIN_PW])).body.token;
    await rpc(admin, "changePassword", [DEMO_ADMIN_PW, "new-admin-pass-1"]);
    const adminTok = (await rpc(null, "login", [null, "admin", "new-admin-pass-1"])).body.token;
    const id = "expirytest0001ab";
    await deps.store.putBlob(fileKey(id), JSON.stringify({ name: "a.txt", type: "text/plain", b64: Buffer.from("hi").toString("base64") }));
    await rpc(adminTok, "postSingle", [input({ files: [{ name: "a.txt", url: `/api/file?id=${id}` }] }), { mode: "now" }]);

    const player = (await rpc(null, "login", ["s-iron", "kira.valdez", DEMO_PLAYER_PW])).body.token as string;
    const state = (v?: string, t?: number) =>
      handleState({ method: "GET", url: v ? `/api/state?v=${v}&t=${t}` : "/api/state", headers: { authorization: `Bearer ${player}` } }, deps);
    const first = JSON.parse((await state()).body!);
    expect(first.me?.username).toBe("kira.valdez");
    const file = () => handleFile({ method: "GET", url: `/api/file?id=${id}`, headers: { authorization: `Bearer ${player}` } }, deps);
    expect((await file()).status).toBe(200);

    clock.t += 15 * HOUR; // past the 14-hour session
    expect((await file()).status).toBe(401);
    // a real page polls every 3 s, so its "last fetch" time is seconds old, not 15 hours
    const poll = await state(first.version, clock.t - 3000);
    expect(poll.status).toBe(200); // must NOT be a 204 "nothing changed"
    const v = JSON.parse(poll.body!);
    expect(v.me).toBeNull();
    expect(v.sessionInvalid).toBe(true);
  });
});
