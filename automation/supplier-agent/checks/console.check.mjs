import {test} from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {consoleRequestAllowed,consoleAsset} from '../src/console-policy.mjs';
test('console exige host de loopback e websocket da mesma origem',()=>{
 assert.equal(consoleRequestAllowed({host:'127.0.0.1:6087'}),true);
 assert.equal(consoleRequestAllowed({host:'127.0.0.1:6087',origin:'http://127.0.0.1:6087',upgrade:true}),true);
 for(const origin of [undefined,'https://grownopticalpedidos.essilorluxottica.com','http://evil.test','null'])assert.equal(consoleRequestAllowed({host:'127.0.0.1:6087',origin,upgrade:true}),false);
 assert.equal(consoleRequestAllowed({host:'evil.test:6087',origin:'http://evil.test:6087',upgrade:true}),false);
});
test('só disponibiliza arquivos estáticos do pacote noVNC, sem atravessar diretórios',()=>{
 const root=path.resolve('/novnc-package');
 assert.equal(consoleAsset(root,'/novnc/core/rfb.js'),path.join(root,'core/rfb.js'));
 for(const input of ['/novnc/../../secret.txt','/novnc/%2e%2e/secret.txt','/novnc/%00.txt','/data/profile/Cookies','/novnc/package.json'])assert.equal(consoleAsset(root,input),null);
});
