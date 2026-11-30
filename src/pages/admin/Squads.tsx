import { useRef, useState, type FormEvent } from "react";
import { Emblem } from "../../components/Art";
import { copyText, downloadText, Modal } from "../../components/Bits";
import { Icon } from "../../components/Icons";
import { teamColor } from "../../core/logic";
import type { Credential, ViewTeam } from "../../core/types";
import { useBackend } from "../../hooks/store";
import { useRun, useUi } from "../../hooks/ui";
import { AdminTitle } from "./CommandApp";
import { CredentialsModal } from "./Credentials";

export function Teams() {
  const { view, actions } = useBackend();
  const size = view.settings.teamSize;
  const [name, setName] = useState("");
  const [members, setMembers] = useState<string[]>(() => Array(size).fill(""));
  const [creds, setCreds] = useState<Credential[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { run, busy } = useRun();
  const { toast } = useUi();

  const create = async (e: FormEvent) => {
    e.preventDefault();
    const r = await run(() => actions.createTeam(name, members), `Team ${name} created.`);
    if (r) {
      setCreds(r.credentials);
      setName("");
      setMembers(Array(size).fill(""));
    }
  };

  const importCsv = async (file: File) => {
    const r = await run(() => file.text().then((t) => actions.importTeams(t)));
    if (r) {
      if (r.errors.length) toast("error", r.errors.map((e) => `Row ${e.row}: ${e.message}`).join("\n"), "Some rows were skipped");
      if (r.credentials.length) {
        toast("success", `Imported ${r.credentials.length} members.`);
        setCreds(r.credentials);
      }
    }
  };

  return (
    <div>
      <AdminTitle
        sub={`Up to ${size} members per team. Each member gets their own login.`}
        right={
          <div className="flex gap-2">
            <button className="btn-ghost btn-sm" onClick={() => downloadText("squads-template.csv", "team,member1,member2,member3\nIron Meridian,Ada Lovelace,Grace Hopper,Alan Turing\n", "text/csv")}>
              Download template
            </button>
            <button className="btn-ghost btn-sm" onClick={() => fileRef.current?.click()} disabled={busy}>
              Import CSV
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importCsv(f);
                e.target.value = "";
              }}
            />
          </div>
        }
      >
        Teams &amp; members
      </AdminTitle>

      <form onSubmit={create} className="plate mb-6 grid gap-3 p-5">
        <h2 className="h-display text-2xl">Create a team</h2>
        <div>
          <label className="label" htmlFor="sq-name">
            Team name
          </label>
          <input id="sq-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {Array.from({ length: size }).map((_, i) => (
            <div key={i}>
              <label className="label" htmlFor={`m-${i}`}>
                Member {i + 1}
              </label>
              <input id={`m-${i}`} className="input" value={members[i] ?? ""} onChange={(e) => setMembers(Array.from({ length: size }, (_, j) => (j === i ? e.target.value : members[j] ?? "")))} maxLength={60} />
            </div>
          ))}
        </div>
        <button className="btn-primary w-fit" disabled={busy || !name.trim() || !members.some((m) => m.trim())}>
          Create team
        </button>
      </form>

      <div className="grid gap-4 lg:grid-cols-2">
        {view.teams.map((t) => (
          <SquadCard key={t.id} t={t} onCreds={setCreds} />
        ))}
      </div>
      {!view.teams.length && <p className="text-steel/60">No teams yet.</p>}

      <CredentialsModal creds={creds} onClose={() => setCreds(null)} />
    </div>
  );
}

function SquadCard({ t, onCreds }: { t: ViewTeam; onCreds: (c: Credential[]) => void }) {
  const { view, actions } = useBackend();
  const { run, busy } = useRun();
  const { confirm } = useUi();
  const [rename, setRename] = useState<string | null>(null);
  const [newMember, setNewMember] = useState("");
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const [resetFor, setResetFor] = useState<{ id: string; name: string } | null>(null);
  const [customPw, setCustomPw] = useState("");
  const { toast } = useUi();
  const users = view.users ?? [];
  return (
    <section className="plate p-4" data-testid="squad-card">
      <div className="flex items-center gap-3">
        <Emblem name={t.name} color={teamColor(t.id, view.teams)} size={44} />
        {rename === null ? (
          <h3 className="h-display flex flex-1 items-center gap-2 truncate text-2xl">
            <span className="truncate">{t.name}</span>
            {t.disqualified && <span className="chip shrink-0 border-breach/60 font-sans text-xs text-breach">Disqualified</span>}
          </h3>
        ) : (
          <form
            className="flex flex-1 gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await run(() => actions.renameTeam(t.id, rename), "Team renamed.")) setRename(null);
            }}
          >
            <input className="input" aria-label="New team name" value={rename} onChange={(e) => setRename(e.target.value)} autoFocus />
            <button className="btn-primary btn-sm" disabled={busy}>
              Save
            </button>
          </form>
        )}
        {rename === null && (
          <button className="btn-ghost btn-sm" onClick={() => setRename(t.name)}>
            Rename
          </button>
        )}
        <button
          className={t.disqualified ? "btn-ghost btn-sm" : "btn-ghost btn-sm text-gold"}
          disabled={busy}
          onClick={async () => {
            if (t.disqualified) {
              if (await confirm({ title: `Reinstate ${t.name}?`, body: "They can submit flags and open hints again, and return to the scoreboard with all their points.", confirmLabel: "Reinstate" }))
                await run(() => actions.setDisqualified(t.id, false), `${t.name} reinstated.`);
            } else if (
              await confirm({
                title: `Disqualify ${t.name}?`,
                body: "They can still log in, but can't submit flags or open hints, and they're removed from the scoreboard. Their data is kept, so you can reinstate them later.",
                danger: true,
                confirmLabel: "Disqualify",
              })
            )
              await run(() => actions.setDisqualified(t.id, true), `${t.name} disqualified.`);
          }}
        >
          {t.disqualified ? "Reinstate" : "Disqualify"}
        </button>
        <button
          className="btn-ghost btn-sm text-breach"
          aria-label={`Delete ${t.name}`}
          onClick={async () => {
            if (await confirm({ title: `Delete ${t.name}?`, body: "Removes the team, its members, solves and hint spending. This can't be undone.", danger: true, confirmLabel: "Delete team" }))
              await run(() => actions.deleteTeam(t.id), "Team deleted.");
          }}
        >
          <Icon.Trash /> Delete team
        </button>
      </div>
      <ul className="mt-3 grid gap-1.5">
        {t.members.map((m) => {
          const u = users.find((x) => x.id === m.id);
          return (
            <li key={m.id} className="flex flex-wrap items-center gap-2 rounded bg-void/40 px-3 py-2 text-sm">
              <span className="flex-1 text-white">{m.displayName}</span>
              <code className="text-steel/70">{m.username}</code>
              {u?.tempPassword ? (
                <span className="flex items-center gap-1">
                  <span className="chip border-gold/40 text-gold">temp password</span>
                  <code className="rounded bg-void/70 px-2 py-0.5 font-mono text-gold" data-testid="temp-password">
                    {shown[m.id] ? u.tempPassword : "••••••••"}
                  </code>
                  <button className="btn-ghost btn-sm" onClick={() => setShown((x) => ({ ...x, [m.id]: !x[m.id] }))} aria-label={`${shown[m.id] ? "Hide" : "Show"} ${m.displayName}'s password`}>
                    {shown[m.id] ? "Hide" : "Show"}
                  </button>
                  <button
                    className="btn-ghost btn-sm"
                    aria-label={`Copy ${m.displayName}'s password`}
                    onClick={async () => {
                      await copyText(u.tempPassword!);
                      toast("success", "Password copied.");
                    }}
                  >
                    <Icon.Copy size={14} />
                  </button>
                </span>
              ) : (
                <span className="chip border-reactor/30 text-reactor/80" title="They chose their own password, so it can't be shown. Reset it if they forget it.">
                  own password
                </span>
              )}
              <button
                className="btn-ghost btn-sm"
                disabled={busy}
                onClick={() => {
                  setCustomPw("");
                  setResetFor({ id: m.id, name: m.displayName });
                }}
              >
                Reset password
              </button>
              <button
                className="btn-ghost btn-sm"
                aria-label={`Remove ${m.displayName}`}
                disabled={busy}
                onClick={async () => {
                  if (await confirm({ title: `Remove ${m.displayName}?`, body: "Their solves stay with the team.", danger: true, confirmLabel: "Remove" })) await run(() => actions.removeMember(m.id), "Member removed.");
                }}
              >
                <Icon.X size={14} />
              </button>
            </li>
          );
        })}
      </ul>
      {t.members.length < view.settings.teamSize && (
        <form
          className="mt-2 flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const c = await run(() => actions.addMember(t.id, newMember), "Member added.");
            if (c) {
              setNewMember("");
              onCreds([c]);
            }
          }}
        >
          <input className="input" placeholder="New member name" aria-label={`Add member to ${t.name}`} value={newMember} onChange={(e) => setNewMember(e.target.value)} />
          <button className="btn-ghost btn-sm" disabled={busy || !newMember.trim()}>
            <Icon.Plus /> Add
          </button>
        </form>
      )}
      <Modal open={!!resetFor} onClose={() => setResetFor(null)} title={<h2 className="h-display text-3xl">Reset {resetFor?.name}'s password</h2>}>
        {resetFor && (
          <form
            className="grid gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const c = await run(() => actions.resetPassword(resetFor.id, customPw.trim() || undefined), "Password reset.");
              if (c) {
                setResetFor(null);
                setShown((x) => ({ ...x, [resetFor.id]: true }));
                onCreds([c]);
              }
            }}
          >
            <p className="text-sm text-steel/80">
              They're logged out everywhere and must choose their own password next time they log in (if that's switched on in Settings). The new
              password stays viewable here until they change it.
            </p>
            <label className="label" htmlFor="reset-pw">
              New password (leave empty for a random one)
            </label>
            <input id="reset-pw" className="input font-mono" autoComplete="off" placeholder="Random" value={customPw} onChange={(e) => setCustomPw(e.target.value)} />
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-ghost" onClick={() => setResetFor(null)}>
                Cancel
              </button>
              <button className="btn-primary" disabled={busy || (customPw.trim().length > 0 && customPw.trim().length < 6)}>
                Reset password
              </button>
            </div>
          </form>
        )}
      </Modal>
    </section>
  );
}
