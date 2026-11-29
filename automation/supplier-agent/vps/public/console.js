import RFB from '/novnc/core/rfb.js';
let client;
const status=document.getElementById('status');
function connect(){
 client?.disconnect();document.getElementById('screen').replaceChildren();
 status.textContent='Conectando ao navegador privado…';
 client=new RFB(document.getElementById('screen'),`ws://${location.host}/websockify`);
 client.scaleViewport=true;client.resizeSession=false;client.qualityLevel=6;client.compressionLevel=3;
 client.addEventListener('connect',()=>{status.textContent='Conectado · login manual';});
 client.addEventListener('disconnect',()=>{status.textContent='Desconectado. Confira o túnel SSH e clique em Reconectar.';});
 client.addEventListener('securityfailure',()=>{status.textContent='Conexão recusada. Não insira credenciais até reconectar com segurança.';});
}
document.getElementById('reconnect').addEventListener('click',connect);connect();
document.getElementById('finish').addEventListener('click',()=>{client?.disconnect();status.textContent='Visualização desconectada. No Lab Gold, libere o robô após conferir o login.';});
