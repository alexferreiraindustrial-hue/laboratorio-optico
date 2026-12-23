# Piloto local: documentos Grow

Fluxo piloto. Desligado por padrão, sem migração ou armazenamento de PDFs.

- Execute na raiz do repositório: `npm test -- automation/supplier-agent/checks/grow-documents.test.mjs automation/supplier-agent/checks/grow-documents-local.test.mjs`.
- Validação com o portal: com as dependências já instaladas e Chrome ou Edge local, execute `node src/grow-documents-pilot.mjs`. Use um pedido de teste/expressamente autorizado com ID, número de NF existente e código de loja. Não cole credenciais no terminal. Entre manualmente no perfil separado do piloto.
- Escolha explicitamente Garantia ou Devolução. A meta é abrir duas abas no navegador local, sem acionar impressão automática ou copiar documentos para o Lab Gold.
- Antes da integração, teste as duas opções com o portal e verifique se o número da nota consta nos dois resultados, se as abas são PDF direto e se o espelho corresponde ao tipo solicitado. As fixtures validam o comportamento do código, não a compatibilidade com a sessão autenticada da Grow. Se o portal não confirmar a nota, a loja, o tipo ou o PDF, mantenha o botão manual.
- Vincular ao Lab Gold depois por canal autenticado e escopo de loja; não usar o endpoint de status como transporte de documentos e não incluir PDFs em logs, relatórios ou banco.

## Ativação controlada no mesmo PC do robô

1. No ambiente piloto do Lab Gold, configure `LABGOLD_GROW_DOCUMENTS_LOCAL=1`. Na estação com o robô Windows atualizado, configure `LABGOLD_GROW_DOCUMENTS_STORE_ID` para o código da loja autorizada exibido na Grow. Não compartilhe a sessão/conta do navegador do robô em computadores públicos. Preserve a pasta `data` do robô.
2. Reinicie o robô normalmente. Só o provedor Grow tem esta opção. Deixe a Grow autenticada na loja configurada no navegador do robô.
3. No mesmo PC, procure um pedido no histórico do Lab Gold com número de nota preenchido, abra **Abrir garantia**, marque explicitamente **Garantia** ou **Devolução** e clique em **Abrir PDFs no robô deste PC**. Confirme na página local. O robô recusa outra loja, nota não confirmada, resultados ambíguos ou resposta que não seja PDF; mantém os atalhos manuais.
4. Confira as duas abas no navegador do robô. Elas não são enviadas pela rede local, não ficam no banco e não são impressas automaticamente. O controle local só aceita conexão de loopback, com confirmação de uso único e sem acesso de outras origens. A automação de status da Grow e a de documentos não atuam ao mesmo tempo nesse PC.
5. Valide Garantia e Devolução na máquina piloto antes de produção. Para desativar, retire a flag da interface e a configuração da estação; não há migração para desfazer.
