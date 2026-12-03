import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import styles from "./lab-workflow.module.css";

// Ícones ilustrados em public/icones (mesmo desenho do app da vendedora).
const icons = { launch: "receita", lenses: "lentes", bench: "bancada", delivery: "entregues" } as const;

export type LabShortcut = {
  kind: keyof typeof icons;
  href: string;
  title: string;
  detail?: string;
  count?: string;
  alert?: string;
};

export function LabWorkflow({ shortcuts }: { shortcuts: LabShortcut[] }) {
  return (
    <nav aria-label="Etapas do laboratório" className={styles.shortcuts}>
      {shortcuts.map(({ kind, href, title, detail, count, alert }) => {
        return (
          <Link key={kind} href={href} className={styles.card}>
            <span className={styles.medallion} data-kind={kind} aria-hidden="true">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/icones/${icons[kind]}.png`} alt="" width={56} height={56} draggable={false} />
            </span>
            <span className={styles.copy}>
              <span className={styles.title}>{title}</span>
              {count && <span className={styles.count}>{count}</span>}
              {detail && <span className={styles.detail}>{detail}</span>}
              {alert && <span className={styles.alert}>{alert}</span>}
            </span>
            <ArrowUpRight size={16} className={styles.arrow} aria-hidden="true" />
          </Link>
        );
      })}
    </nav>
  );
}
