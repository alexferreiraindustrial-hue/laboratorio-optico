# Piloto local: documentos Grow

Etapa de validação do PR do botão de garantia. Não instalada e não chamada pela interface do Lab Gold. Não habilita o robô atual nem toca nas filas e no banco.

- Execute os testes simulados em `automation/supplier-agent`: `node --test checks/grow-documents.test.mjs`.
- Validação com o portal: com as dependências já instaladas e Chrome ou Edge local, execute `node src/grow-documents-pilot.mjs`. Use um pedido de teste/expressamente autorizado com ID, número de NF existente e código de loja. Não cole credenciais no terminal. Entre manualmente no perfil separado do piloto.
- Escolha explicitamente Garantia ou Devolução. A meta é abrir duas abas no navegador local, sem acionar impressão automática ou copiar documentos para o Lab Gold.
- Antes da integração, teste as duas opções com o portal e verifique se o número da nota consta nos dois resultados, se as abas são PDF direto e se o espelho corresponde ao tipo solicitado. As fixtures validam o comportamento do código, não a compatibilidade com a sessão autenticada da Grow. Se o portal não confirmar a nota, a loja, o tipo ou o PDF, mantenha o botão manual.
- Vincular ao Lab Gold depois por canal autenticado e escopo de loja; não usar o endpoint de status como transporte de documentos e não incluir PDFs em logs, relatórios ou banco.