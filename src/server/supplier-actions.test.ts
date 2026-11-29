import {beforeEach,it,expect,vi} from "vitest";
const mocks=vi.hoisted(()=>({rpc:vi.fn(),session:vi.fn(),revalidate:vi.fn()}));
vi.mock("./session",()=>({requireProfile:mocks.session}));
vi.mock("next/cache",()=>({revalidatePath:mocks.revalidate}));
import {importSupplierReport} from "./supplier-actions";
const orderId="00000000-0000-4000-8000-000000000001";
const report=()=>({source:{origin:"https://grownopticalpedidos.essilorluxottica.com",path:"/consulta"},requested_order:"123456",collected_at:"2026-11-20T12:00:00Z",financial_data_included:false,identity:{"ordem de compra":"123456",cliente:"Loja Fictícia"}});
const input=()=>({orderId,queryRef:"123456",account:"Loja Fictícia",json:JSON.stringify(report()),confirmed:true});
beforeEach(()=>{vi.clearAllMocks();mocks.session.mockResolvedValue({role:"admin",supabase:{rpc:mocks.rpc}});mocks.rpc.mockResolvedValue({data:"snapshot-id",error:null});});
it("não permite importação sem confirmação nem a perfis de consulta",async()=>{
 expect((await importSupplierReport({...input(),confirmed:false})).ok).toBe(false);expect(mocks.rpc).not.toHaveBeenCalled();
 mocks.session.mockResolvedValue({role:"consulta",supabase:{rpc:mocks.rpc}});
 expect((await importSupplierReport(input())).ok).toBe(false);expect(mocks.rpc).not.toHaveBeenCalled();
});
it("rejeita JSON de outra OS, conta ou origem antes de chamar o banco",async()=>{
 for(const data of [{...report(),labgold_order_id:"00000000-0000-4000-8000-000000000002"},{...report(),identity:{...report().identity,cliente:"Outra loja"}},{...report(),source:{origin:"https://outro.example",path:"/consulta"}}])expect((await importSupplierReport({...input(),json:JSON.stringify(data)})).ok).toBe(false);
 expect(mocks.rpc).not.toHaveBeenCalled();
});
it("chama somente a recepção de snapshot, descartando propriedades não aprovadas",async()=>{
 expect((await importSupplierReport({...input(),json:JSON.stringify({...report(),price:"10,00",solicitante:"Privado"})})).ok).toBe(true);
 expect(mocks.rpc).toHaveBeenCalledOnce();expect(mocks.rpc.mock.calls[0][0]).toBe("receive_supplier_snapshot");
 expect(mocks.rpc.mock.calls[0][1]).toMatchObject({p_order_id:orderId,p_data:{query_ref:"123456",provider:"essilor-grown"}});
 expect(JSON.stringify(mocks.rpc.mock.calls[0][1])).not.toMatch(/Privado|10,00/);
});
it("informa migração ausente sem perder a sessão ou modificar a OS",async()=>{
 mocks.rpc.mockResolvedValue({data:null,error:{code:"PGRST202",message:"internal"}});
 expect(await importSupplierReport(input())).toEqual({ok:false,message:"A estrutura da integração ainda precisa ser ativada."});
 expect(mocks.revalidate).not.toHaveBeenCalled();
});
