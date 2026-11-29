import { chromium } from 'playwright';
import {authenticationFields} from './browser-guards.mjs';
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage({viewport:{width:1000,height:700}});
  await page.route('**/*',route=>route.abort());
  const cases=[
    ['<input type="password">',1],
    ['<input autocomplete="one-time-code">',1],
    ['<div style="display:none"><input type="password"></div><input aria-label="Ordem">',0],
    ['<div style="opacity:0"><input type="password"></div><input aria-label="Ordem">',0],
    ['<input type="password" style="position:absolute;left:-5000px">',0],
    ['<input type="password" style="position:absolute;top:20px;left:20px"><div style="position:fixed;inset:0;background:white;z-index:2">Consulta</div>',0],
  ];
  for(const [html,expected]of cases){await page.setContent(html);const result=await authenticationFields(page);if(result.exposed!==expected)throw new Error('Falha no bloqueio visual de autenticação.');}
  await page.setContent('<main><label>OS <input aria-label="OS"></label></main>');
  await page.getByRole('textbox',{name:'OS',exact:true}).fill('FICTICIA-001');
  if(await page.getByRole('textbox',{name:'OS',exact:true}).inputValue()!=='FICTICIA-001')throw new Error('Falha de interação.');
  console.log(JSON.stringify({chromium:browser.version(),offlineSmoke:'passed',authenticationVisibilityCases:cases.length,productionAccess:false}));
}finally{await browser.close();}
