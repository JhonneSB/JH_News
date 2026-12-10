/* JH NEWS v10 — Client */

const PORTFOLIO_URL = "https://seu-portfolio-aqui.com";

(() => {
  const $ = s => document.querySelector(s);
  const $$ = s => document.querySelectorAll(s);

  const grid = $("#news-grid");
  const feedStatus = $("#feed-status");
  const emptyState = $("#empty-state");
  const loadMoreBtn = $("#load-more");
  const loadLessBtn = $("#load-less");

  let articles = [];
  let activeCategory = "Todas";
  let activePeriod = "all";
  let activeSort = "recent";
  let activeSource = "all";
  let showAllNews = false;
  const PAGE_NEWS = 6;

  let marketData = null;
  let activeMarketGroup = "all";
  let showAllMarket = false;
  const PAGE_MARKET = 6;
  let allMarketCards = [];
  let weatherData = null;

  const ACCENTS = {
    Brasil: "#e0705e", Mundo: "#6aa8e0", Economia: "#f2c14e",
    Tecnologia: "#4f9d9d", Cripto: "#e89a3c", Games: "#a48ae0",
    Anime: "#e07a94", Saúde: "#7ab88a"
  };

  const nf = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
  const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

  function esc(v = "") {
    return String(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function relTime(date) {
    const min = Math.floor((Date.now() - new Date(date).getTime()) / 60000);
    if (!Number.isFinite(min) || min < 1) return "agora";
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60);
    if (h < 24) return `${h} h`;
    return `${Math.floor(h / 24)} d`;
  }
  function fmtTs(v) {
    if (!v) return "—";
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return String(v);
    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
      timeZone: "America/Sao_Paulo"
    }).format(d);
  }
  function dayLabel(iso, i) {
    if (i === 0) return "Hoje";
    if (i === 1) return "Amanhã";
    const d = new Date(iso + "T12:00:00");
    return new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit" }).format(d).replace(".", "");
  }

  function setFeedStatus(msg, loading = false) {
    if (!feedStatus) return;
    feedStatus.innerHTML = loading ? `<span class="spinner"></span> ${esc(msg)}` : esc(msg);
    feedStatus.classList.toggle("hidden", !msg);
  }

  function buildSourceOptions() {
    const sel = $("#source-filter");
    if (!sel) return;
    const prev = sel.value;
    const sources = [...new Set(articles.map(a => a.source).filter(Boolean))].sort();
    sel.innerHTML = `<option value="all">Todas as fontes</option>` +
      sources.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join("");
    sel.value = sources.includes(prev) ? prev : "all";
    activeSource = sel.value;
  }

  function applyNewsFilters() {
    const term = ($("#search-input")?.value || "").trim().toLocaleLowerCase("pt-BR");
    const now = Date.now();
    const periodMs = { "24h": 86400000, "7d": 604800000, "30d": 2592000000 }[activePeriod] || Infinity;
    let list = articles.filter(item => {
      if (activeCategory !== "Todas" && item.category !== activeCategory) return false;
      if (activeSource !== "all" && item.source !== activeSource) return false;
      if (term && !`${item.title} ${item.description} ${item.source}`.toLocaleLowerCase("pt-BR").includes(term)) return false;
      if (periodMs !== Infinity && (now - new Date(item.publishedAt).getTime()) > periodMs) return false;
      return true;
    });
    if (activeSort === "recent") list.sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));
    else if (activeSort === "oldest") list.sort((a, b) => new Date(a.publishedAt) - new Date(b.publishedAt));
    else if (activeSort === "source") list.sort((a, b) => (a.source || "").localeCompare(b.source || ""));
    return list;
  }

  function renderNews() {
    const list = applyNewsFilters();
    const shown = showAllNews ? list : list.slice(0, PAGE_NEWS);
    grid.innerHTML = shown.map((item, i) => {
      const idx = articles.indexOf(item);
      const color = ACCENTS[item.category] || "var(--amber)";
      return `<article class="news-card" data-index="${idx}" tabindex="0" role="button" aria-label="Abrir matéria: ${esc(item.title)}" style="--card-accent:${color};animation-delay:${i * 30}ms">
        <div class="card-strip"></div>
        <div class="card-body">
          <div class="card-top">
            <span class="card-category">${esc(item.category)}</span>
            <span class="card-time">${esc(relTime(item.publishedAt))}</span>
          </div>
          <h3 class="card-title">${esc(item.title)}</h3>
          <p class="card-description">${esc(item.description || "Abra a publicação original para ler a matéria completa.")}</p>
          <div class="card-bottom">
            <span class="card-source">${esc(item.source || "Fonte original")}</span>
            <span class="card-open" aria-hidden="true">Ler ↗</span>
          </div>
        </div>
      </article>`;
    }).join("");
    emptyState.classList.toggle("hidden", list.length > 0);
    const hasMore = list.length > PAGE_NEWS;
    if (loadMoreBtn) loadMoreBtn.classList.toggle("hidden", !hasMore || showAllNews);
    if (loadLessBtn) loadLessBtn.classList.toggle("hidden", !showAllNews);
    const counter = $("#news-count");
    if (counter) counter.textContent = list.length
      ? `${list.length} matéria${list.length === 1 ? "" : "s"} · exibindo ${shown.length}`
      : "Nenhum resultado";
  }

  async function loadNews() {
    const btn = $("#news-refresh");
    btn?.classList.add("loading", "spinning");
    setFeedStatus("Buscando publicações recentes…", true);
    try {
      const r = await fetch("/api?endpoint=news");
      if (!r.ok) throw new Error("Feed indisponível");
      const data = await r.json();
      articles = Array.isArray(data.items) ? data.items : [];
      if (!articles.length) throw new Error("Sem notícias disponíveis");
      const time = new Intl.DateTimeFormat("pt-BR", {
        hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo"
      }).format(new Date(data.updatedAt || Date.now()));
      $("#last-updated").textContent = `Notícias · ${time}`;
      setFeedStatus("");
      buildSourceOptions();
    } catch (err) {
      articles = [];
      setFeedStatus("Não foi possível carregar as notícias agora. Tente novamente em instantes.");
      console.error("[JH NEWS] loadNews falhou:", err);
    }
    showAllNews = false;
    renderNews();
    btn?.classList.remove("loading", "spinning");
  }

  function marketCardHTML(item) {
    const value = Number(item.price);
    const change = item.changePercent == null ? NaN : Number(item.changePercent);
    const hasChange = Number.isFinite(change);
    const dir = hasChange ? (change > 0 ? "positive" : change < 0 ? "negative" : "") : "";
    const price = item.kind === "index" ? nf.format(value) : money.format(value);
    const changeLabel = hasChange
      ? `${change > 0 ? "▲ " : change < 0 ? "▼ " : ""}${nf.format(Math.abs(change))}%`
      : "—";

    const dy = item.dy12m == null ? NaN : Number(item.dy12m);
    const pvp = item.priceToNav == null ? NaN : Number(item.priceToNav);
    const vac = item.vacancy == null ? NaN : Number(item.vacancy);
    const hasInd = item.kind === "fii" && (Number.isFinite(dy) || Number.isFinite(pvp) || Number.isFinite(vac));

    const indicators = hasInd ? `<div class="market-indicators">
      ${Number.isFinite(dy) ? `<span><small>DY 12M</small><b>${nf.format(dy <= 1 ? dy * 100 : dy)}%</b></span>` : ""}
      ${Number.isFinite(pvp) ? `<span><small>P/VP</small><b>${nf.format(pvp)}x</b></span>` : ""}
      ${Number.isFinite(vac) ? `<span><small>VACÂNCIA</small><b>${nf.format(vac <= 1 ? vac * 100 : vac)}%</b></span>` : ""}
    </div>` : "";

    const accent = item.assetType === "currency" ? "var(--sky)"
      : item.assetType === "index" ? "var(--amber)"
      : item.assetType === "stock" ? "var(--violet)"
      : item.assetType === "fixed-income" ? "var(--petrol)"
      : item.assetType === "international" ? "var(--rose)"
      : "var(--sage)";

    return `<article class="market-card" data-type="${esc(item.assetType || item.kind)}" data-symbol="${esc(item.symbol)}" tabindex="0" role="button" style="--accent:${accent}">
      <div class="market-card-top">
        <span class="market-symbol">${esc(item.symbol)}</span>
        <span class="market-type">${esc(item.kindLabel || "COTAÇÃO")}</span>
      </div>
      <strong class="market-price">${Number.isFinite(value) ? esc(price) : "—"}</strong>
      <div class="market-change ${dir}">
        <span class="change-pill">${esc(changeLabel)}</span>
        <span class="change-label">NO DIA</span>
      </div>
      ${indicators}
      <div class="market-name">${esc(item.name || "")}</div>
      <div class="market-time">${item.updatedAt ? `COTADO ${esc(fmtTs(item.updatedAt))}` : "SEM HORÁRIO"}</div>
    </article>`;
  }

  function renderMarket(data) {
    marketData = data;
    const mg = $("#market-grid");
    const filtersEl = $("#market-filters");

    if (filtersEl) {
      const groups = data.groups || [];
      filtersEl.innerHTML = `<button class="mfilter ${activeMarketGroup === "all" ? "active" : ""}" data-filter="all" type="button">Todos</button>` +
        groups.map(g => `<button class="mfilter ${activeMarketGroup === g.id ? "active" : ""}" data-filter="${esc(g.id)}" type="button">${esc(g.label)}</button>`).join("");
    }

    allMarketCards = [];
    const groups = data.groups || [];
    for (const g of groups) {
      if (activeMarketGroup !== "all" && g.id !== activeMarketGroup) continue;
      allMarketCards.push(...g.quotes);
    }

    if (!allMarketCards.length) {
      mg.innerHTML = '<div class="market-empty">Nenhuma cotação retornou para o filtro selecionado.</div>';
      return;
    }

    const shown = showAllMarket ? allMarketCards : allMarketCards.slice(0, PAGE_MARKET);
    mg.innerHTML = shown.map(marketCardHTML).join("");

    const moreBtn = $("#market-load-more");
    const lessBtn = $("#market-load-less");
    if (moreBtn) moreBtn.classList.toggle("hidden", allMarketCards.length <= PAGE_MARKET || showAllMarket);
    if (lessBtn) lessBtn.classList.toggle("hidden", !showAllMarket);

    $("#market-updated").textContent = data.updatedAt ? fmtTs(data.updatedAt) : "—";
    $("#market-note").textContent = data.message || `Fonte: ${data.source || "brapi.dev / BCB"}.`;

    const ibov = data.index;
    const usd = data.currency;

    if ($("#kpi-ibov")) {
      $("#kpi-ibov").textContent = ibov ? nf.format(ibov.price) : "—";
      const k = $("#kpi-ibov-chg");
      if (k && ibov && Number.isFinite(ibov.changePercent)) {
        const p = Number(ibov.changePercent);
        k.textContent = `${p > 0 ? "▲" : p < 0 ? "▼" : ""} ${nf.format(Math.abs(p))}%`;
        k.className = `kpi-change ${p > 0 ? "positive" : p < 0 ? "negative" : ""}`;
      } else if (k) {
        k.textContent = "—";
        k.className = "kpi-change";
      }
    }
    if ($("#kpi-usd")) {
      $("#kpi-usd").textContent = usd ? money.format(usd.price) : "—";
      const k = $("#kpi-usd-chg");
      if (k && usd && Number.isFinite(usd.changePercent)) {
        const p = Number(usd.changePercent);
        k.textContent = `${p > 0 ? "▲" : p < 0 ? "▼" : ""} ${nf.format(Math.abs(p))}%`;
        k.className = `kpi-change ${p > 0 ? "positive" : p < 0 ? "negative" : ""}`;
      }
    }
  }

  async function loadMarket(force = false) {
    const btn = $("#market-refresh");
    btn?.classList.add("spinning");
    try {
      const r = await fetch(`/api?endpoint=market${force ? "&fresh=1" : ""}`);
      if (!r.ok) throw new Error();
      const data = await r.json();
      renderMarket(data);
    } catch {
      $("#market-grid").innerHTML = '<div class="market-empty">Não foi possível consultar o mercado.</div>';
      $("#market-updated").textContent = "FONTE INDISPONÍVEL";
      $("#market-note").textContent = "Valores não são estimados nem substituídos por dados fictícios.";
    } finally {
      btn?.classList.remove("spinning");
    }
  }

  function renderMacro(data) {
    const fmtVal = v => Number.isFinite(v) ? `${nf.format(v)}%` : "—";
    if ($("#macro-selic")) $("#macro-selic").textContent = fmtVal(data.selic?.value);
    if ($("#macro-ipca12")) $("#macro-ipca12").textContent = fmtVal(data.ipca12m?.value);
    if ($("#macro-ipcaYtd")) $("#macro-ipcaYtd").textContent = fmtVal(data.ipcaYtd?.value);
    if ($("#kpi-selic")) $("#kpi-selic").textContent = fmtVal(data.selic?.value);
    if ($("#kpi-ipca")) $("#kpi-ipca").textContent = fmtVal(data.ipca12m?.value);
  }

  async function loadMacro() {
    try {
      const r = await fetch("/api?endpoint=macro");
      if (!r.ok) throw new Error();
      const data = await r.json();
      renderMacro(data);
    } catch {
      ["#macro-selic", "#macro-ipca12", "#macro-ipcaYtd", "#kpi-selic", "#kpi-ipca"].forEach(s => {
        const el = $(s); if (el) el.textContent = "—";
      });
    }
  }

  async function loadWeather() {
    try {
      const r = await fetch("/api?endpoint=weather");
      if (!r.ok) throw new Error();
      const data = await r.json();
      weatherData = data;
      const c = data.current;
      if (!c) throw new Error("Sem dados atuais");
      $("#weather-temp").textContent = `${Math.round(c.temperature_2m)}°`;
      $("#weather-condition").textContent = c.label || "—";
      $("#weather-feels").textContent = `${Math.round(c.apparent_temperature)}°`;
      if (data.today) {
        $("#weather-min").textContent = `${Math.round(data.today.tempMin)}°`;
        $("#weather-max").textContent = `${Math.round(data.today.tempMax)}°`;
        $("#weather-rain").textContent = `${data.today.rainChance ?? 0}%`;
      }
      $("#weather-humidity").textContent = `${Math.round(c.relative_humidity_2m)}%`;
      $("#weather-wind").textContent = `${Math.round(c.windKmh ?? 0)} km/h`;
      $(".weather-orb").textContent = c.icon || "·";

      const cf = $("#climate-forecast");
      if (cf) {
        const allDays = data.today ? [data.today, ...(data.forecast || [])] : (data.forecast || []);
        cf.innerHTML = allDays.slice(0, 5).map((d, i) => `
          <div class="climate-day">
            <span class="climate-day-label">${esc(dayLabel(d.date, i))}</span>
            <span class="climate-day-icon" title="${esc(d.label)}">${esc(d.icon)}</span>
            <span class="climate-day-desc">${esc(d.label)}</span>
            <span class="climate-day-temp">${Math.round(d.tempMin)}° <small>/ ${Math.round(d.tempMax)}°</small></span>
            <div class="climate-day-extra">
              ${Number.isFinite(d.feelsMax) ? `<span>Sensação ${Math.round(d.feelsMin)}° / ${Math.round(d.feelsMax)}°</span>` : ""}
              ${d.windMax != null ? `<span>Vento ${Math.round(d.windMax)} km/h ${d.windDir || ""}</span>` : ""}
              ${d.uv != null ? `<span>UV ${nf.format(d.uv)} · ${d.uvLabel || ""}</span>` : ""}
            </div>
            <div class="climate-day-meta">
              <span>💧 ${d.rainChance ?? 0}%</span>
              <span>${nf.format(d.precipitationSum ?? 0)} mm</span>
            </div>
          </div>`).join("");
      }
    } catch (err) {
      console.error("[JH NEWS] loadWeather falhou:", err);
      $("#weather-condition").textContent = "Previsão indisponível";
    }
  }

  async function openArticle(item) {
    if (!item) return;
    const dialog = $("#article-dialog");
    const content = $("#dialog-content");
    dialog.showModal();
    content.innerHTML = `
      <div class="dialog-category">${esc(item.category)}</div>
      <h2>${esc(item.title)}</h2>
      <div class="dialog-byline">${esc(item.source || "Fonte original")} · ${esc(relTime(item.publishedAt))}</div>
      <div class="ai-summary">
        <h3>✳ Síntese do agente editorial</h3>
        <p id="summary-text" class="summary-loading">Analisando contexto e impacto…</p>
      </div>
      <p class="dialog-description">${esc(item.description || "A publicação não forneceu descrição.")}</p>
      ${item.link ? `<a class="source-link" href="${esc(item.link)}" target="_blank" rel="noopener noreferrer">Abrir publicação original ↗</a>` : ""}`;

    try {
      const r = await fetch("/api?endpoint=summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: item.title,
          description: item.description || "",
          category: item.category,
          mode: "news"
        })
      });
      const data = await r.json();
      const text = String(data.summary || item.description || item.title).trim();
      const html = data.mode === "ai"
        ? text.split("•").filter(Boolean).map(p => `<span class="sum-block">${esc(p.trim())}</span>`).join("")
        : esc(text);
      $("#summary-text").innerHTML = html;
      $("#summary-text").classList.remove("summary-loading");
      content.querySelector(".ai-summary h3").textContent = data.mode === "ai"
        ? "✳ Síntese do agente editorial"
        : "✳ Resumo da fonte";
    } catch {
      $("#summary-text").textContent = item.description || "Não foi possível gerar o resumo agora.";
      $("#summary-text").classList.remove("summary-loading");
    }
  }

  async function openMarketAsset(item) {
    if (!item) return;
    const dialog = $("#article-dialog");
    const content = $("#dialog-content");
    dialog.showModal();
    content.innerHTML = `
      <div class="dialog-category">${esc(item.kindLabel || "ATIVO")}</div>
      <h2>${esc(item.symbol)} — ${esc(item.name)}</h2>
      <div class="dialog-byline">${item.price != null ? money.format(item.price) : "—"} · ${item.changePercent != null ? nf.format(item.changePercent) + "%" : "—"} hoje</div>
      <div class="ai-summary">
        <h3>✳ Leitura do agente</h3>
        <p id="summary-text" class="summary-loading">Analisando indicadores e contexto…</p>
      </div>
      <div class="asset-facts">
        ${item.dy12m != null ? `<div><small>DY 12M</small><b>${nf.format(item.dy12m <= 1 ? item.dy12m * 100 : item.dy12m)}%</b></div>` : ""}
        ${item.priceToNav != null ? `<div><small>P/VP</small><b>${nf.format(item.priceToNav)}x</b></div>` : ""}
        ${item.vacancy != null ? `<div><small>Vacância</small><b>${nf.format(item.vacancy <= 1 ? item.vacancy * 100 : item.vacancy)}%</b></div>` : ""}
        ${item.segment ? `<div><small>Segmento</small><b>${esc(item.segment)}</b></div>` : ""}
        <div><small>Tipo</small><b>${esc(item.assetType || "—")}</b></div>
        ${item.updatedAt ? `<div><small>Atualizado</small><b>${esc(fmtTs(item.updatedAt))}</b></div>` : ""}
      </div>`;

    try {
      const desc = `${item.symbol} (${item.name}) — preço ${item.price}, variação dia ${item.changePercent}%, DY 12M ${item.dy12m ?? "n/d"}, P/VP ${item.priceToNav ?? "n/d"}, vacância ${item.vacancy ?? "n/d"}. Tipo: ${item.assetType}.`;
      const r = await fetch("/api?endpoint=summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `${item.symbol} ${item.name}`,
          description: desc,
          category: item.assetType,
          mode: "stock"
        })
      });
      const data = await r.json();
      const text = String(data.summary || "").trim();
      const html = data.mode === "ai"
        ? text.split("•").filter(Boolean).map(p => `<span class="sum-block">${esc(p.trim())}</span>`).join("")
        : `<span class="sum-block">Análise IA indisponível no momento.</span>`;
      $("#summary-text").innerHTML = html;
      $("#summary-text").classList.remove("summary-loading");
    } catch {
      $("#summary-text").textContent = "Não foi possível gerar análise agora.";
      $("#summary-text").classList.remove("summary-loading");
    }
  }

  // DATA
  const todayEl = $("#today-date");
  if (todayEl) {
    todayEl.textContent = new Intl.DateTimeFormat("pt-BR", {
      weekday: "long", day: "2-digit", month: "long", timeZone: "America/Sao_Paulo"
    }).format(new Date()).toLocaleUpperCase("pt-BR");
  }

  // PORTFOLIO LINK + YEAR
  const yearEl = $("#footer-year");
  if (yearEl) yearEl.textContent = new Date().getFullYear();
  const portfolioLink = $("#portfolio-link");
  if (portfolioLink) portfolioLink.href = PORTFOLIO_URL;

  // EVENTOS
  $("#category-tabs")?.addEventListener("click", e => {
    const b = e.target.closest(".category");
    if (!b) return;
    activeCategory = b.dataset.category;
    $$(".category").forEach(t => {
      t.classList.toggle("active", t === b);
      t.setAttribute("aria-selected", String(t === b));
    });
    showAllNews = false;
    renderNews();
  });
  $("#search-input")?.addEventListener("input", () => { showAllNews = false; renderNews(); });
  $("#period-filter")?.addEventListener("change", e => { activePeriod = e.target.value; showAllNews = false; renderNews(); });
  $("#sort-filter")?.addEventListener("change", e => { activeSort = e.target.value; showAllNews = false; renderNews(); });
  $("#source-filter")?.addEventListener("change", e => { activeSource = e.target.value; showAllNews = false; renderNews(); });
  $("#filters-toggle")?.addEventListener("click", e => {
    const btn = e.currentTarget;
    const panel = $("#filters-advanced");
    const open = btn.getAttribute("aria-expanded") === "true";
    btn.setAttribute("aria-expanded", String(!open));
    if (panel) panel.hidden = open;
  });
  $("#filter-reset")?.addEventListener("click", () => {
    activeCategory = "Todas";
    activePeriod = "all";
    activeSort = "recent";
    activeSource = "all";
    $$(".category").forEach((b, i) => b.classList.toggle("active", i === 0));
    ["#period-filter", "#sort-filter", "#source-filter", "#search-input"].forEach(s => {
      const el = $(s);
      if (el) el.value = s === "#search-input" ? "" : (s === "#sort-filter" ? "recent" : "all");
    });
    showAllNews = false;
    renderNews();
  });

  loadMoreBtn?.addEventListener("click", () => { showAllNews = true; renderNews(); });
  loadLessBtn?.addEventListener("click", () => {
    showAllNews = false;
    renderNews();
    document.getElementById("noticias")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  $("#news-refresh")?.addEventListener("click", loadNews);
  $("#market-refresh")?.addEventListener("click", () => loadMarket(true));
  $("#market-filters")?.addEventListener("click", e => {
    const b = e.target.closest(".mfilter");
    if (!b) return;
    activeMarketGroup = b.dataset.filter;
    $$(".mfilter").forEach(t => t.classList.toggle("active", t === b));
    showAllMarket = false;
    if (marketData) renderMarket(marketData);
  });
  $("#market-load-more")?.addEventListener("click", () => { showAllMarket = true; if (marketData) renderMarket(marketData); });
  $("#market-load-less")?.addEventListener("click", () => {
    showAllMarket = false;
    if (marketData) renderMarket(marketData);
    document.getElementById("mercado")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  grid?.addEventListener("click", e => {
    const c = e.target.closest(".news-card");
    if (c) openArticle(articles[Number(c.dataset.index)]);
  });
  grid?.addEventListener("keydown", e => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const c = e.target.closest(".news-card");
    if (!c) return;
    e.preventDefault();
    openArticle(articles[Number(c.dataset.index)]);
  });
  $("#market-grid")?.addEventListener("click", e => {
    const card = e.target.closest(".market-card");
    if (!card) return;
    const symbol = card.dataset.symbol;
    if (!symbol || !marketData) return;
    const all = marketData.groups.flatMap(g => g.quotes);
    const item = all.find(q => q.symbol === symbol);
    if (item) openMarketAsset(item);
  });
  $("#market-grid")?.addEventListener("keydown", e => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const card = e.target.closest(".market-card");
    if (!card) return;
    e.preventDefault();
    const symbol = card.dataset.symbol;
    if (!symbol || !marketData) return;
    const all = marketData.groups.flatMap(g => g.quotes);
    const item = all.find(q => q.symbol === symbol);
    if (item) openMarketAsset(item);
  });

  $("#dialog-close")?.addEventListener("click", () => $("#article-dialog").close());
  $("#article-dialog")?.addEventListener("click", e => {
    if (e.target === $("#article-dialog")) $("#article-dialog").close();
  });

  $("#theme-toggle")?.addEventListener("click", () => {
    document.body.classList.toggle("light-mode");
    localStorage.setItem("jh-theme", document.body.classList.contains("light-mode") ? "light" : "dark");
  });
  if (localStorage.getItem("jh-theme") === "light") document.body.classList.add("light-mode");

  const menuBtn = $("#menu-toggle");
  const mainNav = $("#main-nav");
  menuBtn?.addEventListener("click", () => {
    const open = mainNav.classList.toggle("open");
    menuBtn.setAttribute("aria-expanded", String(open));
  });
  $$(".main-nav a").forEach(l => l.addEventListener("click", () => {
    mainNav.classList.remove("open");
    menuBtn?.setAttribute("aria-expanded", "false");
  }));

  document.addEventListener("keydown", e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      $("#search-input")?.focus();
    }
  });

  const btt = $("#back-to-top");
  const bttProgress = btt?.querySelector(".btt-progress");
  const CIRC = 2 * Math.PI * 20;
  if (bttProgress) {
    bttProgress.style.strokeDasharray = CIRC;
    bttProgress.style.strokeDashoffset = CIRC;
  }
  function updateScrollUI() {
    const scrollTop = window.scrollY;
    const docH = document.documentElement.scrollHeight - window.innerHeight;
    const pct = docH > 0 ? Math.min(1, scrollTop / docH) : 0;
    if (bttProgress) bttProgress.style.strokeDashoffset = CIRC * (1 - pct);
    btt?.classList.toggle("visible", scrollTop > 300);
  }
  window.addEventListener("scroll", updateScrollUI, { passive: true });
  updateScrollUI();
  btt?.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));

  // Auto-refresh
  setInterval(() => {
    console.log("[JH NEWS] auto-refresh");
    loadMarket();
    loadWeather();
    loadMacro();
  }, 8 * 60 * 1000);

  loadNews();
  loadMarket();
  loadWeather();
  loadMacro();
})();