# Plano de resposta a incidentes de segurança

> Rascunho. Confirme com advogado(a) os prazos e o formato de comunicação vigentes da ANPD (Resolução CD/ANPD nº 15/2024, que fixa em regra 3 dias úteis para comunicar incidente com risco ou dano relevante).

## Exemplos
Acesso indevido ao servidor ou ao banco, senha de salão vazada, backup perdido ou exposto, chave de criptografia vazada, bug que mostra dados de uma conta em outra, celular roubado com sessão aberta.

## Papéis
- **Responsável pelo incidente:** [nome e telefone]. Substituta: [nome].
- **Contato com a ANPD / encarregado(a):** [nome, e-mail].
- **Suporte da hospedagem:** [contato].

## Passo a passo
1. **Detectar e registrar** (anote data/hora de cada ação). Fontes: alerta (`ALERT_WEBHOOK_URL`), `/api/metricas`, logs, relato de usuária.
2. **Conter (primeiras horas)**
   - Encerrar todas as sessões: `node --no-warnings scripts/admin.mjs revogar-sessoes`
   - Se a chave de criptografia vazou: gerar nova chave e recriptografar (ver docs/06).
   - Se houve invasão do servidor: isolar a máquina, preservar logs e backups, trocar segredos (`SALAO_CHAVE`, `METRICS_TOKEN`, credenciais da hospedagem).
   - Corrigir a falha e publicar a correção.
3. **Avaliar** o que foi exposto, de quantas contas e clientes, por quanto tempo, e se havia criptografia. Use o histórico: `scripts/admin.mjs auditoria <email>`.
4. **Decidir se há risco ou dano relevante** aos titulares (dados financeiros, identificação, volume, facilidade de uso indevido).
5. **Comunicar**
   - Salões afetados (controladores dos dados das clientes): sem demora, com o modelo abaixo.
   - ANPD e titulares, quando houver risco ou dano relevante, no prazo regulamentado. O controlador é quem comunica; a operadora deve avisar o controlador imediatamente.
6. **Recuperar** Se necessário, pare o servidor e execute `node --no-warnings scripts/admin.mjs restaurar <arquivo-de-backup>`. Siga o [guia de backup](06-backup-e-continuidade.md) para conferir a integridade antes de reativar o servidor.
7. **Aprender:** relatório em até 15 dias com causa raiz, linha do tempo e ações; atualizar testes e este plano.

## Modelo de comunicação ao salão
> Assunto: Incidente de segurança no Meu Salão
> Em [data/hora] identificamos [o que aconteceu]. Dados envolvidos: [quais]. Contas/clientes afetados: [quantos]. O que já fizemos: [contenção]. O que recomendamos que você faça: [trocar senha, avisar clientes etc.]. Contato: [nome, e-mail, telefone]. Enviaremos atualização até [data].

## Conteúdo mínimo para a ANPD
Descrição da natureza e categorias dos dados; número de titulares; medidas técnicas de proteção; riscos; motivos da demora (se houver); medidas de reversão ou mitigação; contato do encarregado.

## Treino
Simule uma vez por ano: perda de celular com sessão aberta e restauração de backup em máquina limpa.
