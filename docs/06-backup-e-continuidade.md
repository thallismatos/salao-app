# Backup, restauração e chaves

Em caso de falha, siga o [procedimento de falha de backup](15-procedimento-falha-backup.md).

## Backup automático
O servidor faz uma cópia consistente do banco (SQLite `VACUUM INTO`) a cada `BACKUP_EVERY_HOURS` (padrão 24) em `BACKUP_DIR` e guarda as últimas `BACKUP_KEEP` (padrão 14). Defina `BACKUP_DIR` para um volume **diferente** do disco dos dados, e copie periodicamente para fora da máquina (snapshot da hospedagem, `rclone`, `rsync`).

Com `SALAO_CHAVE` ativa, os dados pessoais das clientes dentro do backup já saem criptografados. E-mails e nomes de salão não são criptografados no banco (são necessários para entrar), então proteja o volume de backups.

## Testar a restauração (faça 1 vez por trimestre)
1. `node --no-warnings scripts/admin.mjs backup /tmp/teste.db`
2. Em outra pasta: `DATA_DIR=/tmp/restaura node --no-warnings scripts/admin.mjs restaurar /tmp/teste.db` (use a mesma `SALAO_CHAVE`).
3. Suba o servidor com `DATA_DIR=/tmp/restaura`, entre com uma conta e confira clientes e atendimentos.

Para ensaiar o fluxo com dados fictícios e uma cópia em diretório separado, execute `node --no-warnings --test --test-name-pattern "backup criptografado" tests/admin-cli.test.mjs`. O teste usa uma chave temporária e verifica integridade, leitura dos dados restaurados e rejeição de uma chave incorreta. Ele não acessa armazenamento externo.

## Restaurar em produção
Pare o servidor, rode `scripts/admin.mjs restaurar <arquivo>` e inicie o servidor. O comando recusa rodar com o banco em uso e guarda o banco anterior em `salao.db.antes-da-restauracao-<data>`.

Atenção: os aparelhos **não** reenviam o que já tinham sincronizado depois do backup. Esses registros continuam no aparelho, mas não voltam sozinhos para o servidor. Antes de restaurar, exporte os dados de um aparelho atualizado.

## Chave de criptografia (`SALAO_CHAVE`)
- Gerar: `node scripts/admin.mjs gerar-chave` (64 caracteres hexadecimais).
- Guarde **em dois lugares separados do servidor** (gerenciador de senhas e cofre da hospedagem). **Sem a chave, os dados das clientes não podem ser recuperados**, nem dos backups.
- Ligar em banco existente: defina a variável e inicie; os dados em texto puro são criptografados na abertura (ou rode `scripts/admin.mjs criptografar`). Faça backup antes.
- Troca de chave: o CLI não oferece importação de contas nem rotação automática. Preserve a chave anterior e um backup validado em local seguro. Planeje e teste a migração em ambiente isolado antes de trocar a chave em produção.

## Continuidade
Meta operacional a validar em simulação: recuperar em até 4 horas e limitar a perda a 24 horas. Alterações já sincronizadas após o backup não são reenviadas automaticamente. Preserve uma exportação atualizada antes da restauração.
