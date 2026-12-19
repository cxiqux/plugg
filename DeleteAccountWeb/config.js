// Configuração da página de exclusão de conta. Revise antes de publicar (ver README.md).
window.EXCLUIR_CONTA_CONFIG = {
  // URL da DriverAppAPI, sem barra no fim. Em produção, sempre https.
  apiUrl: 'http://localhost:3000',
  // public_client_id do tenant RecarPlug (tabela tenant). Vai no header X-Client-Id.
  clientId: 'plugga-demo',
  // Link do atendimento para quem não tem mais acesso ao celular cadastrado. Vazio esconde a linha.
  supportUrl: '',
  supportLabel: 'Fale com o atendimento',
  // Link da política de privacidade. Vazio esconde o link do rodapé.
  privacyUrl: '',
};
