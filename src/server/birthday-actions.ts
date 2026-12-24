"use server";
import { createClient } from "@/lib/supabase/server";
import { sellerSession } from "./seller-session";
import { managerToken } from "./manager";
import { outreachIpHash } from "./outreach";
import { requireProfile } from "./session";
import type { BirthdayInput } from "@/lib/domain/birthdays";

export type BirthdayMode = "seller"|"manager"|"admin";
export type BirthdayBoard = {
 paused?:boolean;team?:{id:string;name:string;paused:boolean;resume:string|null;pending:number}[]|null;
 today:string; seller:string|null;
 months:{month:number;total:number;stamp:string}[]|null;
 rows:{code:string;date:string;name:string;owner:string|null;mine:boolean;sent:string|null;available:boolean;phone:string|null}[];
};
export async function birthdayAction(mode:BirthdayMode, action="read", code="", date:string|null=null, rows:BirthdayInput[]|null=null):Promise<BirthdayBoard|null>{
 let token:string|null=null;
 if(mode==="seller"){
  const session=await sellerSession();
  if(session.error||!["read","take","release","sent"].includes(action))return null;
  token=session.token;
 } else if(mode==="manager"){
  token=await managerToken();
  if(!token)return null;
 } else if(mode!=="admin"||(await requireProfile()).role!=="admin")return null;
 const db=await createClient();
 const {data,error}=await db.rpc("birthday_board",{p_mode:mode,p_token:token,p_ip:await outreachIpHash(),p_action:action,p_code:code,p_date:date,p_rows:rows});
 return error?null:data as BirthdayBoard;
}