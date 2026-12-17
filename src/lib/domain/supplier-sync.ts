export type SupplierAgent={provider?:"essilor-grown"|"zeiss";id:string;name:string;store_id:string;account_label:string;active:boolean;paused:boolean;phase:string;last_error_code:string|null;last_seen_at:string|null;blocked_until:string|null;auto_sync?:boolean;last_auto_at?:string|null};
export type SupplierSyncJob={id:string;order_id:string;batch_id:string;query_ref:string;status:string;error_code:string|null;completed_at:string|null};
export type SupplierSyncBatch={id:string;agent_id:string;created_at:string;jobs:SupplierSyncJob[]};
export type SupplierSyncData={available:boolean;error?:string;agents:SupplierAgent[];stores:{id:string;trade_name:string}[];batches:SupplierSyncBatch[]};
export const AGENT_PHASE:Record<string,string>={awaiting_pairing:"Aguardando vínculo",browser_open:"Disponível",working:"Consultando",needs_auth:"Login necessário",needs_review:"Conferir consulta",rate_limited:"Pausa do fornecedor",paused:"Pausado",revoked:"Acesso revogado"};
export const SYNC_JOB_LABEL:Record<string,string>={pending:"Na fila",running:"Consultando",success:"Atualizado",inconclusive:"Consulta não confirmada",failed:"Falha na consulta",skipped:"Serviço alterado · ignorado",cancelled:"Cancelado"};
export function syncProgress(jobs:SupplierSyncJob[]){const done=jobs.filter(j=>!["pending","running"].includes(j.status)).length;return {done,total:jobs.length,percent:jobs.length?Math.round(done/jobs.length*100):0,active:done<jobs.length};}
export function agentConnected(agent:SupplierAgent,now:number){return Boolean(agent.last_seen_at)&&now-Date.parse(agent.last_seen_at!)<120000;}
