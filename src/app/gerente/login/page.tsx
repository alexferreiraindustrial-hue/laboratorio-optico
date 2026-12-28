"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { LensMark } from "@/components/lens";
import { Button, Feedback, Field, Input, Panel } from "@/components/ui";
import { managerSignIn } from "@/server/manager-actions";

export default function ManagerLoginPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-8">
      <LensMark size={44} />
      <h1 className="mt-4 text-3xl font-semibold leading-tight">Entrar no acompanhamento</h1>
      <p className="mt-2 text-sm text-[var(--muted)]">Gerente, marketing e vendedoras entram por aqui. Cada uma vai direto para a sua área.</p>
      <Panel className="mt-5 p-5">
        <form className="grid gap-4" onSubmit={(event) => {
          event.preventDefault();
          if (pending) return;
          const data = new FormData(event.currentTarget);
          setError(null);
          start(async () => {
            try {
              const result = await managerSignIn(data);
              if (!result.ok) return setError(result.message);
              router.replace(result.to);
            } catch { setError("Não foi possível entrar agora. Confira a conexão e tente novamente."); }
          });
        }}>
          <Field label="Login"><Input name="login" required maxLength={40} autoComplete="username" autoCapitalize="none" spellCheck={false} /></Field>
          <Field label="Senha"><Input name="password" type="password" required maxLength={64} autoComplete="current-password" /></Field>
          <Feedback error={error} />
          <Button type="submit" className="min-h-12 w-full" disabled={pending}>{pending ? "Entrando…" : "Entrar"}</Button>
        </form>
      </Panel>
      <p className="mt-4 text-sm text-[var(--muted)]">Esqueceu a senha? Peça ao laboratório. <Link href="/login" className="text-[var(--link)] underline">Sou da equipe</Link></p>
    </main>
  );
}
