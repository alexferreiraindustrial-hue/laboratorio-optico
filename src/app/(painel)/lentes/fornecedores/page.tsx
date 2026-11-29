import Link from "next/link";
import {SupplierPreparation} from "@/components/supplier-preparation";
import {PageHeading} from "@/components/shell";
import {Button} from "@/components/ui";
import {loadLensQueue} from "@/server/flow";
import {requireProfile} from "@/server/session";

export default async function SupplierOrdersPage(){
  const {role}=await requireProfile();
  const {rows,error}=await loadLensQueue();
  return <div className="grid gap-5"><PageHeading title="Pedidos por laboratório" description="Prepare a consulta externa sem alterar a fila de montagem ou o laboratório cadastrado."><Button asChild variant="secondary"><Link href="/lentes">Voltar para lentes</Link></Button></PageHeading>{error?<p role="alert" className="text-sm text-[var(--danger)]">Não foi possível carregar os pedidos. Tente novamente.</p>:<><SupplierPreparation rows={rows} canPrepare={["admin","gestor","montador"].includes(role)}/>{rows.length>=500&&<p className="text-sm text-[var(--warning)]">Exibindo até 500 OS, por prazo mais próximo. A lista de consultas contém somente os pedidos carregados.</p>}</>}</div>;
}
