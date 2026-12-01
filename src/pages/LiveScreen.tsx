import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Emblem } from "../components/Art";
import { clockTime, CountUp, DoomsdayClock } from "../components/Bits";
import { Icon } from "../components/Icons";
import { clockPhase, computeStandings, teamColor } from "../core/logic";
import { useBackend, useNow, useOnBump } from "../hooks/store";
import { useRun, useUi } from "../hooks/ui";
import { Confetti } from "./WarTable";

/**
 * Big-screen page for a projector: the timer and the scoreboard, updating live.
 * It follows the scoreboard settings for EVERYONE, admins included, so a projector
 * signed in as admin never shows moves made after a freeze, or a hidden scoreboard.
 */
export function LiveScreenPage() {
  const { view } = useBackend();
  const now = useNow(1000);
  const s = view.settings;
  const frozen = s.freezeAt !== null && s.freezeAt <= now;
  const hidden = !s.scoreboardVisible;
  const phase = clockPhase(s, now);

  const { solves, hintUnlocks } = useMemo(() => {
    const keep = (at: number) => !(s.freezeAt !== null && at >= s.freezeAt);
    return { solves: view.solves.filter((x) => keep(x.at)), hintUnlocks: view.hintUnlocks.filter((x) => keep(x.at)) };
  }, [view.solves, view.hintUnlocks, s.freezeAt]);
  const standings = useMemo(() => computeStandings(view.teams, solves, hintUnlocks), [view.teams, solves, hintUnlocks]);

  const titles = useMemo(() => new Map(view.challenges.map((c) => [c.id, c.title])), [view.challenges]);
  const teamName = useMemo(() => new Map(view.teams.map((t) => [t.id, t.name])), [view.teams]);
  const latest = useMemo(() => [...solves].sort((a, b) => b.at - a.at).slice(0, 7), [solves]);

  // The reveal: when a freeze is lifted, celebrate.
  const [confetti, setConfetti] = useState(0);
  const [banner, setBanner] = useState<string | null>(null);
  useOnBump(s.freezeAt, (v) => {
    if (v === null) {
      setBanner("The reveal: here are the real standings");
      setConfetti((c) => c + 1);
    } else setBanner("Scoreboard frozen");
  });
  const leaderId = standings[0] && standings[0].power > 0 ? standings[0].teamId : null;
  useOnBump(leaderId, (id) => {
    if (!id || frozen) return;
    setBanner(`New leader: ${teamName.get(id) ?? ""}`);
    setConfetti((c) => c + 1);
  });
  useEffect(() => {
    if (!banner) return;
    const t = setTimeout(() => setBanner(null), 6000);
    return () => clearTimeout(t);
  }, [banner]);

  const top = Math.max(1, standings[0]?.power ?? 1);

  // Who just moved, and who just scored: compared with the standings shown a moment ago.
  const [moves, setMoves] = useState<Record<string, Move>>({});
  const [gains, setGains] = useState<Record<string, Gain>>({});
  const prev = useRef<Map<string, { rank: number; power: number }> | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = new Map(standings.map((r) => [r.teamId, { rank: r.rank, power: r.power }]));
    if (!before) return;
    const at = Date.now();
    const mv: Record<string, Move> = {};
    const gn: Record<string, Gain> = {};
    for (const r of standings) {
      const o = before.get(r.teamId);
      if (!o) continue;
      if (r.rank !== o.rank) mv[r.teamId] = { by: o.rank - r.rank, at };
      if (r.power !== o.power) gn[r.teamId] = { pts: r.power - o.power, at };
    }
    if (Object.keys(mv).length) setMoves((m) => ({ ...m, ...mv }));
    if (Object.keys(gn).length) setGains((g) => ({ ...g, ...gn }));
  }, [standings]);
  const fresh = (x?: { at: number }) => !!x && Date.now() - x.at < MOVE_MS;

  return (
    <div className="relative flex min-h-screen flex-col px-4 py-5 sm:px-8 lg:px-12">
      <header className="grid items-center gap-4 lg:grid-cols-[1fr_auto_1fr]">
        <div className="text-center lg:text-left">
          <div className="text-xs font-semibold uppercase tracking-[0.35em] text-reactor">Live</div>
          <div className="h-display text-3xl sm:text-4xl">
            DOOMSDAY <span className="text-reactor">CYPHER</span>
          </div>
        </div>
        <DoomsdayClock size="xxl" />
        <div className="flex justify-center lg:justify-end">
          <StatusChip frozen={frozen} hidden={hidden} freezeAt={s.freezeAt} phase={phase} />
        </div>
      </header>

      <AnimatePresence>
        {banner && !hidden && (
          <motion.div
            initial={{ y: -16, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            className="mx-auto mt-4 w-full max-w-3xl rounded-md border border-gold bg-gold/15 px-4 py-2 text-center font-display text-3xl tracking-wide text-gold"
            role="status"
          >
            {banner}
          </motion.div>
        )}
      </AnimatePresence>
      <Confetti trigger={confetti} />

      {hidden ? (
        <div className="plate mx-auto mt-10 w-full max-w-3xl p-12 text-center">
          <p className="font-display text-5xl text-white">Scoreboard hidden</p>
          <p className="mt-3 text-lg text-steel/80">The standings will be revealed at the end.</p>
        </div>
      ) : (
        <div className="mt-6 grid flex-1 gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
          <section className="plate p-4 sm:p-6" aria-label="Rankings">
            {standings.length === 0 ? (
              <p className="py-10 text-center text-xl text-steel/70">No teams yet.</p>
            ) : (
              <ol className="grid gap-2.5">
                <AnimatePresence initial={false}>
                  {standings.map((r) => {
                    const color = teamColor(r.teamId, view.teams);
                    const lead = r.rank === 1 && r.power > 0;
                    const mv = fresh(moves[r.teamId]) ? moves[r.teamId] : null;
                    const gain = fresh(gains[r.teamId]) ? gains[r.teamId] : null;
                    const flash = mv ? (mv.by > 0 ? "#2BD67B" : "#E0408A") : null;
                    return (
                      <motion.li
                        key={r.teamId}
                        layout
                        transition={{ type: "spring", stiffness: 90, damping: 18 }}
                        className={`relative overflow-hidden rounded-md border ${lead ? "border-gold/60 bg-gold/10" : "border-white/5 bg-void/50"}`}
                        style={{ zIndex: mv && mv.by > 0 ? 2 : 1 }}
                      >
                        {flash && (
                          /* a coloured glow sweeps over the row: green when it climbs, pink when it drops */
                          <motion.div
                            key={mv!.at}
                            className="pointer-events-none absolute inset-0 rounded-md"
                            initial={{ opacity: 0.9, boxShadow: `inset 0 0 0 3px ${flash}, 0 0 32px ${flash}` }}
                            animate={{ opacity: [0.9, 0.35, 0.9, 0.35, 0], boxShadow: `inset 0 0 0 3px ${flash}, 0 0 32px ${flash}` }}
                            transition={{ duration: 3.2, ease: "easeOut" }}
                            style={{ background: `linear-gradient(90deg, ${flash}40, transparent 70%)` }}
                            aria-hidden
                          />
                        )}
                        <div
                          className="absolute inset-y-0 left-0 transition-[width] duration-1000"
                          style={{ width: `${(Math.max(0, r.power) / top) * 100}%`, background: `linear-gradient(90deg, transparent, ${color}2e)` }}
                          aria-hidden
                        />
                        <div className="relative flex items-center gap-3 px-3 py-2.5 sm:gap-5 sm:px-5 sm:py-3">
                          <span className={`w-10 text-center font-display text-4xl sm:text-5xl ${lead ? "text-gold" : "text-steel/70"}`}>{r.rank}</span>
                          <span className="flex w-12 justify-center" aria-live="polite">
                            <AnimatePresence>
                              {mv && (
                                <motion.span
                                  key={mv.at}
                                  initial={{ opacity: 0, y: mv.by > 0 ? 18 : -18, scale: 0.6 }}
                                  animate={{ opacity: 1, y: 0, scale: [0.6, 1.35, 1] }}
                                  exit={{ opacity: 0, scale: 0.6 }}
                                  transition={{ duration: 0.6 }}
                                  className={`flex items-center gap-0.5 rounded-full px-2 py-0.5 font-display text-2xl ${mv.by > 0 ? "bg-reactor/20 text-reactor" : "bg-breach/20 text-breach"}`}
                                  aria-label={mv.by > 0 ? `up ${mv.by}` : `down ${-mv.by}`}
                                >
                                  {mv.by > 0 ? <Icon.Up size={18} /> : <Icon.Down size={18} />}
                                  {Math.abs(mv.by)}
                                </motion.span>
                              )}
                            </AnimatePresence>
                          </span>
                          <span className="relative">
                            {lead && (
                              <span className="absolute -top-4 left-1/2 -translate-x-1/2 text-gold drop-shadow-[0_0_8px_#F2B33D]" aria-hidden>
                                <Icon.Crown size={22} />
                              </span>
                            )}
                            <Emblem name={r.name} color={color} size={48} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-xl font-semibold text-white sm:text-2xl">{r.name}</span>
                            <span className="text-sm text-steel/60">
                              {r.solves} solved
                              {r.hintSpend > 0 && <span className="ml-3 text-breach">−{r.hintSpend} on hints</span>}
                            </span>
                          </span>
                          <span className="relative">
                            <AnimatePresence>
                              {gain && (
                                <motion.span
                                  key={gain.at}
                                  initial={{ opacity: 0, y: 10 }}
                                  animate={{ opacity: [0, 1, 1, 0], y: -34 }}
                                  transition={{ duration: 3, times: [0, 0.15, 0.7, 1] }}
                                  className={`pointer-events-none absolute right-0 top-0 font-display text-3xl ${gain.pts > 0 ? "text-reactor" : "text-breach"}`}
                                  aria-hidden
                                >
                                  {gain.pts > 0 ? `+${gain.pts}` : `−${-gain.pts}`}
                                </motion.span>
                              )}
                            </AnimatePresence>
                            <CountUp value={r.power} className="font-display text-4xl text-reactor sm:text-5xl" />
                          </span>
                        </div>
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </ol>
            )}
          </section>

          <aside className="plate p-4 sm:p-6" aria-label="Latest solves">
            <div className="mb-3 text-xs font-semibold uppercase tracking-[0.3em] text-steel/60">Latest solves</div>
            {latest.length === 0 ? (
              <p className="text-steel/60">{frozen ? "Hidden until the reveal." : "No solves yet."}</p>
            ) : (
              <ul className="grid gap-2">
                <AnimatePresence initial={false}>
                  {latest.map((x) => (
                    <motion.li
                      key={`${x.teamId}-${x.challengeId}`}
                      layout
                      initial={{ opacity: 0, x: 24 }}
                      animate={{ opacity: 1, x: 0 }}
                      className="rounded-md border border-white/5 bg-void/50 px-3 py-2"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate font-semibold" style={{ color: teamColor(x.teamId, view.teams) }}>
                          {teamName.get(x.teamId) ?? "A team"}
                        </span>
                        <span className="font-display text-2xl text-reactor">+{x.points}</span>
                      </div>
                      <div className="flex justify-between gap-2 text-xs text-steel/60">
                        <span className="truncate">{titles.get(x.challengeId) ?? "solved a challenge"}</span>
                        <span>{clockTime(x.at)}</span>
                      </div>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            )}
            {frozen && latest.length > 0 && <p className="mt-3 text-xs text-gold/80">Solves after {clockTime(s.freezeAt!)} stay secret until the reveal.</p>}
          </aside>
        </div>
      )}

      {view.me?.role === "admin" && <AdminControls frozen={s.freezeAt !== null} hidden={hidden} />}
    </div>
  );
}

/** How long a "moved up / down" badge and glow stay on a row. */
const MOVE_MS = 6000;
type Move = { by: number; at: number };
type Gain = { pts: number; at: number };

function StatusChip({ frozen, hidden, freezeAt, phase }: { frozen: boolean; hidden: boolean; freezeAt: number | null; phase: string }) {
  const base = "rounded-full border px-4 py-1.5 text-sm font-semibold uppercase tracking-[0.2em]";
  if (hidden) return <span className={`${base} border-white/20 text-steel`}>Hidden</span>;
  if (frozen) return <span className={`${base} border-gold/60 bg-gold/10 text-gold`}>Frozen at {clockTime(freezeAt!)}</span>;
  if (phase === "ended") return <span className={`${base} border-breach/60 bg-breach/10 text-breach`}>Final</span>;
  if (phase === "idle") return <span className={`${base} border-white/20 text-steel`}>Starting soon</span>;
  return (
    <span className={`${base} flex items-center gap-2 border-reactor/50 bg-reactor/10 text-reactor`}>
      <span className="h-2 w-2 animate-pulse rounded-full bg-reactor" /> Live
    </span>
  );
}

/** Only admins see this. Faint until hovered, so it stays out of the way on a projector. */
function AdminControls({ frozen, hidden }: { frozen: boolean; hidden: boolean }) {
  const { actions } = useBackend();
  const { run, busy } = useRun();
  const { confirm } = useUi();
  const [full, setFull] = useState(() => typeof document !== "undefined" && !!document.fullscreenElement);
  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  return (
    <div className="fixed bottom-3 left-1/2 z-40 flex -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-full border border-white/10 bg-void/90 px-3 py-2 opacity-30 backdrop-blur transition hover:opacity-100 focus-within:opacity-100">
      {frozen ? (
        <button className="btn-gold btn-sm" disabled={busy} onClick={() => run(() => actions.unfreezeScoreboard(), "Scoreboard unfrozen. Full reveal!")}>
          Unfreeze &amp; reveal
        </button>
      ) : (
        <button
          className="btn-gold btn-sm"
          disabled={busy}
          onClick={async () => {
            if (await confirm({ title: "Freeze the scoreboard now?", body: "Everyone, including this screen, stops seeing new points until you unfreeze. Teams can still solve." }))
              await run(() => actions.freezeScoreboard(), "Scoreboard frozen.");
          }}
        >
          Freeze scoreboard
        </button>
      )}
      <button className="btn-ghost btn-sm" disabled={busy} onClick={() => run(() => actions.setScoreboardVisible(hidden), hidden ? "Scoreboard visible." : "Scoreboard hidden.")}>
        {hidden ? "Show scoreboard" : "Hide scoreboard"}
      </button>
      <button
        className="btn-ghost btn-sm"
        onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => undefined)}
      >
        {full ? "Exit full screen" : "Full screen"}
      </button>
      <Link to="/admin" className="btn-ghost btn-sm">
        Admin
      </Link>
    </div>
  );
}
