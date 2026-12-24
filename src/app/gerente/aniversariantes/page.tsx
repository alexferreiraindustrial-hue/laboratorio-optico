import Link from "next/link";
import {birthdayAction} from "@/server/birthday-actions";
import {BirthdayList} from "@/components/birthday-list";
export const dynamic="force-dynamic";
export default async function Birthdays(){
 const data=await birthdayAction("manager");
 return <main className="mx-auto grid w-full max-w-4xl gap-4 px-4 py-6">
 <Link className="text-sm font-semibold text-[var(--link)]" href="/gerente/clientes">← Clientes</Link>
 {data?<BirthdayList initial={data} mode="manager"/>:<p>Acesso indisponível. Entre com sua conta autorizada de gerente da Vanessa.</p>}
 </main>;
}