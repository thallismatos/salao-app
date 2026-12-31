# Segurança: controles implementados e modelo de ameaças

## Mapa de controles
| Área | Controle | Onde |
|---|---|---|
| 2º fator | TOTP (RFC 6238) para a dona, segredo criptografado com a chave do servidor, código de uso único, 8 códigos de reserva; exigido também na recuperação de senha | `server/totp.js` |
| Senhas | scrypt com sal aleatório; mínimo 8 caracteres | `server/auth.js` |
| Sessão | Token aleatório de 256 bits, guardado só como SHA-256 no servidor, validade de 90 dias, encerrável (sair de todos, troca de senha) | `server/server.js` |
| Recuperação | Código de 100 bits, só o hash no servidor, uso único, exige o e-mail | idem |
| Força bruta | Limite por IP e **bloqueio por conta** (6 erros, espera crescente de 5 a 60 min); recuperação tem limite próprio | idem |
| Papéis | Dona e funcionária. A funcionária não lê gastos, não altera ajustes, não apaga clientes nem atendimentos, não acessa conta, equipe, histórico nem exclusão (regras aplicadas no servidor, com testes). Troca obrigatória da senha inicial; desativar ou remover encerra as sessões | `server/server.js`, `tests/seguranca.test.mjs` |
| Isolamento | Toda consulta filtra por `usuario_id`; testado com duas contas | `server/store.js`, `tests/` |
| SQL | Somente consultas parametrizadas | `server/store.js` |
| XSS | `script-src 'self'` (sem scripts inline), conteúdo inserido com `textContent`; teste automático com payload | CSP, `tests/e2e.mjs` |
| CSRF | Autenticação por cabeçalho `Authorization` (sem cookies): navegador não envia credencial sozinho | design |
| Transporte | HTTPS pelo proxy; HSTS e redirecionamento (`FORCE_HTTPS`) | `server/server.js`, `Caddyfile` |
| Cabeçalhos | CSP, nosniff, no-referrer, X-Frame-Options, COOP/CORP, Permissions-Policy | idem |
| Repouso | AES-256-GCM nos dados pessoais (`SALAO_CHAVE`) | `server/cripto.js` |
| Exclusão | Lápide sem dados; expurgo diário; excluir conta em cascata | `server/store.js` |
| Auditoria | Eventos de segurança por conta, IP truncado, retenção 180 dias | tabela `auditoria` |
| Logs | JSON, sem senha, sem tokens nos caminhos, IP truncado | `server/server.js` |
| Monitoramento | `/api/saude`, `/api/metricas` (com token), alertas por webhook | idem |
| Backups | Automáticos e rotacionados | [guia de backup](06-backup-e-continuidade.md) |
| Administração | Sem painel web; scripts locais no servidor | `scripts/admin.mjs` |
| Dependências | Sem dependências de produção de terceiros declaradas; ferramentas de desenvolvimento listadas em `package.json`; requisito Node em `.nvmrc`/`engines` e imagem Docker baseada em Node | `package.json`, `Dockerfile`, `package-lock.json` |

## Ameaças consideradas
| Ameaça | Mitigação | Risco restante |
|---|---|---|
| Alguém adivinha o link do cartão (`/c/token`) | Token de 16 caracteres aleatórios (~80 bits), limite por IP | Quem recebe o link vê o cartão; o link não dá acesso a telefone |
| Celular perdido com app aberto | "Sair de todos os aparelhos"; "Sair e limpar este aparelho" | Dados locais ficam sem criptografia até a pessoa sair. Use bloqueio de tela |
| Vazamento do arquivo do banco | Dados pessoais criptografados; e-mail e nome do salão não | Sem a chave, não lê; com a chave vazada, lê |
| Dono do servidor (operador) lê dados | Requer a chave; processo e acessos devem ser limitados | Confiança no operador (contrato, docs/05) |
| Cliente cadastra nome com HTML/script | Texto puro em toda a interface; CSP | — |
| Spam no cadastro pelo QR | 8 cadastros/hora por IP e 200/dia por salão | Um salão pode receber cadastros falsos |
| Proxy mal configurado deixa forjar IP | `TRUST_PROXY=N` usa o N-ésimo IP do fim da lista | Configurar corretamente |
| Perda da chave de criptografia | Guardar em 2 lugares | Perda = perda dos dados |

## Itens ainda não cobertos (conhecidos)
- Funcionárias veem o histórico de valores dos atendimentos (necessário para atender); os gastos e o resumo do mês ficam só com a dona.
- O histórico registra um resumo das ações da equipe (por exemplo, "atendimentos +2 ~1"), não cada edição.
- Dados locais no aparelho não são criptografados.
- Limites de uso ficam na memória (reiniciam com o servidor).
- Sem rotação automática da chave.
- Sem teste de invasão feito por terceiros.


## Revisão geral (v4.1)
- **Corrigido:** um pedido com corpo acima do limite respondia 413, mas o registro do log tentava ler o endereço de um socket já fechado e derrubava o processo (negação de serviço por um único pedido). Agora o endereço é lido no início e há teste de regressão.
- **Links públicos novos** (`/m/…`, `/api/publico/horario/…`): token de 16 caracteres, limite de 60 acessos por hora por endereço e 200 ações por dia por salão, logs com token mascarado, sem dados pessoais na resposta.
- **Pedidos com sinal vencido** são cancelados pelo servidor, para não segurar horários indefinidamente.
- **Pendências conhecidas:** limites de uso ficam em memória (zeram ao reiniciar); a funcionária grava clientes e horários direto pelo servidor; sem teste de invasão por terceiros.
