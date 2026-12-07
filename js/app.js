const $=selector=>document.querySelector(selector);
const grid=$("#news-grid"),feedStatus=$("#feed-status"),emptyState=$("#empty-state");
let articles=[],activeCategory="Todas",visibleCount=9;
const accents={Brasil:"#c9f36a",Mundo:"#8ea2ff",Mercado:"#72dfca",Tecnologia:"#66d8eb",Games:"#c89aff",Anime:"#ff99bd"};
const numberBR=new Intl.NumberFormat("pt-BR",{maximumFractionDigits:2});
const moneyBR=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});

function esc(value=""){
  return String(value).replace(/[&<>"']/g,char=>({
    "&":"&amp;",
    "<":"&lt;",
    ">":"&gt;",
    "\"":"&quot;",
    "'":"&#39;"
  }[char]));
}

function relativeTime(date){
  const minutes=Math.floor((Date.now()-new Date(date).getTime())/60000);
  if(!Number.isFinite(minutes)||minutes<1)return "AGORA";
  if(minutes<60)return `HÁ ${minutes} MIN`;
  const hours=Math.floor(minutes/60);
  if(hours<24)return `HÁ ${hours} H`;
  return `HÁ ${Math.floor(hours/24)} D`;
}

function updateStatus(message,loading=false){
  feedStatus.innerHTML=loading
    ?`<span class="spinner"></span> ${esc(message)}`
    :esc(message);
  feedStatus.classList.toggle("hidden",!message);
}

function renderNews(){
  const term=$("#search-input").value.trim().toLocaleLowerCase("pt-BR");

  const filtered=articles.filter(item=>
    (activeCategory==="Todas"||item.category===activeCategory)
    &&(!term||`${item.title} ${item.description} ${item.source}`
      .toLocaleLowerCase("pt-BR").includes(term))
  );

  const shown=filtered.slice(0,visibleCount);

  grid.innerHTML=shown.map(item=>{
    const index=articles.indexOf(item);
    const color=accents[item.category]||"#c9f36a";

    return `<article class="news-card"
      data-index="${index}"
      tabindex="0"
      role="button"
      aria-label="Abrir matéria: ${esc(item.title)}"
      style="--card-accent:${color}">
      <div class="card-top">
        <span class="card-category">${esc(item.category)}</span>
        <span class="card-time">${esc(relativeTime(item.publishedAt))}</span>
      </div>
      <h3 class="card-title">${esc(item.title)}</h3>
      <p class="card-description">${esc(item.description||"Abra a publicação original para ler todos os detalhes.")}</p>
      <div class="card-bottom">
        <span class="card-source">${esc(item.source||"Fonte original")}</span>
        <span class="card-open">↗</span>
      </div>
    </article>`;
  }).join("");

  emptyState.classList.toggle("hidden",filtered.length>0);
  $("#load-more").classList.toggle("hidden",shown.length>=filtered.length||!filtered.length);
}

async function loadNews(){
  const button=$("#news-refresh");
  button.classList.add("loading");
  updateStatus("Buscando publicações recentes…",true);

  try{
    const response=await fetch("/api/news");
    if(!response.ok)throw new Error("Feed indisponível");

    const data=await response.json();
    articles=Array.isArray(data.items)?data.items:[];

    if(!articles.length)throw new Error("Sem notícias disponíveis");

    $("#last-updated").textContent=`NOTÍCIAS · ${
      new Intl.DateTimeFormat("pt-BR",{
        hour:"2-digit",
        minute:"2-digit",
        timeZone:"America/Sao_Paulo"
      }).format(new Date(data.updatedAt||Date.now()))
    }`;

    updateStatus("");
  }catch{
    articles=[];
    updateStatus("Não foi possível carregar as notícias agora. Tente novamente mais tarde.");
  }

  visibleCount=9;
  renderNews();
  button.classList.remove("loading");
}

function formatTimestamp(value){
  if(!value)return "HORÁRIO NÃO INFORMADO";
  const d=new Date(value);
  if(Number.isNaN(d.getTime()))return String(value);

  return new Intl.DateTimeFormat("pt-BR",{
    day:"2-digit",
    month:"2-digit",
    hour:"2-digit",
    minute:"2-digit",
    timeZone:"America/Sao_Paulo"
  }).format(d);
}

function renderMarket(data){
  const marketGrid=$("#market-grid");
  const quotes=data.quotes||[];
  const currency=data.currency;
  const cards=[...(data.index?[data.index]:[]),...(currency?[currency]:[]),...quotes];

  if(!cards.length){
    marketGrid.innerHTML='<div class="market-loading glass-panel">Cotações indisponíveis. Configure BRAPI_API_KEY e tente novamente.</div>';
    $("#market-updated").textContent="SEM DADOS";
    $("#market-note").textContent=data.message||"A fonte de mercado não retornou cotações.";
    return;
  }

  marketGrid.innerHTML=cards.map(item=>{
    const value=Number(item.price);
    const change=item.changePercent==null?NaN:Number(item.changePercent);
    const hasChange=Number.isFinite(change);
    const direction=hasChange?(change>0?"positive":change<0?"negative":""):"";

    const price=item.kind==="index"
      ?numberBR.format(value)
      :moneyBR.format(value);

    const changeLabel=hasChange
      ?`${change>0?"▲ ":change<0?"▼ ":""}${numberBR.format(Math.abs(change))}%`
      :"Variação indisponível";

    const dy=item.dy12m==null?NaN:Number(item.dy12m);
    const pvp=item.priceToNav==null?NaN:Number(item.priceToNav);
    const indicators=item.kind==="fii"&&(Number.isFinite(dy)||Number.isFinite(pvp));

    const metrics=indicators
      ?`<div class="market-indicators">
          ${Number.isFinite(dy)?`<span>DY 12M <b>${numberBR.format(dy*100)}%</b></span>`:""}
          ${Number.isFinite(pvp)?`<span>P/VP <b>${numberBR.format(pvp)}x</b></span>`:""}
        </div>`
      :"";

    const metricsDate=indicators&&item.indicatorsDate
      ?`<div class="market-time">INDICADORES · ${esc(formatTimestamp(item.indicatorsDate))}</div>`
      :"";

    const accent=item.kind==="currency"
      ?"#87a6ff"
      :item.kind==="index"
        ?"#c9f36a"
        :"#72dfca";

    return `<article class="market-card" style="--accent:${accent}">
      <div class="market-card-top">
        <span class="market-symbol">${esc(item.symbol)}</span>
        <span class="market-type">${esc(item.kindLabel||"COTAÇÃO")}</span>
      </div>
      <strong class="market-price">${Number.isFinite(value)?esc(price):"—"}</strong>
      <div class="market-change ${direction}">
        <span class="change-pill">${esc(changeLabel)}</span>
        <span>NO DIA</span>
      </div>
      ${metrics}
      <div class="market-name">${esc(item.name||"")}</div>
      ${metricsDate}
      <div class="market-time">${item.updatedAt
        ?`COTAÇÃO · ${esc(formatTimestamp(item.updatedAt))}`
        :"COTAÇÃO SEM HORÁRIO"}</div>
    </article>`;
  }).join("");

  $("#market-updated").textContent=`FONTE · ${
    esc(data.updatedAt?formatTimestamp(data.updatedAt):"ÚLTIMA COTAÇÃO")
  }`;

  $("#market-note").textContent=data.message
    ||`Fonte: ${data.source||"brapi.dev / Banco Central"}. Horários individuais podem variar; mercado fechado mantém o último fechamento disponível.`;
}

async function loadMarket(force=false){
  const button=$("#market-refresh");
  button.classList.add("spinning");

  try{
    const response=await fetch(`/api/market${force?"?fresh=1":""}`);
    const data=await response.json();

    if(!response.ok&&!data.quotes?.length&&!data.index&&!data.currency){
      throw new Error(data.message||"Cotações indisponíveis");
    }

    renderMarket(data);
  }catch{
    $("#market-grid").innerHTML='<div class="market-loading glass-panel">Não foi possível consultar o mercado. Confira a conexão e a chave da API.</div>';
    $("#market-updated").textContent="FONTE INDISPONÍVEL";
    $("#market-note").textContent="Os valores não são estimados nem substituídos por dados fictícios.";
  }finally{
    button.classList.remove("spinning");
  }
}

const weatherCodes={
  0:"Céu limpo",
  1:"Predomínio de sol",
  2:"Parcialmente nublado",
  3:"Nublado",
  45:"Neblina",
  48:"Neblina",
  51:"Garoa leve",
  53:"Garoa",
  55:"Garoa intensa",
  61:"Chuva leve",
  63:"Chuva",
  65:"Chuva forte",
  71:"Neve",
  80:"Pancadas isoladas",
  81:"Pancadas de chuva",
  82:"Pancadas fortes",
  95:"Trovoadas",
  96:"Trovoadas e granizo",
  99:"Trovoadas e granizo"
};

async function loadWeather(){
  try{
    const response=await fetch("/api/weather");
    if(!response.ok)throw new Error();

    const data=await response.json();
    const current=data.current;
    const daily=data.daily;

    $("#weather-temp").textContent=`${Math.round(current.temperature_2m)}°`;
    $("#weather-condition").textContent=weatherCodes[current.weather_code]||"Condição atual";
    $("#weather-feels").textContent=`${Math.round(current.apparent_temperature)}°`;
    $("#weather-min").textContent=`${Math.round(daily.temperature_2m_min[0])}°`;
    $("#weather-max").textContent=`${Math.round(daily.temperature_2m_max[0])}°`;
    $("#weather-rain").textContent=`${daily.precipitation_probability_max?.[0]??0}%`;
    $(".weather-orb").textContent=current.weather_code>=51?"☂":"☼";
    $("#weather-updated").textContent=current.time?formatTimestamp(current.time):"ATUAL";
  }catch{
    $("#weather-condition").textContent="Previsão indisponível";
    $("#weather-updated").textContent="SEM DADOS";
  }
}

async function openArticle(item){
  const dialog=$("#article-dialog");
  const content=$("#dialog-content");

  dialog.showModal();

  content.innerHTML=`<div class="dialog-category">${esc(item.category)}</div>
    <h2>${esc(item.title)}</h2>
    <div class="dialog-byline">${esc(item.source||"Fonte original")} · ${esc(relativeTime(item.publishedAt))}</div>
    <div class="ai-summary">
      <h3>✳ SÍNTESE ASSISTIDA</h3>
      <p id="summary-text">Preparando resumo…</p>
    </div>
    <p class="dialog-description">${esc(item.description||"A publicação não forneceu uma descrição.")}</p>
    ${item.link?`<a class="source-link" href="${esc(item.link)}" target="_blank" rel="noopener noreferrer">ABRIR PUBLICAÇÃO ORIGINAL ↗</a>`:""}`;

  try{
    const response=await fetch("/api/summary",{
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({
        title:item.title,
        description:item.description||""
      })
    });

    const data=await response.json();
    $("#summary-text").textContent=data.summary||item.description||item.title;
    content.querySelector(".ai-summary h3").textContent=data.mode==="ai"
      ?"✳ RESUMO GERADO POR IA"
      :"✳ RESUMO DA DESCRIÇÃO DA FONTE";
  }catch{
    $("#summary-text").textContent=item.description||"Não foi possível gerar o resumo agora.";
    content.querySelector(".ai-summary h3").textContent="✳ DESCRIÇÃO DA FONTE";
  }
}

$("#today-date").textContent=new Intl.DateTimeFormat("pt-BR",{
  weekday:"long",
  day:"2-digit",
  month:"long",
  timeZone:"America/Sao_Paulo"
}).format(new Date()).toLocaleUpperCase("pt-BR");

$("#category-tabs").addEventListener("click",event=>{
  const button=event.target.closest(".category");
  if(!button)return;

  activeCategory=button.dataset.category;
  document.querySelectorAll(".category").forEach(tab=>
    tab.classList.toggle("active",tab===button)
  );
  renderNews();
});

$("#search-input").addEventListener("input",renderNews);
$("#load-more").addEventListener("click",()=>{
  visibleCount+=6;
  renderNews();
});
$("#news-refresh").addEventListener("click",loadNews);
$("#market-refresh").addEventListener("click",()=>loadMarket(true));

grid.addEventListener("click",event=>{
  const card=event.target.closest(".news-card");
  if(card)openArticle(articles[Number(card.dataset.index)]);
});

grid.addEventListener("keydown",event=>{
  if(event.key==="Enter"||event.key===" "){
    const card=event.target.closest(".news-card");
    if(card){
      event.preventDefault();
      openArticle(articles[Number(card.dataset.index)]);
    }
  }
});

$("#dialog-close").addEventListener("click",()=>$("#article-dialog").close());
$("#article-dialog").addEventListener("click",event=>{
  if(event.target===$("#article-dialog"))$("#article-dialog").close();
});
$("#theme-toggle").addEventListener("click",()=>document.body.classList.toggle("light-mode"));
$("#menu-toggle").addEventListener("click",()=>$("#main-nav").classList.toggle("open"));
document.querySelectorAll(".main-nav a").forEach(link=>
  link.addEventListener("click",()=>$("#main-nav").classList.remove("open"))
);
document.addEventListener("keydown",event=>{
  if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="k"){
    event.preventDefault();
    $("#search-input").focus();
  }
});

loadNews();
loadMarket();
loadWeather();