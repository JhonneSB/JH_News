const SOURCES = [
  {
    category: "Brasil",
    query: "Brasil política economia sociedade (site:agenciabrasil.ebc.com.br OR site:g1.globo.com OR site:reuters.com) when:2d",
    color: ["#183145", "#283e2a", "#a1d24d"]
  },
  {
    category: "Mundo",
    query: "notícias internacionais mundo (site:reuters.com OR site:bbc.com OR site:apnews.com OR site:dw.com) when:2d",
    color: ["#192543", "#32324a", "#879be8"]
  },
  {
    category: "Mercado",
    query: "Brasil investimentos Ibovespa dólar economia (site:valor.globo.com OR site:infomoney.com.br OR site:reuters.com OR site:agenciabrasil.ebc.com.br) when:2d",
    color: ["#153b37", "#1c2f3b", "#72dfca"]
  },
  {
    category: "Tecnologia",
    query: "tecnologia inteligência artificial ciência (site:reuters.com OR site:canaltech.com.br OR site:tecmundo.com.br) when:2d",
    color: ["#152b37", "#253750", "#64d7d1"]
  },
  {
    category: "Games",
    query: "games videogames indústria jogos (site:theenemy.com.br OR site:ign.com OR site:gamesindustry.biz) when:2d",
    color: ["#30223d", "#183c41", "#b890ff"]
  },
  {
    category: "Anime",
    query: "anime mangá novidades (site:omelete.com.br OR site:crunchyroll.com OR site:animenewsnetwork.com) when:2d",
    color: ["#422837", "#26314a", "#ff92bd"]
  }
];

const decode = (s = "") =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();

function tag(block, name) {
  const expression = new RegExp(
    `<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`,
    "i"
  );
  const match = block.match(expression);
  return match ? decode(match[1]) : "";
}

function article(link, category, color, block) {
  const title = tag(block, "title");
  const description = tag(block, "description");
  const pubDate = tag(block, "pubDate");
  const publisher = tag(block, "source");

  try {
    if (new URL(link).protocol !== "https:") return null;
  } catch {
    return null;
  }

  if (!title) return null;

  return {
    title,
    description: description.slice(0, 520),
    link,
    category,
    source: publisher || new URL(link).hostname.replace(/^www\./, ""),
    publishedAt: pubDate || new Date().toISOString(),
    colors: color
  };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=900");

  if (req.method !== "GET") {
    return res.status(405).json({ error: "Método não permitido" });
  }

  const feeds = await Promise.all(
    SOURCES.map(async ({ category, query, color }) => {
      try {
        const url =
          `https://news.google.com/rss/search?q=${encodeURIComponent(query)}` +
          "&hl=pt-BR&gl=BR&ceid=BR:pt-419";

        const response = await fetch(url, {
          headers: { "User-Agent": "JHNews/1.0 (news reader)" },
          signal: AbortSignal.timeout(8000)
        });

        if (!response.ok) return [];

        const xml = await response.text();

        return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)]
          .slice(0, 8)
          .map(match => {
            const block = match[1];
            const link = tag(block, "link");
            return article(link, category, color, block);
          })
          .filter(Boolean);
      } catch {
        return [];
      }
    })
  );

  const seen = new Set();

  const items = feeds
    .flat()
    .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt))
    .filter(item => {
      const key = item.title
        .toLocaleLowerCase("pt-BR")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, " ")
        .trim();

      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

  return res.status(200).json({
    items,
    updatedAt: new Date().toISOString(),
    source: "Google News RSS"
  });
}