import type { CSSProperties } from "react";
import type { OrderStatus } from "@/lib/domain/constants";

export const STAGE_COLOR: Record<OrderStatus,string> = {
 aguardando_lentes:"var(--stage-lentes)", aguardando_montagem:"var(--stage-lentes)",
 em_montagem:"var(--stage-montagem)", em_conferencia:"var(--stage-conferencia)",
 em_correcao:"var(--stage-correcao)", pronto:"var(--stage-pronto)",
 entregue:"var(--stage-pronto)", cancelado:"var(--muted)",
};
/** Ícones ilustrados das etapas (public/icones), iguais ao desenho aprovado e ao app da vendedora. */
export const STAGE_ICON: Record<OrderStatus,string> = {
 aguardando_lentes:"lentes", aguardando_montagem:"bancada", em_montagem:"bancada",
 em_correcao:"atencao", em_conferencia:"conferencia", pronto:"gaveta", entregue:"entregues", cancelado:"atencao",
};
export function StageIcon({status,size=28}:{status:OrderStatus;size?:number}) {
 // eslint-disable-next-line @next/next/no-img-element
 return <img src={`/icones/${STAGE_ICON[status]}.png`} alt="" aria-hidden="true" width={size} height={size} className="lg-stage-icon shrink-0 object-contain" draggable={false}/>;
}
export function stageStyle(status:OrderStatus): CSSProperties {return {"--lane":STAGE_COLOR[status]} as CSSProperties;}

export function StepTrack({done}:{done:number}) {
 const completed=Math.max(0,Math.min(5,done));
 return <div className="lg-step-track" role="img" aria-label={`${completed} etapas opcionais registradas`}>{Array.from({length:5},(_,i)=><span key={i} data-done={i<completed}/>)}</div>;
}
