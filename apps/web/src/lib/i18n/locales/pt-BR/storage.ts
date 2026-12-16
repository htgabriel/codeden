import type { Catalog } from "../en";
import type { storage } from "../en/storage";

export const storageBR: Catalog<typeof storage> = {
  titles: {
    pin: "Fixar",
    unpin: "Desafixar",
    save: "Salvar e liberar",
    returnBox: "Devolver ao pool",
    backupBox: "Fazer backup e apagar o Box",
    release: "Liberar",
    finish: "Encerrar e liberar",
    retire: "Aposentar branch",
    wake: "Retomar",
    pause: "Pausar",
    restore: "Restaurar",
  },
  reasons: {
    returnBox:
      "Para esta tarefa, confere um backup Git no servidor e limpa o checkout limpo. O Box pausado mantém o login, as ferramentas e os outros arquivos para a próxima tarefa confiável. Pode haver cobrança de armazenamento.",
    release:
      "As pastas limpas são conferidas de novo antes de serem removidas. As conversas e as referências de recuperação continuam disponíveis.",
    backupBox:
      "Para a sessão e salva no servidor o histórico Git, os checkpoints e os arquivos staged, unstaged e não rastreados. Confira antes se há segredos nos arquivos. Depois da conferência, o Box inteiro é apagado. Arquivos fora do checkout, o histórico do provedor e as configurações de execução se perdem. Restaurar inicia um novo Box cobrado.",
    save: "Guarda os arquivos staged, unstaged e não rastreados como objetos Git nesta máquina. Confira se há segredos antes de salvar. A saída de build ignorada é descartada.",
    retire:
      "Remove a branch local conferida e mantém a referência de recuperação protegida. As branches remotas não são tocadas.",
    restore: "Recria o checkout salvo e roda os comandos de preparo aprovados.",
    wake: "Liga este runner. Pode haver cobrança da nuvem.",
    pause: "Para este runner e mantém o disco.",
    finish: "Para a sessão e libera o checkout limpo. A conversa continua disponível.",
    pin: "Mantém este espaço de trabalho até ser desafixado.",
    unpin: "Aplica a política de retenção a este espaço de trabalho.",
  },
  other: "Outro",
  completed: "{{title}} · {{done}} de {{total}} concluídas",
  title: "Armazenamento e runners",
  description:
    "Liberar um espaço de trabalho mantém a conversa. Retome para restaurar a revisão salva.",
  usedOf: "{{used}} de {{budget}} GiB",
  measuring: "Medindo o armazenamento…",
  free: "{{size}} livres",
  refresh: "Atualizar o inventário",
  low: "O armazenamento está acabando. Libere as pastas conferidas antes de iniciar mais tarefas.",
  logical:
    "O tamanho lógico inclui arquivos compartilhados. O espaço realmente recuperado pode ser menor.",
  breakdown:
    "Histórico {{history}} · Artefatos {{artifacts}} · Lixeira {{trash}} · Backups de Box {{backups}}",
  refs: "{{branches}} branches locais de tarefa · {{checkpoints}} referências de checkpoint",
  usage: {
    minutes: "{{backend}} · {{minutes}} min neste mês",
    estimated: " · estimado em US$ {{usd}}",
    noRate: " · sem taxa de custo definida",
    cpu: " · {{seconds}} segundos de CPU observados",
    observed: " · computação observada US$ {{usd}}",
    incomplete: " · dados de cobrança incompletos",
  },
  boxes: {
    current: "Upstash · {{count}} Boxes atuais · no total",
    cpuNone: "CPU indisponível",
    cpu: "{{seconds}} segundos de CPU",
    costNone: "custo de computação indisponível",
    cost: "computação informada US$ {{usd}}",
    removed: "Box removido.",
    removeFailed: "Não foi possível remover o Box.",
    title: "Boxes privados",
    description:
      "Tarefas novas ganham um Box dedicado por padrão. Ligue o reúso só para repositórios confiáveis. Cada tarefa ganha um checkout novo, mas outros arquivos, ferramentas e logins naquele disco podem sobreviver.",
    intro:
      "Arquive uma tarefa pessoal limpa ou devolva-a pela lista de espaços de trabalho. Com a limpeza ligada, builds confiáveis arquivados voltam sozinhos para um pool separado da fábrica, que exige credenciais no servidor. Discos pausados podem custar dinheiro. Desligar o reúso mantém os Boxes existentes.",
    addProject: "Adicione um projeto do GitHub para escolher onde reusar Boxes.",
    personal: "Pessoal",
    trusted: "Builds confiáveis",
    checked: " · conferido em {{at}}",
    held: "Inspecione este Box na Upstash antes de apagá-lo. O CodeDen não conseguiu conferir uma passagem segura.",
    outdated:
      "Este Box roda uma versão anterior. Apague-o para liberar capacidade para um runner novo.",
    confirm:
      "Apagar de vez o Box inteiro, incluindo os arquivos restantes e o login? Os backups do servidor continuam disponíveis.",
    delete: "Apagar de vez",
    deleteBox: "Apagar o Box…",
  },
  unknown: "{{count}} recursos não conferidos mantidos",
  aria: {
    scope: "Projeto e backend",
    state: "Estado do espaço de trabalho",
    sort: "Ordenar espaços de trabalho",
  },
  filter: {
    allProjects: "Todos os projetos",
    live: "No disco",
    ready: "Pronto para liberar",
    protected: "Protegido",
    saved: "Salvo",
    all: "Todos",
    size: "Maiores",
    time: "Mais antigos",
    reason: "Motivo",
  },
  freeVerified: "Liberar o espaço conferido ({{count}})",
  noMatch: "Nenhum espaço de trabalho corresponde a esta visão.",
  showMore: "Mostrar mais",
  recent: {
    title: "Liberações recentes",
    description: "Os dez últimos espaços de trabalho liberados que não foram restaurados.",
    backup: "Backup Git · ",
  },
  row: {
    noBranch: "Sem branch",
    copyBranch: "Copiar a branch",
    branchCopied: "Branch copiada",
    signIn: "Entre no Codex em {{name}}",
    signInHelp:
      "No Console da Upstash, abra este Box e escolha Terminal. Rode o comando abaixo e siga o link da OpenAI. Não compartilhe o código. Esta tarefa começa sozinha depois do login.",
    commandCopied: "Comando copiado",
    copyCommand: "Copiar o comando de login",
    eligible: " · Liberável em {{at}}",
    history: "Histórico de limpeza",
    inspect: "Ver as mudanças",
    pathCopied: "Caminho copiado",
    copyPath: "Copiar o caminho",
  },
  preview: {
    restoreBox:
      "Cria um novo Box da Upstash e restaura o checkout Git salvo. Pode haver cobrança da nuvem. O CodeDen mantém esta conversa. O provedor começa uma sessão nova.",
    cancel: "Cancelar",
    working: "Trabalhando…",
  },
  policy: {
    fields: {
      afterDays: "Liberar espaços de trabalho limpos após inatividade (dias)",
      mergedMinutes: "Carência depois da mesclagem (minutos)",
      budgetGiB: "Orçamento de espaço local (GiB)",
      reserveGiB: "Reserva de disco livre (GiB)",
      idleMinutes: "Pausar runners ociosos depois de (minutos)",
      maxRunners: "Runners simultâneos por backend",
      poolSize: "Boxes por projeto, provedor e pool",
      maxRetained: "Runners mantidos por backend",
      hourlyUsd: "Custo estimado do Box por hora (US$)",
      monthlyUsd: "Limite mensal de Box para novos inícios (US$, zero desliga)",
    },
    title: "Retenção e execução",
    description:
      "O CodeDen confere a cada cinco minutos. Pull requests abertos mantêm as branches. Trabalho fixado ou incerto fica no disco.",
    cleanup: "Liberar espaços de trabalho inativos",
    cleanupHelp: "Arquivar ainda tenta uma liberação segura imediata.",
    retire: "Aposentar branches locais mescladas",
    retireHelp:
      "Depois de {{days}} dias, só branches criadas pelo CodeDen com uma referência de recuperação conferida entram.",
    deviceLogin: "Permitir login pelo dispositivo num Box privado",
    deviceLoginHelp:
      "Para tarefas do Codex iniciadas à mão sem uma chave delegada. Use Entrar na tarefa ou em Boxes privados. O login fica naquele Box até o logout ou a exclusão. Qualquer pessoa com acesso ao Box pode usá-lo. Cada Box novo precisa do próprio login.",
    backups: "Fazer backup e apagar os Boxes limpos da fábrica",
    backupsHelp:
      "Com a limpeza ligada, arquiva no servidor as tarefas terminadas da fábrica e apaga o Box depois de um ensaio de restauração conferido. Arquivos fora do Git e as sessões do provedor se perdem. Os outros Boxes ociosos pausam e mantêm os discos.",
    remoteOnly: "Exigir um runner para todos os papéis",
    remoteOnlyHelp:
      "Vale para o orquestrador, os gerentes de projeto e os agentes. Tarefas existentes em outros backends não rodam. Configure as credenciais do provedor no servidor. O uso da nuvem pode gerar cobrança.",
    backend: "Backend exigido",
    defaults: "Padrão do projeto",
  },
};
