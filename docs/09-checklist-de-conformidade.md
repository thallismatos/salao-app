# Checklist de conformidade e auditoria (40 itens)

Legenda: ✅ feito no código/documentos · 🟡 parcial · ⛔ depende de você (ação fora do código) · — não se aplica hoje.
Reaudite a cada trimestre: leia as colunas "Como verificar".

| # | Item | Status | Evidência / como verificar |
|---|---|---|---|
| 1 | Autenticação segura | ✅ | scrypt, sessão com hash, bloqueio por conta, recuperação e **verificação em dois fatores (TOTP)** com códigos de reserva; testada contra o vetor da RFC 6238 |
| 2 | Controle de acesso | ✅ | Isolamento entre contas e perfis dona/funcionária aplicados no servidor; 5 testes de equipe. Ações da equipe e exclusões de clientes ficam no histórico |
| 3 | Criptografia de dados | ✅ | AES-256-GCM para dados pessoais no servidor quando `SALAO_CHAVE` está ativa. Verifique com `node --no-warnings --test --test-name-pattern "criptografados em disco" tests/seguranca.test.mjs`. ⛔ Verificar a chave em produção. Dados locais no aparelho não são criptografados pelo app. |
| 4 | HTTPS / TLS | 🟡 | HSTS, redirecionamento e Caddy prontos. ⛔ publicar com domínio |
| 5 | Hashing de senhas | ✅ | `server/auth.js` |
| 6 | SQL injection | ✅ | só consultas parametrizadas; `grep -n 'q(`' server/store.js` |
| 7 | XSS / CSRF | ✅ | CSP, `textContent`, teste e2e de payload; CSRF não se aplica (sem cookies) |
| 8 | Rate limiting | ✅ | 12 limites + bloqueio por conta; IP via `TRUST_PROXY=N` |
| 9 | Proteção de APIs | ✅ | validação, limite de tamanho, 404 uniforme, métricas protegidas |
| 10 | Auditoria de dependências | ✅ | Sem dependências de produção de terceiros declaradas; ferramentas de desenvolvimento/teste conferidas no lockfile; CI executa verificação de dependências e cobertura. |
| 11 | Política de Privacidade | ✅ | `/privacidade`. ⛔ preencher empresa e revisar com advogado(a) (`LEGAL_REVISADO=true` tira o aviso) |
| 12 | Bases legais | ✅ | docs/01 e tabela na política |
| 13 | Minimização | ✅ | nome e WhatsApp por padrão; ficha com cuidados de saúde e fotos só se a cliente concordar; página pública sem telefone; IP truncado; tokens dos links guardados só como hash |
| 14 | Finalidades documentadas | ✅ | docs/01 e política |
| 15 | Gestão de consentimento | ✅ | data, canal, versão e texto; revogação pela cliente |
| 16 | Política de cookies | ✅ | `/cookies` (o app não usa cookies) |
| 17 | Direitos dos titulares | ✅ | botões no cartão; tela Privacidade; docs/03 |
| 18 | Exclusão de dados | ✅ | lápide sem dados; excluir conta; testes |
| 19 | Retenção | ✅ | docs/02; expurgo diário; aviso de clientes inativas |
| 20 | Contratos com operadores | 🟡 | modelo em docs/05. ⛔ assinar e conferir a hospedagem |
| 21 | Termos de Uso | ✅ | `/termos`. ⛔ revisar com advogado(a) |
| 22 | Transparência de preços | — | regras em docs/08 |
| 23 | Cobranças transparentes | — | docs/08 |
| 24 | Cancelamento de assinaturas | — | docs/08 e Termos; excluir conta já existe |
| 25 | Política de reembolso | — | docs/08 e Termos |
| 26 | Identificação do fornecedor | 🟡 | variáveis `EMPRESA_*` nas páginas. ⛔ preencher |
| 27 | Publicidade transparente | — | docs/08 |
| 28 | Depoimentos autênticos | — | docs/08; exemplos sempre rotulados |
| 29 | Licenças de uso | ✅ | `LICENSE` para o código do projeto. Dependências de desenvolvimento e suas licenças diretas estão em [docs/licencas.md](licencas.md). Confira também as dependências transitivas no lockfile antes de distribuir. |
| 30 | Transparência sobre IA | ✅ | política declara que não há IA; docs/08 |
| 31 | Backups automatizados | ✅ | rotina diária, rotação, teste "backup automático". ⛔ copiar para fora da máquina |
| 32 | Logs seguros | ✅ | JSON sem dados pessoais, auditoria por conta |
| 33 | Monitoramento de ameaças | ✅ | `/api/saude`, `/api/metricas`, alertas via webhook. ⛔ configurar `ALERT_WEBHOOK_URL` e um monitor externo |
| 34 | Resposta a incidentes | ✅ | docs/04 e `scripts/admin.mjs revogar-sessoes` |
| 35 | Notificação de incidentes | ✅ | docs/04 (modelos). ⛔ definir responsável e encarregado |
| 36 | Testes de segurança | ✅ | 15 testes de segurança + e2e. ⛔ teste de invasão externo, quando houver clientes pagantes |
| 37 | Revisão de código | 🟡 | Template de pull request com checklist e CI ativos. ⛔ solicitar revisão independente de outra pessoa antes de integrar mudanças relevantes na branch principal |
| 38 | Privilégios administrativos | ✅ | sem painel web; scripts locais; container sem root; funcionárias sem acesso a conta, equipe e exclusão |
| 39 | Gestão de vulnerabilidades | ✅ | `SECURITY.md`, `.nvmrc`, CI com versão fixa de Node. ⛔ atualizar o Node a cada patch de segurança |
| 40 | Auditoria de conformidade | 🟡 | este checklist. ⛔ rodar trimestralmente e registrar a data abaixo |

## Registro de auditorias
| Data | Quem | Resultado / pendências |
|---|---|---|
| 2026-12-14 | Autoauditoria inicial | Itens ✅ implementados no código; pendências marcadas com ⛔ |
| 2026-12-15 | Autoauditoria após 2FA e trilha de ações | Sem mudança de nota; riscos de login e de rastreabilidade reduzidos |
| 2026-12-15 | Autoauditoria após conta de funcionária | Item 2 passou a ✅; nota 9,2/10 pelo código e documentos; 8,2/10 contando como pendentes as ações que dependem da operação |
