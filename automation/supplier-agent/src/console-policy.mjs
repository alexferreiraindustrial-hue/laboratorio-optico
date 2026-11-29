import path from 'node:path';
export const CONSOLE_HOSTS=new Set(['127.0.0.1:6087','localhost:6087']);
export function consoleRequestAllowed({host,origin,upgrade=false}){
 if(!CONSOLE_HOSTS.has(host))return false;
 if(upgrade)return origin===`http://${host}`;
 return !origin||origin===`http://${host}`;
}
export function consoleAsset(root,pathname){
 let relative;
 try{relative=decodeURIComponent(pathname.slice('/novnc/'.length));}catch{return null;}
 if(!pathname.startsWith('/novnc/')||relative.includes('\0'))return null;
 const target=path.resolve(root,relative);
 const license=/^docs\/LICENSE[\w.-]*$/.test(relative);
 if(!target.startsWith(path.resolve(root)+path.sep)||(!license&&!['.js','.css','.svg','.txt'].includes(path.extname(target))))return null;
 return target;
}
