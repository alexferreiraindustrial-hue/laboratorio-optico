/** Metadata only: never reads input values, credentials, cookies or tokens. */
export async function authenticationFields(page) {
  return page.locator('input[type="password"],input[autocomplete="one-time-code"]').evaluateAll(fields => {
    function exposed(field) {
      for (let node=field;node;node=node.parentElement) {
        const style=getComputedStyle(node);
        if(style.display==='none'||style.visibility==='hidden'||style.visibility==='collapse'||Number(style.opacity)===0)return false;
      }
      const rect=field.getBoundingClientRect();
      const left=Math.max(0,rect.left),top=Math.max(0,rect.top);
      const right=Math.min(innerWidth,rect.right),bottom=Math.min(innerHeight,rect.bottom);
      if(right-left<1||bottom-top<1)return false;
      const hit=document.elementFromPoint((left+right)/2,(top+bottom)/2);
      return hit===field||field.contains(hit);
    }
    return {candidates:fields.length,exposed:fields.filter(exposed).length};
  });
}
export async function activeSupplierPage(context,provider){
  const pages=context.pages().filter(page=>!page.isClosed());
  const matching=pages.filter(page=>{try{return new URL(page.url()).origin===new URL(provider.url).origin;}catch{return false;}});
  for(const page of [...matching].reverse()){
    if(await page.evaluate(()=>document.visibilityState==='visible').catch(()=>false))return page;
  }
  return matching.at(-1)??pages.at(-1);
}
