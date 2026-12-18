"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { parseSearch } from "@/lib/domain/supplier-history";
import { searchHistory } from "@/server/supplier-history";

/** Busca da bancada: avisa quando há pedidos antigos (Grown e Zeiss) com esse número ou cliente. */
export function HistoryQuickHint({ query }: { query: string }) {
  const [found, setFound] = useState<{ q: string; count: number } | null>(null);
  const q = query.trim();
  const valid = Boolean(parseSearch(q));
  useEffect(() => {
    if (!valid) return;
    let alive = true;
    const timer = setTimeout(() => {
      searchHistory(q).then((result) => { if (alive) setFound({ q, count: result.rows.length }); }).catch(() => {});
    }, 450);
    return () => { alive = false; clearTimeout(timer); };
  }, [q, valid]);
  if (!valid || !found || found.q !== q || !found.count) return null;
  return (
    <Link href={`/assistencia/historico?q=${encodeURIComponent(q)}`} className="block py-1 text-[12.5px] font-semibold text-[var(--link)] hover:underline">
      {found.count >= 40 ? "40 ou mais pedidos antigos" : `${found.count} pedido${found.count > 1 ? "s" : ""} antigo${found.count > 1 ? "s" : ""}`} (Grown e Zeiss) para “{q}” →
    </Link>
  );
}
