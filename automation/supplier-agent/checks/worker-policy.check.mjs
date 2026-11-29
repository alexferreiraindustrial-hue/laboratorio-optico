import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MIN_LOOKUP_INTERVAL_MS,retryAfterSeconds,workerOrigin} from '../src/worker-policy.mjs';
test('mantém pausa mínima e respeita Retry-After sem tentativas rápidas',()=>{
 assert.ok(MIN_LOOKUP_INTERVAL_MS>=5000);
 assert.equal(retryAfterSeconds('3600'),3600);assert.equal(retryAfterSeconds('0'),60);assert.equal(retryAfterSeconds('inválido'),900);
 assert.equal(retryAfterSeconds('Sun, 29 Nov 2026 15:00:00 GMT',Date.parse('2026-11-29T14:00:00Z')),3600);
 assert.equal(retryAfterSeconds('99999999'),99999999);
});
test('não transmite a chave do agente para outra origem',()=>{
 assert.equal(workerOrigin('https://lab.oticahub.com'),'https://lab.oticahub.com');
 for(const value of ['http://lab.oticahub.com','https://evil.test','https://lab.oticahub.com.evil.test'])assert.throws(()=>workerOrigin(value));
});
