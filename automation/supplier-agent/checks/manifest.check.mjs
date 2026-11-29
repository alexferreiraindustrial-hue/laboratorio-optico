import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseManifest} from '../src/manifest.mjs';
const fixture=()=>({version:1,provider:'essilor-grown',supplier_account:'Loja fictícia',orders:[{order_id:'00000000-0000-4000-8000-000000000001',query_ref:'123456',routing:'essilor_provisorio'}]});
test('aceita apenas a conta e ordens explícitas sem trazer dados extras para o agente',()=>{
 const manifest=parseManifest({...fixture(),password:'não importar'});assert.equal(manifest.orders.length,1);assert.equal(manifest.password,undefined);
});
test('recusa outros fornecedores, referências não demonstradas, repetição e listas grandes',()=>{
 assert.throws(()=>parseManifest({...fixture(),provider:'outro'}));
 assert.throws(()=>parseManifest({...fixture(),orders:[{...fixture().orders[0],routing:'outro_laboratorio'}]}));
 assert.throws(()=>parseManifest({...fixture(),orders:[{...fixture().orders[0],query_ref:'../arquivo'}]}));
 assert.throws(()=>parseManifest({...fixture(),orders:[...fixture().orders,...fixture().orders]}));
 assert.throws(()=>parseManifest({...fixture(),orders:Array(501).fill(fixture().orders[0])}));
});
