export const FRAME_LABEL = {unknown:"Não informado",present:"Com armação",vta:"VTA · cliente vai trazer"} as const;
export type FrameState = keyof typeof FRAME_LABEL;
export const EXPRESS_MINUTES = [20,40,60] as const;
export type ExpressMinutes = typeof EXPRESS_MINUTES[number];
export type OrderOperations = {
 followup_reason?:string|null;followup_note?:string|null;
 frame_state?:FrameState|null; express_minutes?:number|null; express_started_at?:string|null; express_finished_at?:string|null;
 medical_review_required?:boolean|null; medical_review_approved_at?:string|null; medical_review_note?:string|null; assistance_kind?:string|null; assistance_origin_order_id?:string|null; assistance_reference?:string|null; assistance_original_number?:string|null;
 lens_arrived_at?:string|null; updated_at?:string;
};
export const MEDICAL_DRAWER_NOTE = "Encaminhado para a gaveta do vendedor para entrega.";

export const OPERATIONS_COLUMNS="id,followup_reason,followup_note,frame_state,express_minutes,express_started_at,express_finished_at,lens_arrived_at,updated_at,medical_review_required,medical_review_approved_at,medical_review_note,assistance_kind,assistance_origin_order_id,assistance_reference,assistance_original_number";
export function operationsError(frame:unknown,minutes:unknown){
 if(frame!=null && !Object.hasOwn(FRAME_LABEL,String(frame)))return "Informe a situação da armação.";
 if(minutes!=null && !EXPRESS_MINUTES.includes(minutes as ExpressMinutes))return "Escolha 20, 40 ou 60 minutos.";
 return null;
}
export function waitingForFrame(order:OrderOperations){return order.frame_state==="vta" && Boolean(order.lens_arrived_at);}
/** VTA com a lente na gaveta: só falta o cliente trazer a armação. Não entra em atraso nem em alerta. */
export function drawerWaitingFrame(order:{status?:string|null;frame_state?:string|null;lens_arrived_at?:string|null}){return order.status==="aguardando_lentes" && order.frame_state==="vta" && Boolean(order.lens_arrived_at);}
/** Atrasada de verdade: prazo vencido, aberta e não está aguardando a armação do cliente. */
export function isLateOrder(order:{status?:string|null;due_at?:string|null;frame_state?:string|null;lens_arrived_at?:string|null},now:Date=new Date()){
 if(!order.due_at||["pronto","entregue","cancelado"].includes(String(order.status)))return false;
 if(drawerWaitingFrame(order))return false;
 return new Date(order.due_at).getTime()<now.getTime();
}
export function expressClock(order:OrderOperations,now:Date){
 if(!order.express_minutes)return null;
 if(!order.express_started_at)return {label:`Expressa ${order.express_minutes} min · aguardando início`,tone:"waiting" as const,remaining:null};
 const end=new Date(order.express_finished_at||now).getTime();
 const remaining=order.express_minutes*60000-(end-new Date(order.express_started_at).getTime());
 const seconds=Math.ceil(Math.abs(remaining)/1000);const time=`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,"0")}`;
 return {remaining,tone:remaining<0?"late" as const:remaining<=5*60000?"soon" as const:"running" as const,label:order.express_finished_at?`Montagem ${remaining<0?"concluída com atraso":"concluída no tempo"}`:remaining<0?`Expressa · ${time} em atraso`:`Expressa · ${time} restantes`};
}
