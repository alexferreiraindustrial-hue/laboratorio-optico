import {MIN_LOOKUP_INTERVAL_MS} from './worker-policy.mjs';
const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
const zone='America/Sao_Paulo';
export function parseDispatch(id,reference,manifest,date,days){
 const iso=date.trim().split('/').reverse().join('-');
 if(!days.includes(iso)||!/^\d{1,25}$/.test(id)||!/^\d{1,25}$/.test(manifest.trim())||reference.length>80)throw Error('dispatch_fields');
 return {ship_day:iso,manifest:manifest.trim(),supplier_id:id,reference:reference.trim()};
}
export async function scanDispatch(page,provider,control,manual){
 const now=Date.now();
 const days=[1,0].map(offset=>new Intl.DateTimeFormat('en-CA',{timeZone:zone}).format(now-offset*86400000));
 const origin=new URL(provider.url).origin;
 let restricted=false;
 const watch=r=>{if(r.status()===429&&new URL(r.url()).origin===origin)restricted=true};
 page.on('response',watch);
 const check=async path=>{
   const u=new URL(page.url());
   if(manual()||restricted||u.origin!==origin||u.pathname!==path||!await page.getByText(/Loja:\s*15301\s*-\s*GOLD FINGER - CRUZEIRO/i).first().isVisible())throw Error('dispatch_context');
 };
 const at=s=>page.locator(s), options={timeout:8000};
 try{
   if(manual())return;
   await page.goto(provider.url,{waitUntil:'domcontentloaded',timeout:30000});
   await check('/consulta');
   if(!await at('#data1').isVisible()) await page.getByText('Filtros adicionais',{exact:true}).click(options);
   await page.getByText('Data de emissão',{exact:true}).filter({visible:true}).click(options);
   await page.getByText('Data de expedição',{exact:true}).filter({visible:true}).click(options);
   for(const [i,day] of days.entries()){
     const field=at('#data'+(i+1)), br=day.split('-').reverse().join('/');
     await field.press('Control+a',options);
     await field.pressSequentially(br.replaceAll('/',''),options);
     await field.press('Tab',options);
     if(await field.inputValue()!==br)throw Error('dispatch_date');
   }
   const shop=at('#lojas_chosen input');
   await shop.pressSequentially('cruzeiro',options);
   await at('#lojas_chosen .active-result').filter({hasText:/15301.*CRUZEIRO/i}).click(options);
   if(!await at('#lojas').evaluate(e=>e.selectedOptions.length===1&&/^15301.*CRUZEIRO/i.test(e.selectedOptions[0].text))||
      !await at('#Data3').evaluate(e=>e.selectedOptions[0]?.text.trim()==='Data de expedição'))throw Error('dispatch_filters');
   await check('/consulta');
   await wait(MIN_LOOKUP_INTERVAL_MS);
   await check('/consulta');
   await at('#btn_consulta').click(options);
   await page.waitForURL(origin+'/resultado*',{timeout:25000});
   await check('/resultado');
   const cards=at('body');
   await cards.getByText(/ID do Pedido/i).first().waitFor(options);
   const ids=await cards.evaluate(e=>Array.from(e.querySelectorAll('[id]')).filter(n=>/^\d+$/.test(n.id)&&/ID do Pedido/i.test(n.innerText)).map(n=>n.id));
   if(!ids.length||ids.length>100||new Set(ids).size!==ids.length)throw Error('dispatch_list');
   for(const id of ids){
     await wait(MIN_LOOKUP_INTERVAL_MS);
     await check('/resultado');
     const card=at('[id="'+id+'"]');
     const text=await card.innerText(options);
     if(!/GOLD FINGER\s*-\s*CRUZEIRO/i.test(text)||!text.includes(id))throw Error('dispatch_store');
     const ref=await card.evaluate(e=>Array.from(e.querySelectorAll('p.SmallTxt')).find(p=>/Ordem de Compra/i.test(p.textContent))?.nextElementSibling?.textContent?.trim()??'');
     const button=card.getByText(id,{exact:true});
     await button.click(options);
     const detail=at('#collapse'+id);
     try{
       await detail.locator('[id=Romaneio]').waitFor({timeout:15000});
       await check('/resultado');
       if(!await detail.evaluate((e,id)=>e.id==='collapse'+id,id))throw Error('dispatch_identity');
       const row=parseDispatch(id,ref,await detail.locator('[id=Romaneio]').inputValue(options),await detail.locator('[id=DataSaida]').inputValue(options),days);
       await control({action:'dispatch',rows:[row]});
     }catch(error){
       if(restricted||manual()||error.status||error.message==='dispatch_context')throw error;
       console.log('DISPATCH_ITEM_UNCONFIRMED');
     }finally{
       if(!manual()&&!restricted&&await detail.isVisible())await button.click(options);
     }
   }
 }finally{page.off('response',watch)}
}
