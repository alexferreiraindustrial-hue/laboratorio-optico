"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { formatDateTime } from "@/lib/format";
import type { ActionResult } from "@/lib/types";
import { saveManagerAccess, setManagerAccessActive } from "@/server/manager-actions";
import { Button, Feedback, Field, Input, Panel } from "./ui";

export type ManagerAccessRow = { id: string; name: string; login: string; active: boolean; last_login_at: string | null };

function situation(row: ManagerAccessRow) {
  if (!row.active) return "Desativado";
  return row.last_login_at ? `Último acesso ${formatDateTime(row.last_login_at)}` : "Ainda não entrou";
}

/** Cadastro do login da gerente (só consulta). Salvar com um login existente troca a senha. */
export function ManagerAccess({ rows }: { rows: ManagerAccessRow[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function run(action: () => Promise<ActionResult>, done?: () => void) {
    start(async () => {
      setError(null);
      setMessage(null);
      try {
        const result = await action();
        if (!result.ok) return setError(result.message);
        setMessage(result.message ?? "Salvo.");
        done?.();
        router.refresh();
      } catch { setError("Não foi possível confirmar. Confira a conexão."); }
    });
  }

  return (
    <Panel className="mb-4 p-4">
      <details>
        <summary className="min-h-11 cursor-pointer py-2 font-semibold">Acesso da gerente</summary>
        <p className="mt-1 text-sm text-[var(--muted)]">Ela vê todas as vendedoras e a etapa de cada OS, sem alterar nada. Entrada em lab.oticahub.com/gerente/login</p>
        <ul className="mt-3 grid gap-2">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--line)] px-3 py-2 text-sm">
              <span className="min-w-0 flex-1"><b>{row.name}</b> · {row.login}<span className="block text-xs text-[var(--muted)]">{situation(row)}</span></span>
              <Button type="button" variant="secondary" disabled={pending} onClick={() => run(() => setManagerAccessActive(row.id, !row.active))}>{row.active ? "Desativar" : "Reativar"}</Button>
            </li>
          ))}
        </ul>
        <form className="mt-3 grid gap-3 sm:grid-cols-3" onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const data = new FormData(form);
          run(() => saveManagerAccess(data), () => form.reset());
        }}>
          <Field label="Nome"><Input name="name" required minLength={2} maxLength={80} autoComplete="off" /></Field>
          <Field label="Login"><Input name="login" required minLength={3} maxLength={40} autoComplete="off" autoCapitalize="none" /></Field>
          <Field label="Senha"><Input name="password" type="password" required minLength={8} maxLength={64} autoComplete="new-password" /></Field>
          <div className="sm:col-span-3"><Button type="submit" disabled={pending}>{pending ? "Salvando…" : "Salvar acesso"}</Button></div>
        </form>
        <p className="mb-2 mt-2 text-xs text-[var(--muted)]">Para trocar a senha, salve de novo com o mesmo login.</p>
        <Feedback error={error} message={message} />
      </details>
    </Panel>
  );
}
