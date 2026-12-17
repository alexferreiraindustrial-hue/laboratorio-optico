import Link from "next/link";

export type StageTile = { label: string; icon: string; href: string; count: number; late?: number; note?: string };

/** Blocos dourados com o desenho de cada etapa: um número por etapa, e toque para abrir a lista. */
export function StageTiles({ tiles, active }: { tiles: StageTile[]; active?: string }) {
  return (
    <nav aria-label="Serviços por etapa" className="lg-follow-tiles lg-stage-tiles">
      {tiles.map((tile) => (
        <Link key={tile.label} href={tile.href} className="lg-follow-tile" aria-current={active === tile.href ? "true" : undefined}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/icones/${tile.icon}.png`} alt="" width={52} height={52} draggable={false} />
          <strong className="tabular">{tile.count}</strong>
          <span>{tile.label}</span>
          {tile.late ? <small data-alert="">{tile.late} {tile.late === 1 ? "atrasada" : "atrasadas"}</small> : tile.note ? <small>{tile.note}</small> : null}
        </Link>
      ))}
    </nav>
  );
}
