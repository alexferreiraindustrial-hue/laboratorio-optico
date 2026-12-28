// Clientes das vendedoras: grupos, prioridade de contato e mensagens de WhatsApp.
// Cada cliente recebe uma combinação diferente de frases, para as mensagens não saírem iguais.

export type OutreachStatus = "pendente" | "avisado" | "respondeu" | "vaivir" | "comprou" | "naoquer" | "semzap";
export type OutreachSegment = "sumido" | "troca" | "esfriou" | "recente" | "nunca";
export type CampaignKey = "natal" | "anonovo" | "promo" | "colecao" | "maes" | "namorados" | "pais" | "aulas";

export type OutreachSettings = {
  campaign: CampaignKey;
  promo: string;
  store_label: string;
  daily_ideal: number;
  daily_max: number;
  gap_seconds: number;
  /** Ano que conta como compra recente (2026). Antes disso, a compra já não é recente. */
  recent_year: number;
};

/** Cliente da planilha aberta no navegador. Não é gravado no servidor. */
export type OutreachCustomer = {
  id: string;
  code: string;
  name: string;
  ddd: string | null;
  phones: string[];
  whatsapp: string | null;
  buys: Record<string, number>;
  total: number;
  last_year: number | null;
  status: OutreachStatus;
  note: string | null;
  /** Último dia em que recebeu mensagem (yyyy-mm-dd), vindo do registro sem dados do cliente. */
  last_sent: string | null;
  /** Dias em que recebeu mensagem (até os 10 últimos), mesmo de planilhas anteriores. */
  sent_days: string[];
  /** Dia em que a situação (respondeu, vai vir…) foi marcada. */
  status_day: string | null;
};

export const STATUS_INFO: Record<OutreachStatus, { label: string; tone: string }> = {
  pendente: { label: "Não avisado", tone: "muted" },
  avisado: { label: "Avisado", tone: "info" },
  respondeu: { label: "Respondeu", tone: "warn" },
  vaivir: { label: "Vai vir na loja", tone: "gold" },
  comprou: { label: "Comprou", tone: "ok" },
  naoquer: { label: "Não quer receber", tone: "late" },
  semzap: { label: "Sem WhatsApp", tone: "muted" },
};
export const STATUS_ORDER: OutreachStatus[] = ["pendente", "avisado", "respondeu", "vaivir", "comprou", "naoquer", "semzap"];

export const SEGMENT_INFO: Record<OutreachSegment, { label: string; short: string }> = {
  sumido: { label: "Sumidos (3 anos ou mais)", short: "Sumido" },
  troca: { label: "Hora de trocar (2 anos)", short: "Hora de trocar" },
  esfriou: { label: "Compraram no ano passado, já não é recente", short: "Mais de 1 ano" },
  recente: { label: "Compra recente (só o ano atual)", short: "Recente" },
  nunca: { label: "Sem compra registrada", short: "Sem compra" },
};

export const CAMPAIGNS: Record<CampaignKey, { label: string; emoji: string[]; lines: string[] }> = {
  natal: { label: "Natal", emoji: ["🎄", "✨", "🎁", "❤️", "🎅", "⭐"], lines: [
    "O Natal está chegando, e não existe época mais especial para demonstrar carinho por quem a gente ama!",
    "Chegou a época mais linda do ano, e preparamos promoções especiais de Natal aqui na loja!",
    "Estamos com a loja toda decorada e cheia de opções lindas para o Natal!",
    "Que tal aproveitar o Natal para presentear alguém especial (ou você mesma!) com um óculos novo?",
    "Nossas promoções de Natal já começaram e eu lembrei de você!",
  ] },
  anonovo: { label: "Ano Novo", emoji: ["🥂", "✨", "🎉", "💛", "🌟"], lines: [
    "Ano novo, visual novo! Que tal começar o ano enxergando tudo com mais nitidez?",
    "Estamos fechando o ano com condições especiais e quis te contar em primeira mão!",
    "Um novo ano está chegando, e é o momento perfeito para renovar o seu óculos!",
    "Para começar o ano bem, separamos ofertas especiais aqui na loja!",
  ] },
  promo: { label: "Promoção do mês", emoji: ["✨", "😍", "💛", "👓", "🔥"], lines: [
    "Estamos com uma promoção especial neste mês e lembrei de você!",
    "Chegaram condições muito boas aqui na loja e quis te avisar antes de todo mundo!",
    "Neste mês preparamos ofertas especiais em armações e lentes!",
    "Temos novidades e preços especiais por tempo limitado aqui na loja!",
  ] },
  colecao: { label: "Coleção nova", emoji: ["👓", "✨", "😍", "💛"], lines: [
    "Chegou coleção nova de armações aqui na loja, com modelos lindos!",
    "Recebemos modelos novos de óculos e alguns têm muito a sua cara!",
    "Acabaram de chegar armações novas, de vários estilos e cores!",
    "Renovamos a vitrine com modelos novos e lembrei de você!",
  ] },
  maes: { label: "Dia das Mães", emoji: ["💐", "❤️", "🌷", "✨", "🎁"], lines: [
    "O Dia das Mães está chegando, e um óculos novo é um presente que ela vai usar todos os dias!",
    "Preparamos condições especiais de Dia das Mães aqui na loja!",
    "Que tal presentear a sua mãe (ou se presentear!) neste Dia das Mães?",
  ] },
  namorados: { label: "Dia dos Namorados", emoji: ["💘", "❤️", "✨", "🎁", "😍"], lines: [
    "O Dia dos Namorados está chegando, e temos presentes lindos aqui na loja!",
    "Que tal surpreender quem você ama com um óculos de sol novo?",
    "Preparamos condições especiais para o Dia dos Namorados!",
  ] },
  pais: { label: "Dia dos Pais", emoji: ["👔", "💙", "✨", "🎁", "😎"], lines: [
    "O Dia dos Pais está chegando, e temos modelos ótimos para presentear!",
    "Que tal presentear o seu pai com um óculos novo neste Dia dos Pais?",
    "Preparamos condições especiais de Dia dos Pais aqui na loja!",
  ] },
  aulas: { label: "Volta às aulas", emoji: ["🎒", "📚", "✨", "👓", "💛"], lines: [
    "A volta às aulas está chegando, e enxergar bem faz toda a diferença nos estudos!",
    "Que tal deixar o óculos da garotada em dia para a volta às aulas?",
    "Temos condições especiais de volta às aulas aqui na loja!",
  ] },
};

export function firstName(name: string) {
  const first = name.trim().split(/\s+/)[0] ?? "";
  return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
}

export function segmentOf(customer: Pick<OutreachCustomer, "last_year">, year: number): OutreachSegment {
  if (!customer.last_year) return "nunca";
  const age = year - customer.last_year;
  return age >= 3 ? "sumido" : age === 2 ? "troca" : age === 1 ? "esfriou" : "recente";
}

export function boughtYears(customer: Pick<OutreachCustomer, "buys">) {
  return Object.entries(customer.buys).filter(([, value]) => value > 0).length;
}

export function ticket(customer: Pick<OutreachCustomer, "buys" | "total">) {
  const years = boughtYears(customer);
  return years ? customer.total / years : 0;
}

/** Valor mínimo para ser VIP: os 12% de clientes que mais compraram. */
export function vipThreshold(customers: Pick<OutreachCustomer, "total">[]) {
  const totals = customers.map((item) => item.total).filter((value) => value > 0).sort((a, b) => b - a);
  if (!totals.length) return Number.POSITIVE_INFINITY;
  return totals[Math.max(0, Math.floor(totals.length * 0.12) - 1)];
}

/** Quem vale mais a pena chamar primeiro: quanto costuma gastar e há quanto tempo não volta. */
export function priority(customer: Pick<OutreachCustomer, "buys" | "total" | "last_year">, year: number) {
  const factor = { sumido: 1, troca: 0.9, esfriou: 0.6, recente: 0.2, nunca: 0.1 }[segmentOf(customer, year)];
  return (ticket(customer) + customer.total * 0.25) * factor;
}

function hash(text: string) {
  let h = 2166136261;
  for (let index = 0; index < text.length; index += 1) { h ^= text.charCodeAt(index); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function greetingFor(hour: number) {
  return hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
}

/** Monta a mensagem do cliente. A mesma versão sai igual para o mesmo cliente; "variant" sorteia outra. */
export function buildMessage(
  customer: Pick<OutreachCustomer, "id" | "name" | "last_year">,
  options: { settings: OutreachSettings; seller: string; year: number; hour: number; variant?: number },
) {
  const { settings, year, hour } = options;
  const rnd = random(hash(`${customer.id}|${settings.campaign}|${settings.promo}|${options.variant ?? 0}`));
  const pick = <T,>(list: T[]) => list[Math.floor(rnd() * list.length)];
  const campaign = CAMPAIGNS[settings.campaign] ?? CAMPAIGNS.promo;
  const emoji = () => pick(campaign.emoji);
  const name = firstName(customer.name);
  const store = settings.store_label.trim() || "nossa loja";
  const seller = firstName(options.seller) || "Equipe";
  const hello = greetingFor(hour);

  const greeting = pick([`Olá, ${name}! Tudo bem?`, `Oi, ${name}! Tudo bem com você?`, `${hello}, ${name}! Como você está?`, `Oi ${name}, tudo certinho?`, `${hello}, ${name}! Tudo bem por aí?`, `Olá ${name}, como vai?`]);
  const reconnect = pick({
    recente: ["Foi um prazer te atender por aqui!", "Espero que esteja gostando do seu óculos!", "Passando para te dar um oi e agradecer pela confiança!", "Lembrei de você e quis passar para dar um oi!"],
    esfriou: ["Já faz um tempinho desde a sua última compra com a gente!", "Lembrei de você e quis saber como está o seu óculos!", "Faz um tempo que você não passa por aqui, e quis te chamar!", "Como está o seu óculos? Se precisar de um ajuste, é só passar aqui!"],
    troca: ["Já faz uns dois anos desde o seu último óculos, e nesse tempo o grau pode mudar um pouquinho.", "Faz um tempinho desde a sua última visita, que tal dar uma renovada no visual?", "Já se passaram uns dois anos desde o seu último óculos aqui com a gente!", "Lembrei de você, já faz um tempinho que não te vejo por aqui!"],
    sumido: ["Faz tempo que você não aparece por aqui e sentimos a sua falta!", "Faz um bom tempo desde a sua última visita, então resolvi te chamar!", "Já faz alguns anos desde a sua última compra com a gente, e temos muita novidade!", "Sentimos a sua falta por aqui!"],
    nunca: ["Lembrei de você e quis te mandar uma mensagem!", "Passando para te dar um oi!", "Quis te chamar para contar uma novidade!"],
  }[segmentOf(customer, year)]);
  const promo = settings.promo.trim();
  const promoLine = promo ? pick([`Estamos com ${promo}.`, `Neste mês temos ${promo}!`, `E o melhor: ${promo}.`, `Separei para você: ${promo}.`]) : "";
  const invite = pick([`Quero te convidar para passar aqui na *${store}* e conhecer as novidades!`, `Venha nos fazer uma visita aqui na *${store}*!`, `Será um prazer te receber de novo aqui na *${store}*!`, `Passa aqui na *${store}* para ver de pertinho!`, `Que tal vir até a *${store}* dar uma olhadinha?`]);
  const question = pick(["Qual o melhor dia para você passar aqui?", "Posso separar alguns modelos para você ver?", "Você prefere vir durante a semana ou no sábado?", "Quer que eu te mande algumas fotos dos modelos?", "Posso te esperar essa semana?", "Me conta, quando fica bom para você?"]);
  const signature = pick([`Com carinho,\n*${seller} – ${store}*`, `Um abraço,\n*${seller}* | ${store}`, `Beijos,\n*${seller}* da ${store}`, `Até breve!\n*${seller} – ${store}*`, `Abraços,\n${seller} | *${store}*`]);
  const optOut = pick(["Se preferir não receber mensagens, é só me avisar.", "Caso não queira mais receber, é só me responder \"sair\".", "Se não quiser receber essas novidades, me avisa que eu tiro.", ""]);
  const campaignLine = pick(campaign.lines);
  const body = rnd() < 0.5 ? `${reconnect} ${campaignLine} ${emoji()}` : `${campaignLine} ${emoji()}\n\n${reconnect}`;
  const parts = [`${greeting} ${emoji()}`, body, `${[promoLine, invite].filter(Boolean).join(" ")} ${emoji()}`, question, `${signature} ${emoji()}`];
  if (optOut) parts.push(`_${optOut}_`);
  return parts.join("\n\n");
}

/** Mensagem que outra pessoa da loja já mandou para o mesmo telefone. */
export type OutreachMark = { by: string; kind: "posvenda" | "aniversario"; at: string; status: OutreachStatus | null };

/** Texto da etiqueta: "Marketing já mandou mensagem em 28/12". */
export function markLabel(mark: Pick<OutreachMark, "by" | "at"> & { kind?: OutreachMark["kind"] }) {
  const by = /^marketing/i.test(mark.by) ? "Marketing" : firstName(mark.by);
  const day = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(new Date(mark.at));
  return `${by} já mandou ${mark.kind === "aniversario" ? "parabéns" : "mensagem"} em ${day}`;
}

/** Nome que assina a mensagem. Acesso com nome genérico ("Marketing Gold Finger") assina como Equipe. */
export const senderName = (name: string) => (/^(marketing|equipe)/i.test(name.trim()) ? "Equipe" : name);

/** Não usar wa.me: o redirecionamento dele troca os emojis por "\uFFFD" (ponto de interrogação) na conversa. */
export function whatsappLink(phone: string, message: string, mode: "web" | "app") {
  const text = encodeURIComponent(message);
  return mode === "app" ? `https://api.whatsapp.com/send?phone=${phone}&text=${text}` : `https://web.whatsapp.com/send?phone=${phone}&text=${text}`;
}
