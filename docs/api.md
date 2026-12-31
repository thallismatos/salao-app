# API HTTP

O contrato está em [openapi.json](openapi.json), no formato OpenAPI 3.1. Consulte cada operação em `paths` para parâmetros, corpo, respostas e exemplos fictícios. `x-source` aponta para o handler e `x-max-body-bytes` informa o limite de leitura quando aplicável. O arquivo é gerado por `scripts/gerar-openapi.mjs`.

## Origem e acesso

- `server/server.js` despacha as rotas de sistema e aparelhos e encaminha as demais aos handlers.
- `server/contas-equipe.js` implementa conta, sessão, segundo fator e equipe.
- `server/sincronizacao.js` recebe mudanças e devolve o resultado de sincronização. As regras e a paginação ficam em `server/store.js`.
- `server/paginas-publicas.js` implementa os links de cartão, presente, recibo, salão e agendamento.

As operações privadas usam `Authorization: Bearer <token>` obtido em `POST /api/entrar` ou `POST /api/cadastro`. Operações da dona recusam sessões de funcionária. `GET /api/metricas` usa o cabeçalho `X-Metricas-Token` e retorna 404 quando o token não confere ou não está configurado. Os links públicos usam segredos no próprio caminho. Trate tokens e códigos de recuperação como credenciais.

## Formato e erros

`server/http.js` lê o corpo como JSON, aplica o limite de bytes e produz respostas JSON com `Cache-Control: no-store`. O leitor não exige um `Content-Type` específico. Corpo vazio vira objeto vazio. JSON inválido gera 400 e excesso de tamanho gera 413. Fotos públicas são JPEG e têm cache próprio.

Erros têm a forma `{"erro":"mensagem"}`. Alguns erros incluem `precisa2fa` ou dados de conflito, conforme a operação. A especificação descreve as condições e mostra mensagens representativas. As respostas de erro não incluem data e hora em campo próprio. O servidor registra requisições e contadores em `server/server.js`.

Os limites de taxa descritos nas operações são os dos handlers com limites ativos. Os contadores são locais ao processo. O login e a recuperação também podem sofrer bloqueio por conta em `server/seguranca-operacional.js`. Uma requisição pode receber 429 antes de chegar à validação do corpo.

Com `FORCE_HTTPS` ativo, o servidor pode responder 308 com `Location` antes do handler. `/api/saude` é exceção. O reconhecimento de HTTPS por cabeçalho depende de `TRUST_PROXY`, conforme `server/server.js`.

## Exemplos locais

Com o servidor local em execução, criar uma conta de teste quando o cadastro estiver aberto e entrar com ela.

```sh
curl -i http://localhost:8080/api/saude
curl -i http://localhost:8080/api/cadastro -H 'Content-Type: application/json' -d '{"email":"ana@exemplo.com","senha":"senha-segura-123","salao":"Studio Ana","aceite":true}'
curl -i http://localhost:8080/api/entrar -H 'Content-Type: application/json' -d '{"email":"ana@exemplo.com","senha":"senha-incorreta"}'
```

As respostas esperadas são 200 com `{"ok":true}`, 201 com sessão e código de recuperação, e 401 com `{"erro":"E-mail ou senha incorretos"}`. O segundo comando cria uma conta e o terceiro conta uma tentativa de login. Use um ambiente de teste.

## Manutenção e validação

```sh
npm run openapi
node scripts/gerar-openapi.mjs --check
npm run test:openapi
node scripts/renderizar-openapi.mjs > api-local.html
```

Após alterar um handler, ajuste `scripts/gerar-openapi.mjs`, gere o JSON e execute os testes. `npm run check` verifica a atualização do arquivo e a integração contínua executa `test:openapi`. Os testes conferem a correspondência com as rotas, exemplos e esquemas, respostas de todas as operações com entradas de teste e alguns fluxos de sucesso. Os cenários de domínio e autenticação adicionais estão na suíte `npm test`.

O último comando gera uma página HTML local com as operações e os exemplos. Abra o arquivo no navegador ou use um leitor compatível com OpenAPI 3.1 para consultar o JSON. O repositório não serve uma interface Swagger dedicada.
