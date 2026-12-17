// Gera .local/RoboLabGold.zip com tudo que o PC da loja precisa, sem chaves nem perfis.
import {cp,mkdir,rm,writeFile,readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {root} from '../src/config.mjs';
const out=path.join(root,'.local','RoboLabGold');
await rm(out,{recursive:true,force:true});await mkdir(path.join(out,'app','node_modules'),{recursive:true});
await cp(path.join(root,'src'),path.join(out,'app','src'),{recursive:true});
for(const name of ['playwright','playwright-core'])await cp(path.join(root,'node_modules',name),path.join(out,'app','node_modules',name),{recursive:true});
const {name,version}=JSON.parse(await readFile(path.join(root,'package.json'),'utf8'));
await writeFile(path.join(out,'app','package.json'),JSON.stringify({name,version,private:true,type:'module'}));
await cp(process.execPath,path.join(out,'node.exe'));
for(const file of ['INSTALAR.cmd','instalar.ps1','robo.ps1'])await cp(path.join(root,'pc',file),path.join(out,file));
await rm(`${out}.zip`,{force:true});
execFileSync('powershell.exe',['-NoProfile','-Command',`Compress-Archive -Path '${out}' -DestinationPath '${out}.zip'`],{stdio:'inherit'});
console.log(`${out}.zip`);
