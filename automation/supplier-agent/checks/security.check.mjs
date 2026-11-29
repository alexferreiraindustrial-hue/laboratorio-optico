import {test} from 'node:test';
import assert from 'node:assert/strict';
import {providerFor, profileFor, recordingGate} from '../src/config.mjs';
const provider=providerFor('essilor-grown');
test('não permite perfil arbitrário ou caminho fora do fornecedor configurado',()=>{
  assert.throws(()=>profileFor('../../other'));
  assert.ok(profileFor('essilor-grown').endsWith('essilor-grown'));
});
test('gravação depende de confirmação manual e origem correta',()=>{
  assert.equal(recordingGate({currentUrl:provider.url,provider,sensitiveInputVisible:false,humanConfirmed:false}).ok,false);
  assert.equal(recordingGate({currentUrl:'https://login.example.test',provider,sensitiveInputVisible:false,humanConfirmed:true}).ok,false);
  assert.equal(recordingGate({currentUrl:provider.url,provider,sensitiveInputVisible:false,humanConfirmed:true}).ok,true);
});
test('bloqueia o início enquanto houver senha ou código de autenticação visível',()=>{
  assert.equal(recordingGate({currentUrl:provider.url,provider,sensitiveInputVisible:true,humanConfirmed:true}).ok,false);
});
test('não considera permissão ou seletores do fornecedor confirmados por antecipação',()=>{
  assert.equal(provider.automationPermission,'pending_confirmation');
  assert.equal(provider.selectorsValidated,false);
});
