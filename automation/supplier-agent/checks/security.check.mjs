import {test} from 'node:test';
import assert from 'node:assert/strict';
import {providerFor, profileFor, recordingGate} from '../src/config.mjs';
const provider=providerFor('essilor-grown');
test('isola o perfil ZEISS e bloqueia observação na rota de login',()=>{
  const zeiss=providerFor('zeiss');
  assert.notEqual(profileFor('zeiss'),profileFor(provider.id));
  assert.equal(zeiss.automationPermission,'confirmed_by_account_owner');
  assert.equal(recordingGate({
    currentUrl:zeiss.url,provider:zeiss,sensitiveInputVisible:false,humanConfirmed:true,
  }).reason,'authentication_page');
});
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
test('registra a confirmação do responsável e não presume todos os seletores validados',()=>{
  assert.equal(provider.automationPermission,'confirmed_by_account_owner');
  assert.equal(provider.permissionConfirmedOn,'2026-11-29');
  assert.equal(provider.selectorsValidated,false);
});
