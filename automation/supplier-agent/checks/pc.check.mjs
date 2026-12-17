import {test} from 'node:test';
import assert from 'node:assert/strict';
import {providerFor,recordingGate} from '../src/config.mjs';
import {statusPage} from '../src/pc-status.mjs';
const gate=(id,currentUrl)=>recordingGate({currentUrl,provider:providerFor(id),sensitiveInputVisible:false,humanConfirmed:true}).ok;
test('reconhece as telas de login mesmo quando o campo de senha está coberto',()=>{
 assert.equal(gate('essilor-grown','https://grownopticalpedidos.essilorluxottica.com/auth/login?acesso=x'),false);
 assert.equal(gate('zeiss','https://www.maiszeiss.com.br/login/'),false);
 assert.equal(gate('essilor-grown','https://grownopticalpedidos.essilorluxottica.com/consultarapida?id=1'),true);
 assert.equal(gate('zeiss','https://www.maiszeiss.com.br/orders'),true);
});
test('a tela de situação avisa do login e não interpreta HTML',()=>{
 const html=statusPage([{name:'<b>X',phase:'needs_auth',last_lookup:null}]);
 assert.match(html,/FAÇA O LOGIN/);assert.ok(!html.includes('<b>X'));
});
