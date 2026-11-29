# Agente local de fornecedores — preparação e validação

Estado: ambiente preparado; coleta e integração definitiva ainda não validadas. Nenhuma migração, fila, botão, deploy ou escrita no Supabase foi executada.

## Arquitetura encontrada

- Site Next.js/React publicado na Vercel; autenticação, catálogo, OS e arquivos no Supabase.
- As OS já têm `number`, `external_order_id`, `laboratory_id`, `lens_supplier_ref`, `lens_expected_at`, `lens_arrived_at` e `due_at`.
- A separação entre chegada das lentes e montagem já existe. Não sobrescrever o status interno com o status do fornecedor e não interpretar expedição como recebimento físico.
- `src/lib/domain/flow.ts` calcula risco da lente com reserva padrão de 24 horas para montagem/conferência. Esta reserva é uma regra atual a confirmar com a operação; não é uma informação do fornecedor.
- `src/server/queries.ts`, `src/server/quick-actions.ts` e `src/server/operations.ts` concentram leituras/escritas existentes. A nova coleta ainda não chama esses módulos.
- O agente é um pacote Node separado. As dependências do site e do app permanecem intactas.

## Ambiente

Playwright 1.65.1, Chromium instalado e teste offline aprovado. Node 24 disponível. Instalação reprodutível: `npm ci` e `npm run install:chromium` dentro deste diretório.

Portal informado: https://grownopticalpedidos.essilorluxottica.com/consulta
Fornecedor inicial: Essilor / Grown Optical.

## Demonstração sem gravar o login

1. `npm run login:essilor` abre Chromium visível com um perfil dedicado em `.local/profiles/essilor-grown`.
2. O usuário faz login e autenticação de dois fatores diretamente no navegador. Não há Codegen, trace, HAR, vídeo, captura de formulário ou exportação de cookies nessa fase.
3. Após o usuário confirmar no chat que concluiu a autenticação, o operador envia `RECORD` ao processo. A ferramenta recusa iniciar em outra origem ou com campo de senha/código visível.
4. O Playwright Inspector é aberto pelo método público `page.pause()` na mesma sessão autenticada, evitando reabrir o login. No Inspector, ativar Record apenas para demonstrar a pesquisa. Se surgir autenticação novamente, interromper a gravação antes de inserir credenciais.
5. O código gerado deverá ser revisado e salvo somente em `.local/recordings/`. Remover dados de OS reais antes de transformar a gravação em código versionado. Credenciais nunca devem constar de seletores, scripts ou argumentos.
6. `SAIR` no processo fecha a sessão. O perfil permanece somente local e não é exportado para armazenamento em nuvem. Excluir o perfil, se a política do fornecedor impedir sua persistência.

Perfis, resultados e gravações são ignorados pelo Git. Não usar o perfil pessoal do Chrome. Não habilitar logs de rede, HAR ou tracing durante autenticação. A verificação de campos sensíveis é complementar à confirmação humana: não comprova sozinha que um fluxo de autenticação customizado terminou.

Referência oficial: https://playwright.dev/docs/codegen#record-using-custom-setup

## Próxima validação — depende da demonstração

- [ ] Confirmar permissão de automação do fornecedor e eventuais limites.
- [ ] Observar o procedimento de busca, seletores reais e regra de identificação exata da OS/pedido.
- [ ] Conferir paginação, listagens, filtros, exportações e o escopo permitido da conta.
- [ ] Confirmar quais campos existem: OS, pedido, entrada, status/setor/etapa, movimentações com horários, conclusão, entrega, expedição, rastreamento, pendências e observações.
- [ ] Diferenciar campos ausentes, vazios, inacessíveis e ainda não observados. Não inferir etapas de fabricação ou prazos.
- [ ] Solicitar OS reais específicas autorizadas, consultar somente essas OS e validar a correspondência exata.
- [ ] Gerar tabela e JSON locais para conferência, preservando rótulos e valores originais; datas sem fuso não podem receber fuso presumido silenciosamente.
- [ ] Revisar LGPD/minimização, política de sessão e comportamento em CAPTCHA, expiração e 2FA. Não tentar contornar bloqueios.
- [ ] Obter aprovação dos resultados antes de desenvolver ou aplicar integração definitiva no banco.

## Integração futura proposta, ainda não implementada

O botão na Vercel não inicia um executável no computador do laboratório. Ele poderá criar uma solicitação no Supabase; um agente local já em execução buscará trabalhos pela conexão de saída e reportará progresso. Computador desligado/agente parado implica fila aguardando. Sessão expirada implica autenticação manual.

Após aprovação, usar fila com claim atômico, trava/lease, tentativas limitadas, idempotência e trilha de auditoria; autenticação restrita por dispositivo/perfil via RLS, sem distribuir chave service-role aos computadores. Adaptadores por fornecedor; snapshots/eventos de produção externa separados de `service_orders.status`. Homologar com credenciais e banco de teste antes de produção. Nenhuma dessas estruturas foi criada nesta etapa.

## Testes disponíveis

`npm run check`: quatro verificações dos bloqueios de início da gravação e do isolamento de perfil.
`npm run smoke`: inicia Chromium, interage com HTML fictício offline e fecha. Sem fornecedor ou Supabase.

## Validação de leitura realizada

Uma ordem específica foi autorizada pelo usuário e consultada na conta demonstrada. A leitura validou identidade por ordem de compra, conta normalizada e ID interno antes de exportar. Foram observados 16 eventos de histórico, nove marcos, dois produtos, receita e informações logísticas. Resultados reais permanecem exclusivamente em `.local/reports/`, ignorados pelo Git.

A tabela de produtos usa TH para o código nas linhas do corpo; o leitor considera células TH/TD diretas, evitando deslocar a coluna e capturar preços. Apenas Código, Descrição, UN e Qtde. são aprovados. Histórico aprovado: LOCAL, DESCRIÇÃO, DATA, HORA, OBSERVAÇÃO. Nenhum valor financeiro, condição de pagamento, desconto, cupom ou solicitante é exportado. A política também bloqueia moedas nas colunas técnicas. Rótulos de movimentações administrativas são preservados, sem valores.

`node src/reader-session.mjs <ordem>`: sessão local de leitura, com comandos STATUS, SCHEMA, READ e SAIR. READ exige consentimento específico em `.local/consent-<ordem>.json`, contendo order, account, approved_by_user e financial=exclude. O consentimento deve refletir autorização real do usuário, não ser criado automaticamente para outras ordens.

`node src/render-report.mjs .local/reports/<arquivo>.json`: gera tabela HTML local para conferência, escapando conteúdo. Não é screenshot original do fornecedor.

Permanecem pendentes: autorização do fornecedor para automação e persistência de sessão; limites de consulta; exploração de filtros/exportação em lote; confirmação semântica da previsão; vínculo com OS interna; validação do usuário. Não inferir status atual a partir da última posição visual do Kanban do fornecedor. Expedição não equivale a recebimento físico. Datas são textos originais, sem fuso presumido. Nenhuma estrutura do Supabase ou interface definitiva foi alterada.

Atualização dos testes: `npm run check` executa oito verificações de segurança e privacidade. O smoke offline cobre visibilidade real dos campos sensíveis e interação sem fornecedor.

## Recepção no Lab Gold — etapa implementada

O sistema web tem uma área em `/lentes/fornecedores` e um painel “Laboratório fornecedor” nos detalhes da OS. O painel recebe exclusivamente o JSON técnico aprovado, confere conta e ordem de compra e exige confirmação do operador antes da gravação. Quando o arquivo vem de um lote, seu `labgold_order_id` também deve corresponder à OS aberta.

Roteamento autorizado pelo usuário: Essilor/Grown Optical e cadastros explicitamente “A definir” entram na preparação Essilor; outro laboratório cadastrado permanece fora. A regra provisória não altera `laboratory_id`. Cadastros como “Lab Teste Centro” não são presumidos como ausentes. Manutenção e montagem internas ficam fora. A lista é separada por loja/conta do fornecedor e não inclui lentes já recebidas. Após confirmação da equipe, usa a referência explícita do fornecedor ou o número real da OS quando ela não estiver preenchida. Serviços sem OS da empresa ficam fora, mesmo com identificador automático ou referência externa preenchida.

Estrutura nova: `supabase/migrations/20261128160000_supplier_order_snapshots.sql`. A migração cria apenas a tabela de consultas e funções de recepção/validação. Não atualiza serviços, receitas, prazos, posição no Kanban ou laboratórios existentes. RLS e grants impedem escrita direta; somente admin/gestor/montador autenticados podem receber uma consulta pela função validada. Uma mesma coleta é idempotente; conteúdo divergente com a mesma data é rejeitado. Consultas novas não apagam consultas anteriores. A UI exibe até dez consultas mais recentes.

Campos opcionais: ID, emissão, previsão, expedição, faturamento, número de nota, romaneio, observação, receita por olho, produtos e movimentações. Ausência é exibida como “Não informado”; não é inventada uma nota a partir do faturamento. O número de nota é lido somente de metadados existentes; PDF/XML de nota não é baixado, porque pode conter preços. Não há campos de preço, pagamento ou solicitante no armazenamento. O JSON de origem completo não é persistido.

### Uso após ativação da migração e publicação

1. Em Lentes → Pedidos por laboratório, selecionar uma loja e confirmar a conta correspondente do portal.
2. Preencher números de pedido ausentes nas respectivas OS e baixar a lista de consultas. Somente o formato numérico demonstrado, de até 20 dígitos, entra neste primeiro adaptador.
3. Após obter permissão do fornecedor para execução em lote, fechar outro gravador/leitor que use o mesmo perfil e executar localmente:

   `node src/collect-manifest.mjs --manifest "CAMINHO-DA-LISTA.json" --supplier-permission-confirmed`

4. O agente reutiliza o perfil local, consulta sequencialmente, confere conta/ordem/ID e grava arquivos técnicos em `.local/batches/`. Não grava senha, cookie, token, HAR, vídeo ou screenshot de página completa. Há intervalo de três segundos; o limite definitivo ainda precisa ser acordado com o fornecedor. Interrompe no primeiro erro/resposta inesperada ou autenticação exposta, sem contornar CAPTCHA/2FA. O progresso local registra sucesso/erro por OS, sem conteúdo bruto de exceções.
5. Na respectiva OS, expandir “Receber consulta Essilor”, informar a conta e ordem, escolher o arquivo, conferir e confirmar a vinculação.

Esta é uma ponte local por arquivos, com conferência humana. Não há ainda fila Supabase, acionamento remoto pelo botão “Sincronizar pedidos”, transmissão automática dos resultados ou barra de progresso web. O progresso do coletor é local. Esses itens ficam para a próxima etapa, após permissão do fornecedor e validação em lote. Nenhuma consulta em lote real foi executada nesta implementação.

### Verificação e ativação

- Testes de domínio: campos ausentes, graus/sinais, preço excluído, correspondência de conta/ordem, data futura, nota e roteamento.
- Testes de ação: permissões, confirmação, conta/OS/origem divergentes e migração ainda ausente.
- Testes PostgreSQL isolados (PGlite): recepção sem mudar OS, idempotência, consultas anteriores, campos financeiros, laboratório incompatível, privilégios e reaplicação da migração.
- Revisão visual local com dados fictícios em 390 e 1440 px, temas claro/escuro, sem overflow horizontal. Não equivale a um teste autenticado de produção.
- Migração testada localmente e aplicada na instância de produção autorizada em 28/11/2026. Integridade dos serviços conferida antes e depois, sem alteração. A publicação web desta etapa é acompanhada no PR correspondente.


## Regra confirmada: consulta por OS e serviços sem OS

A ordem de compra Essilor corresponde ao número real da OS quando não há outra referência explícita. Isso é apenas uma chave de consulta: não grava nem substitui o pedido no cadastro. Registros antigos com OS real em external_order_id são reconhecidos. Números automáticos OS-ANO-SEQ identificam serviços sem OS e não são pesquisados, mesmo com referência de fornecedor. O manifesto versão 2 carrega order_number e reference_source para o agente conferir essa regra antes de abrir o navegador; listas antigas precisam ser exportadas novamente.

Ausência na Essilor não comprova que o serviço não foi pedido: pode ainda não ter sido solicitado ou estar em outro laboratório, inclusive sem acesso disponível. Não atribuir automaticamente nenhuma dessas causas. Uma falha genérica de coleta é registrada localmente como inconclusive, sem concluir not_found por ausência de seletor e sem alterar serviço, laboratório, prazo ou dados coletados anteriormente. A confirmação do sinal específico de pedido não encontrado no portal continua pendente; a execução para diante de uma resposta inesperada ou autenticação.
