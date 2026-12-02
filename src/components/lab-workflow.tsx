import { ArrowUpRight, Glasses, PackageCheck, Plus, Settings2 } from "lucide-react";
import Link from "next/link";
import styles from "./lab-workflow.module.css";

const icons = { launch: Plus, lenses: Glasses, bench: Settings2, delivery: PackageCheck };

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
        const Icon = icons[kind];
        return (
          <Link key={kind} href={href} className={styles.card}>
            <span className={styles.medallion} data-kind={kind} aria-hidden="true">
              <Icon size={27} strokeWidth={1.55} />
              {kind === "bench" && <Glasses size={15} strokeWidth={1.75} className={styles.benchGlasses} />}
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
