import Link from "next/link";
import {birthdayAction} from "@/server/birthday-actions";
import {loadManagerRole} from "@/server/manager";
import {BirthdayList} from "@/components/birthday-list";
export const dynamic="force-dynamic";
export default async function Birthdays(){
 const role=await loadManagerRole();
 const mode=role?.marketing?"marketing":"manager";
 const data=await birthdayAction(mode);
 return <main className="mx-auto grid w-full max-w-4xl gap-4 px-4 py-6">
 <Link className="text-sm font-semibold text-[var(--link)]" href="/gerente/clientes">← Clientes</Link>
 {data?<BirthdayList initial={data} mode={mode} signature={role?.name}/>:<p>Acesso indisponível. <Link className="underline" href="/gerente/login">Entre de novo</Link> com a conta da gerente ou do marketing.</p>}
 </main>;
}