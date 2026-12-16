import type { Catalog } from "../en";
import type { tuning } from "../en/tuning";

export const tuningBR: Catalog<typeof tuning> = {
  mergePolicyHint: {
    fast: "Um pull request atrás da branch padrão é mesclado com a própria CI verde, desde que o GitHub não aponte conflito. Ele só é testado de novo antes quando ele e os commits novos mudaram arquivos de dependência ou migrações, ou enquanto a branch padrão está vermelha. A CI da branch padrão continua sendo acompanhada depois de cada mesclagem, e uma mesclagem que a quebra é revertida.",
    strict:
      "Um pull request atrás da branch padrão sempre é atualizado e espera a CI passar de novo antes de ser mesclado, um pull request por vez. Isso custa uma execução completa de CI por mesclagem, então os pull requests esperam minutos em vez de segundos.",
  },
  merging: "Mesclagem",
  policyFastHelp: "Mescla com a própria CI verde. Mais rápido.",
  policyStrictHelp: "Testa de novo contra o código mais recente antes. Mais lento.",
  fast: "Rápida",
  strict: "Rigorosa",
  openPrs: "Pull requests abertos no máximo",
  openPrsHelp: "Termina estes antes de começar outros.",
  openPrsHint: "{{wip}} Vazio: o mesmo que Agentes ao mesmo tempo.",
  openPrsPlaceholder: "{{n}} (agentes)",
  requireCi: "Esperar a CI configurada",
  requireCiHelp:
    "O CodeDen pula a CI sozinho quando nenhum check se aplica. Check com falha sempre bloqueia a mesclagem.",
  watch: "Acompanhar a CI depois de mesclar (minutos)",
  watchHelp: "Uma falha nesse tempo reverte a mesclagem.",
  quality: "Checks de qualidade",
  qualityHelp: "O que um pull request precisa cumprir antes de estar pronto para mesclar.",
  splitHelp: "Trabalho maior é dividido. Vazio: sem limite.",
  maxLinesHint:
    "Lockfiles e arquivos gerados não contam. Acima do limite, o gerente do projeto divide o trabalho ou o aceita como uma mudança só (um esqueleto inicial, por exemplo). Nada fica esperando por você.",
  learnShort: "Os revisores anotam lições que os próximos agentes recebem.",
  auditShort: "Varredura opcional de segurança ou de dependências.",
  auditHint: "Roda no worktree do builder; um achado reprova o check de segurança.",
  basics: "Básico",
  basicsHelp: "A maioria dos projetos só precisa disto.",
  agentsHelp: "Quantos agentes trabalham ao mesmo tempo.",
  agentsHint: "O grupo que builders, revisores e o scout dividem.",
  autoMergeOn: "Mescla um pull request quando todos os checks passam.",
  autoMergeOff: "Desligado: todo pull request espera por você. Melhor para começar.",
  autoMergeHint:
    "Ligado, a fábrica mescla sozinha um pull request quando todos os checks passam. Trabalho deixado entrar de um autor não confiável sempre espera por você.",
  specApprovalShort: "Uma feature espera o seu OK no plano.",
  trustedHelp: "Só as issues deles são pegas. Um login do GitHub por linha.",
  trustedHelpLogin:
    "Só as issues deles são pegas, além de @{{login}}. Um login do GitHub por linha.",
  trustedHint:
    "A fábrica só pega issues que essas pessoas abrem, além da conta que o CodeDen usa no GitHub. Num repositório público qualquer pessoa pode abrir uma issue: as dos outros são ignoradas até você deixar uma entrar.",
  safety: "Segurança",
  safetyHelp: "Mantém a fábrica dentro dos limites.",
  protectedPathsShort: "Mudanças aqui sempre vêm para você. Um padrão por linha.",
  protectedPathsHint:
    "Padrões glob, além das áreas protegidas da visão. Um pull request que toca um deles sempre espera por você.",
  allowDeploysHelp: "Desligado: workflows, Dockerfiles e arquivos de hospedagem ficam protegidos.",
  pauseAfter: "Pausar depois de falhas seguidas",
  pauseAfterHelp: "Impede que uma configuração quebrada continue gastando.",
  pauseAfterHint:
    "A fábrica pausa depois desse número de checks de mesclagem com falha ou reversões seguidas. Retome pelo painel da fábrica.",
  mergesPerDay: "Mesclagens automáticas por dia",
  mergesPerDayHelp: "Depois disso, as mesclagens esperam o dia seguinte.",
  advancedSummary: "gastos, mesclagem, revisões, agentes",
  advancedSummaryDark: "gastos, mesclagem, revisões, agentes, o scout",
  steps: {
    revise: "Rodadas de revisão",
    checks: "Esperando a CI e os checks",
    review: "Revisão",
  },
  stepHelp: {
    queued: "Esperando na fila por um agente livre.",
    reproduce: "Um agente reproduz o bug com um teste ou sonda que falha.",
    analyze:
      "Um agente analisa a feature e escreve a spec. Com a aprovação de spec ligada, o tempo em que a spec espera por você também conta aqui.",
    implement: "O builder faz a mudança e abre um pull request.",
    review:
      "O pull request espera o veredito do revisor independente, ou a reconferência dos commits novos. Mudanças só de documentação, e qualquer mudança com a revisão desligada, pulam esta etapa.",
    revise:
      "De volta com o builder depois de uma revisão ou check de mesclagem reprovado, incluindo a espera por um agente livre, até a correção voltar para revisão.",
    checks:
      "A revisão passou ou foi pulada; os outros checks de mesclagem, quase sempre a CI, ainda estão rodando.",
    merge:
      "Todos os checks passaram: na fila de mesclagem ou esperando você mesclar, incluindo trabalho escalado, e depois acompanhando a CI da branch padrão após uma mesclagem automática.",
  },
  durations: "{{kind}}: total {{total}} · média {{average}} · mediana {{median}}",
  times: {
    range: {
      "7d": "7 dias",
      "30d": "30 dias",
      all: "Desde o início",
    },
    elapsed: "Decorrido",
    agent: "Tempo de agente",
    rangeText: {
      "7d": "nos últimos 7 dias",
      "30d": "nos últimos 30 dias",
      all: "ainda",
    },
    title: "Tempo por etapa",
    subtitle: "· para onde vai o tempo em cada pipeline, da espera por um agente até a mesclagem",
    pipeline: "Pipeline",
    rangeLabel: "Período",
    time: "Tempo",
    error: "Não foi possível carregar o tempo por etapa: {{message}}",
    none: "Nenhum trabalho de {{type}} {{range}}.",
    note: "Decorrido é o tempo entre entrar e sair de uma etapa; tempo de agente é o tempo em que os agentes do item trabalharam nela. Cada item conta uma vez por etapa, por mais que tenha voltado. O tempo antes do período não conta, e uma etapa ainda em andamento conta até agora. Itens de antes de a fábrica ter pipelines não contam.",
    step: "Etapa",
    items: "Itens",
    itemsTitle: "Itens que passaram tempo na etapa",
    total: "Total",
    totalTitle: "{{name}}, todos os itens juntos",
    average: "Média",
    averageTitle: "{{name}} por item",
    median: "Mediana",
    medianTitle: "{{name}} do item do meio",
    noItem: "Nenhum item passou tempo nesta etapa no período",
    nowTitle: "{{n}} nesta etapa agora",
    now: " · {{n}} agora",
    agentWorking: "Agente trabalhando",
  },
  budget: {
    dailyUsd: "Orçamento diário (US$)",
    dailyUsdHelp: "A fábrica pausa até o dia seguinte quando ele acaba.",
    spending: "Gastos",
    dailyTokens: "Orçamento diário (tokens)",
    dailyTokensHelp: "Opcional, junto do orçamento em US$.",
    noTokenLimit: "Sem limite de tokens",
    scope: "Contar todo o gasto do projeto",
    scopeHelp: "Desligado: só os agentes da própria fábrica contam.",
    itemUsd: "Teto por item (US$)",
    itemUsdHelp: "Um item que gasta isso para e espera por você.",
    itemUsdHint:
      "Opcional. Um item que chega ao teto para e espera por você; uma nova tentativa dá o mesmo valor de novo. Vazio: sem teto.",
    itemTokens: "Teto por item (tokens)",
    itemTokensHelp: "Opcional, junto do teto em US$.",
  },
  scout: {
    backlogOn:
      "O scout só começa uma rodada agendada quando {{low}} por classificação ou por um agente livre. Issues esperando dependências não contam. 0 desliga as rodadas agendadas: aí só Rodar o scout agora começa uma.",
    description:
      "Revisa o app contra a sua visão quando a fila está baixa e registra o trabalho que vale a pena.",
    lookWhen: "Procurar trabalho quando houver menos de",
    lookOff: "0: só Rodar o scout agora começa uma rodada.",
    lookHelp_one: "issue esperando um agente.",
    lookHelp_other: "issues esperando um agente.",
    interval: "Intervalo de revisão (horas)",
    intervalHelp: "Quanto esperar depois de uma rodada vazia.",
    intervalHint:
      "Depois de uma rodada vazia, o scout espera esse tempo. Ele pode reabastecer um backlog baixo mais cedo depois de registrar trabalho ou de uma mesclagem. {{rest}}",
    intervalOff: "As rodadas agendadas ficam desligadas enquanto o limite for 0.",
    intervalWaits: "Ele também espera até que {{low}}.",
    issuesHelp: "O máximo que registra de uma vez; muitas vezes menos.",
    areasHelp: "Revisores focados, como segurança ou UX. 0: nenhum.",
    agent: "Agente do scout",
    agentHelp: "Roda o scout e os revisores de área.",
  },
  autoProvider: "Automático: o provedor do projeto",
  agents: {
    effortNote:
      "Esforço e velocidade só valem no provedor e no modelo escolhidos aqui: o trabalho que cai para outro provedor roda no padrão daquele modelo.",
    description:
      "Quem constrói e quem revisa. O automático escolhe bem para a maioria dos projetos.",
    builderHelp: "Corrige bugs e constrói funcionalidades.",
    builderHint: "Automático: o provedor do projeto e o modelo padrão dele. {{effort}}",
    builderAuto: "Automático: o provedor do projeto",
    docsHelp: "Escreve mudanças de documentação. Um modelo mais barato costuma bastar.",
    docsHint:
      "Construções de itens de documentação (READMEs, guias, comentários). Igual ao construtor: elas usam o provedor, o modelo e o esforço do construtor. Construções de funcionalidades e bugs sempre usam os do construtor. {{effort}}",
    sameAsBuilder: "Igual ao construtor",
    reviewerHelp: "Confere cada pull request. Funciona melhor num provedor diferente.",
    reviewerHint:
      "Um revisor em um provedor diferente do construtor dá a revisão mais independente. Automático: um provedor diferente do construtor. Provedores desconectados, antigos demais para rodar ou no limite de uso são pulados. {{effort}}",
    reviewerAuto: "Automático: um provedor diferente do construtor",
    fallbackLabel: "Se o revisor não puder rodar",
    fallbackHelp: "O provedor dele está desconectado, no limite ou falhando.",
  },
  review: {
    label: "Revisar pull requests",
    help: "Um segundo agente confere cada um antes do merge.",
    rounds: "Rodadas de revisão",
    roundsHint:
      "Quantas vezes o revisor pode revisar um pull request: a primeira revisão e mais uma depois de cada revisão de código que ele pediu. Se ele ainda pedir mudanças na última rodada, o item falha. 0 desliga as revisões.",
    fix: "Rodadas de correção",
    fixHelp: "Tentativas de corrigir verificações que falharam antes de o item falhar.",
    fixHint:
      "Quantas vezes o construtor pode corrigir um pull request depois que a CI ou uma verificação de merge falha. As mudanças pedidas pela revisão também contam. Depois disso o item falha, e você pode rodá-lo de novo pela página dele.",
    hint: "Um agente revisor independente confere cada pull request, e a aprovação dele é uma verificação de merge. Desligado: {{off}}",
    roundsHelp: "Revisões por pull request antes de ele falhar.",
    off: "As revisões estão desligadas.",
  },
};
