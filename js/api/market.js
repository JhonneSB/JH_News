const ASSETS = [
  { symbol: "^BVSP", name: "Ibovespa", kind: "index", kindLabel: "ÍNDICE B3" },
  { symbol: "MXRF11", name: "Maxi Renda · papel", kind: "fii", kindLabel: "FII · PAPEL" },
  { symbol: "HGLG11", name: "Pátria Logística · logística", kind: "fii", kindLabel: "FII · LOGÍSTICA" },
  { symbol: "KNCR11", name: "Kinea Rendimentos · papel", kind: "fii", kindLabel: "FII · PAPEL" },
  { symbol: "XPML11", name: "XP Malls · shoppings", kind: "fii", kindLabel: "FII · SHOPPINGS" },
  { symbol: "VISC11", name: "Vinci Shopping Centers · shoppings", kind: "fii", kindLabel: "FII · SHOPPINGS" }
];

const FII_SYMBOLS = ASSETS
  .filter(item => item.kind === "fii")
  .map(item => item.symbol);

function brDate(date) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    month: "2-digit",
    day: "2-digit",
    year: "numeric"
  }).format(date).replaceAll("/", "-");
}

function toIso(value) {
  if (!value) return null;

  const numeric = Number(value);
  const date =
    typeof value === "number" ||
    (Number.isFinite(numeric) && String(value).length >= 10)
      ? new Date(numeric < 100000000000 ? numeric * 1000 : numeric)
      : new Date(value);

  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

async function getBrapiQuote(asset) {
  const token = process.env.BRAPI_API_KEY;
  if (!token) return null;

  const url = `https://brapi.dev/api/quote/${encodeURIComponent(asset.symbol)}`;

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(5000)
  });

  if (!response.ok) return null;

  const payload = await response.json();
  const quote = payload.results?.[0];

  if (!quote || !Number.isFinite(Number(quote.regularMarketPrice))) {
    return null;
  }

  return {
    ...asset,
    price: Number(quote.regularMarketPrice),
    changePercent: Number(quote.regularMarketChangePercent),
    updatedAt:
      toIso(quote.regularMarketTime) ||
      quote.regularMarketTimeFormatted ||
      null
  };
}

async function getPtax() {
  const today = new Date();
  const start = new Date(today.getTime() - 7 * 86400000);
  const from = brDate(start);
  const to = brDate(today);

  const url =
    "https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/" +
    `CotacaoDolarPeriodo(dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)?` +
    `@dataInicial='${from}'&@dataFinalCotacao='${to}'` +
    "&$format=json&$top=30&$orderby=dataHoraCotacao%20desc";

  const response = await fetch(url, {
    signal: AbortSignal.timeout(8000)
  });

  if (!response.ok) throw new Error("BCB indisponível");

  const payload = await response.json();
  const rows = (payload.value || []).sort(
    (a, b) => new Date(b.dataHoraCotacao) - new Date(a.dataHoraCotacao)
  );

  if (!rows.length) return null;

  const latest = rows[0];
  const previous = rows.find(
    row => row.dataHoraCotacao.slice(0, 10) !== latest.dataHoraCotacao.slice(0, 10)
  );

  const price = Number(latest.cotacaoVenda);
  const prior = Number(previous?.cotacaoVenda);

  return {
    symbol: "USD/BRL",
    name: "Dólar · PTAX venda",
    kind: "currency",
    kindLabel: "BANCO CENTRAL",
    price,
    changePercent:
      Number.isFinite(prior) && prior
        ? ((price - prior) / prior) * 100
        : null,
    updatedAt: toIso(latest.dataHoraCotacao),
    reference: latest.dataHoraCotacao
  };
}

export default async function handler(req, res) {
  const force = req.query?.fresh === "1";

  res.setHeader(
    "Cache-Control",
    force
      ? "s-maxage=60, stale-while-revalidate=120"
      : "s-maxage=1800, stale-while-revalidate=3600"
  );

  if (req.method !== "GET") {
    return res.status(405).json({ message: "Método não permitido" });
  }

  const ptaxPromise = getPtax().catch(() => null);
  const quotes = [];

  // Consulta sequencial para respeitar limites de concorrência do provedor.
  for (const asset of ASSETS) {
    try {
      const quote = await getBrapiQuote(asset);
      if (quote) quotes.push(quote);
    } catch {
      // Mantém disponíveis as cotações que responderem.
    }
  }

  const currency = await ptaxPromise;
  let fiiDetails = [];

  if (process.env.BRAPI_FII_DETAILS === "true" && process.env.BRAPI_API_KEY) {
    try {
      const url =
        "https://brapi.dev/api/v2/fii/indicators?symbols=" +
        encodeURIComponent(FII_SYMBOLS.join(","));

      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${process.env.BRAPI_API_KEY}` },
        signal: AbortSignal.timeout(5000)
      });

      if (response.ok) {
        const payload = await response.json();
        fiiDetails = payload.fiis || [];
      }
    } catch {
      // Os indicadores detalhados são opcionais.
    }
  }

  for (const quote of quotes) {
    const detail = fiiDetails.find(item => item.symbol === quote.symbol);

    if (detail) {
      quote.dy12m =
        detail.dividendYield12m == null
          ? null
          : Number(detail.dividendYield12m);

      quote.priceToNav =
        detail.priceToNav == null
          ? null
          : Number(detail.priceToNav);

      quote.indicatorsDate = toIso(detail.asOfDate);
    }
  }

  const index = quotes.find(item => item.kind === "index") || null;
  const fiiQuotes = quotes.filter(item => item.kind === "fii");

  const times = [currency?.updatedAt, ...quotes.map(item => item.updatedAt)]
    .filter(Boolean)
    .map(value => new Date(value))
    .filter(value => !Number.isNaN(value.getTime()));

  const updatedAt = times.length
    ? new Date(Math.max(...times.map(value => value.getTime()))).toISOString()
    : null;

  const messages = [];

  if (!process.env.BRAPI_API_KEY) {
    messages.push(
      "Configure BRAPI_API_KEY para carregar Ibovespa e FIIs. Dólar PTAX é consultado diretamente no Banco Central."
    );
  } else if (!index || fiiQuotes.length < 5) {
    messages.push(
      "Algumas cotações não vieram da fonte; os cartões ausentes foram omitidos."
    );
  }

  if (process.env.BRAPI_FII_DETAILS === "true" && !fiiDetails.length) {
    messages.push(
      "Os indicadores detalhados de FIIs não vieram; confira se a chave tem cobertura do endpoint."
    );
  }

  messages.push(
    "A PTAX do BCB tem boletins em dias úteis e representa taxa de referência, não o preço de uma casa de câmbio."
  );

  return res.status(200).json({
    index,
    currency,
    quotes: fiiQuotes,
    updatedAt,
    source: "brapi.dev · Banco Central do Brasil (PTAX)",
    message: messages.join(" ")
  });
}