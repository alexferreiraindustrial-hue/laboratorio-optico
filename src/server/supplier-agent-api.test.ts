import {beforeEach,it,expect,vi} from "vitest";
import type {SupabaseClient} from "@supabase/supabase-js";
import {supplierAgentResponse} from "./supplier-agent-api";
const rpc=vi.fn();const client={rpc} as unknown as SupabaseClient;
const token="a".repeat(64),job="00000000-0000-4000-8000-000000000001",lease="00000000-0000-4000-8000-000000000002";
const report=()=>({source:{origin:"https://grownopticalpedidos.essilorluxottica.com",path:"/consulta"},requested_order:"123456",collected_at:new Date().toISOString(),financial_data_included:false,identity:{"ordem de compra":"123456",cliente:"Loja fictícia"}});
function request(input:unknown,authorization=`Bearer ${token}`){return new Request("https://lab.oticahub.com/api/supplier-agent/control",{method:"POST",headers:{"content-type":"application/json",authorization},body:JSON.stringify(input)});}
beforeEach(()=>{vi.clearAllMocks();rpc.mockImplementation(async(name:string)=>({data:name==="supplier_job_context"?{order_id:job,query_ref:"123456",account:"Loja fictícia",completed:false}:{job:null},error:null}));});
it("rejeita requisições sem chave, tipo inválido e corpo grande antes do banco",async()=>{
 expect((await supplierAgentResponse(request({action:"claim"},""),client)).status).toBe(401);
 expect((await supplierAgentResponse(request({action:"unknown"}),client)).status).toBe(400);
 expect((await supplierAgentResponse(request({action:"claim",oversized:"x".repeat(300001)}),client)).status).toBe(400);
 expect(rpc).not.toHaveBeenCalled();
});
it("consulta somente a fila por token e nunca devolve a chave",async()=>{
 const response=await supplierAgentResponse(request({action:"claim"}),client);expect(response.status).toBe(200);expect(response.headers.get("cache-control")).toBe("no-store");
 expect(rpc).toHaveBeenCalledWith("claim_supplier_job",{p_token:token});expect(JSON.stringify(await response.json())).not.toContain(token);
});
it("normaliza os dados e descarta propriedades não aprovadas antes de finalizar",async()=>{
 await supplierAgentResponse(request({action:"result",job_id:job,lease_id:lease,outcome:"found",report:{...report(),price:"10,00",solicitante:"privado"}}),client);
 expect(rpc.mock.calls[1][0]).toBe("finish_supplier_job");const args=rpc.mock.calls[1][1];expect(args).toMatchObject({p_outcome:"found",p_data:{query_ref:"123456",account:"Loja fictícia"}});expect(JSON.stringify(args)).not.toMatch(/10,00|privado|solicitante/);
});
it("marca conteúdo financeiro ou conta divergente como inconclusivo sem persistir o relatório",async()=>{
 for(const data of [{...report(),logistics:[{label:"Observação",source_id:"Obs",value:"Preço: R$ 10,00"}]},{...report(),identity:{...report().identity,cliente:"Outra loja"}}]){
  rpc.mockClear();const response=await supplierAgentResponse(request({action:"result",job_id:job,lease_id:lease,outcome:"found",report:data}),client);
  expect(response.status).toBe(200);expect(rpc.mock.calls[1][1]).toMatchObject({p_outcome:"inconclusive",p_data:null,p_error_code:"unsafe_payload"});
 }
});
it("confirma resultado já recebido sem gravar ou consultar novamente",async()=>{
 rpc.mockResolvedValue({data:{order_id:job,query_ref:"123456",account:"Loja fictícia",completed:true},error:null});
 const response=await supplierAgentResponse(request({action:"result",job_id:job,lease_id:lease,outcome:"found",report:report()}),client);
 expect(await response.json()).toEqual({ok:true,duplicate:true});expect(rpc).toHaveBeenCalledOnce();
});
it("não expõe exceções nem conteúdo bruto do banco",async()=>{
 rpc.mockResolvedValue({data:null,error:{message:"sensitive error content",code:"500"}});const response=await supplierAgentResponse(request({action:"claim"}),client);
 expect(response.status).toBe(409);expect(JSON.stringify(await response.json())).not.toContain("sensitive");
});
