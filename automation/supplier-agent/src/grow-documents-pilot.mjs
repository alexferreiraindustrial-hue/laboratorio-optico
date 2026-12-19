// Manual acceptance pilot. Uses its own browser profile; never touches the status worker.
import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { chromium } from 'playwright';
import { documentRequest, prepareGrowDocuments } from './grow-documents.mjs';

async function run() {
  const terminal = createInterface({ input: stdin, output: stdout });
  let context;
  try {
    if (!stdin.isTTY || !stdout.isTTY) throw Error('interactive_pilot_required');
    console.log('Piloto local da Grow. Use somente um pedido de teste ou autorizado.');
    const storeId = (await terminal.question('Código da loja exibido na Grow: ')).trim();
    const supplierId = (await terminal.question('ID do pedido na Grow: ')).trim();
    const invoiceNumber = (await terminal.question('Número da NF-e já confirmado no histórico: ')).trim();
    const option = (await terminal.question('Digite G para Garantia ou D para Devolução: ')).trim().toLowerCase();
    const kind = option === 'g' ? 'garantia' : option === 'd' ? 'devolucao' : '';
    const input = documentRequest({ storeId, supplierId, invoiceNumber, kind });
    const agreed = (await terminal.question('Abrir apenas os dois PDFs originais para conferir/imprimir? [s/N] ')).trim().toLowerCase();
    if (agreed !== 's') return;
    const profile = path.join(process.env.LOCALAPPDATA || homedir(), 'LabGoldRobo', 'piloto-grow-documentos');
    await mkdir(profile, { recursive: true, mode: 0o700 });
    const options = { headless: false, chromiumSandbox: true, acceptDownloads: false, locale: 'pt-BR' };
    for (const channel of ['chrome', 'msedge']) {
      try {
        context = await chromium.launchPersistentContext(profile, { ...options, channel });
        break;
      } catch { /* Try the other supported local browser, without weakening its sandbox. */ }
    }
    if (!context) throw Error('local_browser_unavailable');
    const login = context.pages()[0] ?? await context.newPage();
    await login.goto('https://grownopticalpedidos.essilorluxottica.com/loja', { waitUntil: 'domcontentloaded', timeout: 25_000 }).catch(() => null);
    await terminal.question('Entre e selecione a loja na Grow pelo navegador. Depois pressione Enter aqui. ');
    const { mirror } = await prepareGrowDocuments(context, input);
    await mirror.bringToFront();
    console.log('Nota fiscal e espelho abertos em abas separadas. Use Imprimir do navegador.');
    await terminal.question('Pressione Enter para fechar a sessão depois de imprimir. ');
  } catch (error) {
    const known = typeof error?.code === 'string' && /^grow_[a-z_]+$/.test(error.code) ? error.code : 'piloto_indisponivel';
    console.error('Não foi possível confirmar os documentos:', known);
    process.exitCode = 1;
  } finally {
    terminal.close();
    await context?.close().catch(() => {});
  }
}

await run();
