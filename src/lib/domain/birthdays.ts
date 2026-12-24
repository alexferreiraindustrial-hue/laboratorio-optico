export type BirthdayInput={code:string;name:string;day:number;month:number;phone:string};
function mobile(value:string,ddd:string){
 let n=value.replace(/\D/g,"").replace(/^0+/,"");
 if(n.length===13&&n.startsWith("55"))n=n.slice(2);
 if(n.length===9)n=ddd.replace(/\D/g,"").replace(/^0+/,"")+n;
 return /^[1-9]\d9\d{8}$/.test(n)?"55"+n:"";
}
export function birthdays(rows:(string|number)[][]){
 const clean=(x:unknown)=>String(x??"").trim();
 const labels=rows.findIndex(r=>r.some(c=>/^nasc/i.test(clean(c)))&&r.some(c=>/^nome$/i.test(clean(c))));
 if(labels<0)throw Error("Use a planilha de aniversariantes com Nome e Nasc.");
 const header=rows[labels].map(x=>clean(x).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase());
 const data=new Map<string,BirthdayInput>();
 let day=0,month=0,shop="";
 for(const row of rows.slice(labels+1)){
  const field=(key:string)=>clean(row[header.indexOf(key)]);
  const code=field("codigo"),name=field("nome");
  if(field("loja"))shop=field("loja");
  if(field("nasc")){
   const raw=field("nasc"), match=raw.match(/^(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?$/);
   const dt=new Date((Number(raw)-25569)*86400000);
   day=match?Number(match[1]):dt.getUTCDate();
   month=match?Number(match[2]):dt.getUTCMonth()+1;
  }
  if(!code&&!name)continue;
  if(Number(shop)!==5)throw Error("Confira a coluna Loja. Esta área é da Loja 5.");
  if(!/^[a-z0-9-]{1,32}$/i.test(code)||!name||!month||!day||day>new Date(Date.UTC(2000,month,0)).getUTCDate()||month>12)throw Error("Há um cadastro com código, nome ou data inválida. Confira a planilha.");
  const phone=mobile(field("cel"),field("ddd"))||mobile(field("tel1"),field("ddd"));
  if(data.has(code)&&JSON.stringify(data.get(code))!==JSON.stringify({code,name,day,month,phone}))throw Error("Código repetido com informações diferentes.");
  data.set(code,{code,name,day,month,phone});
 }
 if(!data.size||new Set([...data.values()].map(x=>x.month)).size!==1)throw Error("Importe um mês por vez.");
 return [...data.values()];
}