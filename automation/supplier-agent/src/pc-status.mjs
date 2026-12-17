const PHASE={
 starting:['Abrindo…','info'],waiting_jobs:['Funcionando · aguardando a próxima rodada','ok'],working:['Consultando um pedido…','ok'],found:['Funcionando','ok'],
 needs_auth:['FAÇA O LOGIN na aba deste fornecedor','bad'],paused:['Pausado no Lab Gold','warn'],needs_review:['Funcionando · um pedido não foi localizado','ok'],
 rate_limited:['O fornecedor pediu uma pausa','warn'],awaiting_pairing:['Falta vincular este robô no Lab Gold','bad'],
 connection_unavailable:['Sem conexão com o Lab Gold · tentando de novo','warn'],browser_closed:['Aba fechada · reabrindo','warn'],manual_login:['Em uso manual','warn'],
};
const escape=value=>String(value).replace(/[&<>"]/g,char=>`&#${char.charCodeAt(0)};`);
export function statusPage(states){
 const items=states.map(({name,phase,last_lookup})=>{
  const [label,tone]=PHASE[phase]??['Conferir','warn'];
  const last=last_lookup?`Última consulta: ${new Date(last_lookup).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'})}`:'Nenhuma consulta desde que abriu';
  return `<li class="${tone}"><b>${escape(name)}</b><strong>${escape(label)}</strong><small>${escape(last)}</small></li>`;
 }).join('');
 return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Robô Lab Gold</title><style>body{font:18px/1.5 "Segoe UI",sans-serif;margin:0;padding:40px;background:#f6f3ec;color:#222}main{max-width:720px;margin:auto}ul{list-style:none;padding:0;display:grid;gap:14px}li{display:grid;padding:18px 22px;background:#fff;border-radius:12px;border-left:8px solid #888}li.ok{border-color:#2e7d4f}li.warn{border-color:#c98a12}li.bad{border-color:#b3261e}li.bad strong{color:#b3261e}small{color:#555}</style><main><h1>Robô Lab Gold</h1><p>Deixe esta janela aberta. Pode minimizar.</p><ul>${items}</ul><p>Quando pedir login, clique na aba do fornecedor e entre na conta. O robô continua sozinho. Não use essas abas para outras consultas.</p></main></html>`;
}
