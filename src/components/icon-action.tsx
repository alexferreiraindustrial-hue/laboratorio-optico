import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

/**
 * Botão de atalho com ícone (estilo do app da vendedora).
 * `image` usa um ícone ilustrado de public/icones; `icon` usa um ícone de linha dentro de uma moeda dourada.
 */
export function ActionIcon({ image, icon: Icon }: { image?: string; icon?: LucideIcon }) {
  return (
    <span className="lg-action-icon" aria-hidden="true">
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/icones/${image}.png`} alt="" width={34} height={34} draggable={false} />
      ) : Icon ? (
        <span className="lg-action-coin"><Icon size={18} strokeWidth={2} /></span>
      ) : null}
    </span>
  );
}

type Common = { image?: string; icon?: LucideIcon; children: ReactNode };

export function IconLink({ href, image, icon, children }: Common & { href: string }) {
  return (
    <Link href={href} className="lg-action">
      <ActionIcon image={image} icon={icon} />
      <span>{children}</span>
    </Link>
  );
}

export function IconButton({ image, icon, children, className, ...props }: Common & ComponentProps<"button">) {
  return (
    <button type="button" className={`lg-action ${className ?? ""}`} {...props}>
      <ActionIcon image={image} icon={icon} />
      <span>{children}</span>
    </button>
  );
}
