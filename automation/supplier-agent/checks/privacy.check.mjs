import {test} from 'node:test';
import assert from 'node:assert/strict';
import {safeFields,isFinancialField,captureApprovedPanel} from '../src/data-policy.mjs';
test('não exporta preço, valor ou moeda, mesmo que o chamador aprove o rótulo',()=>{
  const fields=[{label:'Preço da lente',value:'100,00'},{label:'Valor total',value:'200,00'},{label:'Observação',value:'R$ 80,00'},{label:'OS',value:'FICTICIA-001'}];
  assert.deepEqual(safeFields(fields,fields.map(f=>f.label)),[{label:'OS',value:'FICTICIA-001'}]);
});
test('grau negativo, adição e eixo continuam exatamente como no portal',()=>{
  const fields=[{label:'Esférico OD',value:'-2,50'},{label:'Cilíndrico OE',value:'-0,75'},{label:'Eixo OE',value:'180°'},{label:'Adição',value:'+2,00'}];
  assert.deepEqual(safeFields(fields,fields.map(f=>f.label)),fields);
  assert.equal(isFinancialField('Esférico OD','-2,50'),false);
});
test('rótulos não conferidos e campos de perfil não entram na coleta',()=>{
  assert.deepEqual(safeFields([{label:'Telefone do usuário',value:'FICTICIO'},{label:'OS',value:'FICTICIA-001'}],['OS']),[{label:'OS',value:'FICTICIA-001'}]);
  assert.deepEqual(safeFields([{label:'OS',value:'FICTICIA-001'}],[]),[]);
});
test('nenhum print é feito sem painel aprovado, único e sem dados financeiros',async()=>{
  let captured=false;
  const panel={count:async()=>1,innerText:async()=>'Preço da lente: 100,00',screenshot:async()=>{captured=true;}};
  await assert.rejects(captureApprovedPanel(panel,{path:'never.png'}));
  await assert.rejects(captureApprovedPanel(panel,{approved:true,path:'never.png'}));
  assert.equal(captured,false);
});
