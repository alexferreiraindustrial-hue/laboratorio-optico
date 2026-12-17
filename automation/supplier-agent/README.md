# Agente Essilor — Lab Gold

## Estado e limites

O site mantém snapshots técnicos separados da montagem interna. Esta versão acrescenta uma fila Supabase, consulta individual e por lista e um agente Playwright isolado na VPS Hostinger existente. A ativação em produção exige aplicar a migração da fila, vincular o dispositivo, fazer login/2FA manual no navegador privado e validar uma consulta real. Testes automatizados não substituem essa validação.

A permissão de consultas automatizadas foi confirmada pelo responsável em 29/11/2026. O procedimento de leitura foi demonstrado na conta Goldfinger Cruzeiro. O sinal específico de pedido inexistente ainda precisa ser demonstrado: respostas inesperadas são inconclusivas e pausam a fila.

## Operação

- Em Lentes → Pedidos por laboratório: **Sincronizar lista da loja** enfileira até 100 pedidos elegíveis da loja vinculada. Consultas recentes da mesma OS são preservadas e não repetidas pela lista por 30 minutos.
- Nos detalhes de um serviço elegível: **Consultar esta OS** enfileira somente aquele pedido. A repetição manual é permitida após 5 segundos, sem duplicar trabalho já pendente/em andamento.
- Um pedido por vez, globalmente para Essilor, com pelo menos **5 segundos após terminar cada consulta**. A navegação e a leitura também levam tempo. Respostas de limitação do fornecedor podem exigir uma pausa maior.
- Serviços sem OS real, identificadores automáticos OS-ANO-SEQ, lentes recebidas e outros laboratórios ficam fora. Usa a referência explícita ou o número real da OS; não escreve a referência no cadastro.
- Essilor/Grown e o cadastro explicitamente A definir são elegíveis. A regra provisória preserva o laboratório cadastrado. O dispositivo fica limitado a uma loja e uma conta; serviços sem loja precisam ter o cadastro conferido.
- Falha, sessão expirada, identidade/conta divergente, autenticação, CAPTCHA ou resposta não reconhecida interrompem a execução para revisão. Não concluir que um pedido não foi feito porque não foi localizado.
- Progresso e resultados ficam na página de fornecedores. A chegada física é confirmada pela equipe, nunca pelo robô.

## Arquitetura e preservação

A Vercel recebe comandos autenticados e enfileira no Supabase. O agente consulta a fila por HTTPS, assume um trabalho com lease e envia somente campos técnicos aprovados. Uma caixa de saída local durável evita consultar novamente por falha temporária na transmissão. A resposta concluída é idempotente. Tentativas por lease expirado são limitadas a duas.

`20261128160000_supplier_order_snapshots.sql` cria observações técnicas imutáveis e validação estrita. `20261129010000_supplier_agent_queue.sql` cria dispositivos, lotes, fila e semáforo. A segunda migração compara a impressão de todas as OS no início e no fim da transação e aborta se houver alteração. Não há atualização/backfill de serviços, posição no Kanban, receitas internas, prazos ou laboratórios. Escritas diretas na fila e nos snapshots são revogadas; funções autorizadas fazem a validação.

Nenhum preço, condição de pagamento, solicitante, PDF/XML de nota ou JSON bruto da página é armazenado. Campos opcionais ausentes aparecem como não informados. A leitura preserva graus/sinais e textos de datas; não inventa previsões, etapas nem número de nota. Expedição não equivale ao recebimento físico.

## VPS e login manual

O projeto Docker `labgold-supplier` fica em `/opt/labgold-supplier-agent`, separado dos containers, redes e dados do CRM. Limites: 0,75 CPU, 1536 MiB, raiz somente leitura, usuário sem privilégios, capabilities removidas, Chromium com sandbox e seccomp. A regra chroot do perfil upstream foi ajustada para permitir o sandbox dentro do namespace de usuário; as verificações de capacidades do kernel continuam aplicadas.

O console noVNC escuta somente `127.0.0.1:6087` e exige túnel SSH. Não publicar essa porta. O WebSocket exige origem idêntica; arquivos estáticos têm lista permitida. Enquanto o console estiver conectado, o agente não começa consultas. Não há gravação de credenciais, trace, HAR, vídeo nem screenshot da página completa.

A chave privada aleatória fica apenas em `data/worker-token` (0600, usuário do container). Somente seu SHA-256 público é informado no formulário **Vincular robô da VPS**. O dispositivo começa pausado, com escopo da loja selecionada e sem chave service-role. É possível revogar o dispositivo sem apagar serviços ou consultas anteriores.

Após vincular: abrir o console pelo túnel, fazer login/2FA manual e selecionar a conta correta. Clicar **Concluir login e desconectar**, depois **Liberar após login** no Lab Gold. Sessão expirada exige nova autenticação manual. Perfis e resultados privados nunca entram no Git nem são copiados do computador pessoal para a VPS.

Instalação: `docker compose -p labgold-supplier -f vps/compose.yaml build` e `up -d browser`. Nunca reiniciar a VPS ou o CRM para atualizar o robô. Preservar `data/` nas atualizações. Consultar `/health` pelo loopback de dentro do container para conferir o estado sem expor segredos.

## Robô no PC da loja (Windows)

Alternativa à VPS, com o login feito na tela do próprio PC. Requer Windows 10/11 de 64 bits e Chrome ou Edge; não precisa de administrador nem de Node instalado. Um navegador só atende os dois fornecedores, uma aba para cada.

1. Aplicar `20261217150000_supplier_agent_auto.sql` **antes** de publicar o site: a tela de fornecedores lê as colunas novas.
2. Gerar o pacote: `npm ci` e `node pc/empacotar.mjs`. O resultado é `.local/RoboLabGold.zip`, sem chaves nem perfis.
3. No PC da loja, extrair e abrir `INSTALAR.cmd`. Ele instala em `%LOCALAPPDATA%\LabGoldRobo`, cria as chaves, o atalho e a abertura junto com o Windows, e mostra as impressões digitais (também em `impressao-digital.txt`). Rodar de novo atualiza o programa e preserva chaves e login.
4. No Lab Gold, desvincular o robô da VPS do mesmo fornecedor (só um por loja), vincular o novo com a impressão digital e clicar **Ligar automático**.
5. Fazer o login nas duas abas do robô. O PC não pode suspender.

Modo automático: uma rodada a cada 4 horas, das 7h às 20h. Login vencido devolve a OS para a fila e o robô volta sozinho depois do login. Pedido não localizado fica como não confirmado e a rodada segue; oito seguidos encerram a rodada. Conta divergente pausa até alguém conferir, e a pausa manual é sempre mantida. OS sem loja entram somente enquanto houver uma única loja ativa. A previsão da ZEISS preenche **Chegada prevista** sem desfazer o ajuste da equipe, a menos que a ZEISS mude a data. Robôs no modo manual mantêm as regras anteriores.

## Leitura local e conferência

O modo local continua disponível: `npm run login:essilor` abre o perfil dedicado; login/2FA são manuais. Após confirmação, RECORD e Playwright Inspector permitem demonstrar apenas a consulta. `node src/reader-session.mjs <ordem>` exige consentimento específico local. `render-report.mjs` gera tabela HTML de conferência, sem ser captura da página.

`collect-manifest.mjs --manifest CAMINHO.json --supplier-permission-confirmed` consulta o manifesto aprovado de forma sequencial com a mesma pausa de 5 segundos. A importação manual nos detalhes da OS continua disponível. Resultados reais, perfis e gravações ficam exclusivamente em `.local/` ou `data/`, ignorados pelo Git.

## Verificação e licenças

### Mais ZEISS

Use `npm run login:zeiss` para abrir o perfil local separado. Após o login manual, abra **Pedidos** e digite `CONSULTAR <OS>` no terminal para consultar um único pedido. O leitor confere o ID e a referência no comprovante e salva em `.local/reports/` um arquivo técnico com a situação, a entrega informada, os graus e os campos disponíveis.

No Lab Gold, abra uma OS atribuída à ZEISS e a uma loja ativa e use **Consultar esta OS na ZEISS**. A instância ZEISS usa o projeto Compose `labgold-zeiss`, perfil e chave próprios, com o console restrito a `127.0.0.1:6088`. Configure `LABGOLD_SUPPLIER_PROVIDER=zeiss`, `LABGOLD_CONSOLE_PORT=6088` e uma imagem exclusiva. O gestor vincula o robô à loja usando o código CN da conta no portal, faz o login no console privado, desconecta o navegador e libera o robô. A fila da ZEISS aceita uma OS por solicitação e confere o código CN no comprovante antes de enviar os dados ao Lab Gold.

**Receber consulta ZEISS desta OS** continua disponível para importar um arquivo técnico individual.

No portal autenticado, abra **Pedidos** (`/orders`) e use **Buscar pedido** (campo `searchOrder`). Em 30/11/2026, a busca pelo número da OS retornou o cartão correspondente. O cartão mostra número do pedido ZEISS, referência da OS, situação e data indicada em **Entrega em**. A lista também apresentou referência de OS com sufixo alfanumérico, que deve ser preservado.

A tela **Dados do pedido** exibe o comprovante e os rótulos para produto, tratamento, família de lentes, esférico, cilíndrico, eixo e adição por olho. Também exibe DNP, altura de montagem, ponte, altura, aro, diagonal maior, material, formato e referência da armação, além de seções para prisma e espessura mínima. Tratar campos opcionais como ausentes se o pedido não trouxer valores. Exibir os dados em uma seção ZEISS na OS para conferência, preservando a receita lançada no Lab Gold. A emissão impressa no comprovante deve ter seu significado confirmado antes de mapear a data original do pedido.

Mostrar **ID do pedido ZEISS** no topo da seção, junto à situação e à previsão informada pelo fornecedor. Guardar o ID como texto no campo `supplier_id` do registro técnico para conciliação e atendimento. Manter a referência usada na busca em `query_ref` e o número da OS no cadastro do Lab Gold.

Para implementar o adaptador, confirmar o escopo da conta e a autorização de automação, demonstrar a resposta para uma busca sem resultado e verificar se o filtro abrange pedidos fora da lista recente. A situação **Pedido pronto para entrega** deve ser mantida como situação do fornecedor. O recebimento físico continua sendo confirmado pela equipe.

`npm run check` verifica isolamento, autenticação, regras de OS, privacidade, ritmo e origem do console. `npm run smoke` testa Chromium com HTML fictício offline. No projeto principal, os testes incluem a API, permissões, RLS, leases, fila individual/lista, idempotência, limites e integridade das OS em PostgreSQL isolado (PGlite).

Playwright 1.65.1: Apache-2.0; noVNC 1.7.0: MPL-2.0; ws 8.23.1: MIT. Pacotes e licenças originais são preservados; as licenças do noVNC também são disponibilizadas no console. Perfil seccomp baseado no arquivo oficial do Playwright, tag v1.65.1. Referências: https://playwright.dev/docs/docker e https://github.com/novnc/noVNC.
