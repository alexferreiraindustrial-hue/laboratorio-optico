export const MIN_LOOKUP_INTERVAL_MS=5000;
export function retryAfterSeconds(value,now=Date.now()){
 if(!value)return 900;
 const seconds=/^\d+$/.test(value.trim())?Number(value):Math.ceil((Date.parse(value)-now)/1000);
 return Number.isFinite(seconds)?Math.max(60,Math.min(2147483647,seconds)):900;
}
export function workerOrigin(value){
 if(value!=='https://lab.oticahub.com')throw new Error('Origem do Lab Gold não autorizada.');
 return value;
}
