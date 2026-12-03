// Portal de Atalhos: busca os cards da pagina no banco e monta a grade, a busca e o painel "Todos os links".
// Uso: <script src="assets/portal.js" data-pagina="principal" data-base=""></script>
(() => {
  const script = document.currentScript;
  const PAGINA = script.dataset.pagina || "principal";
  const BASE = script.dataset.base || "";
  const { url: API, key: CHAVE } = window.LINKHUB;
  const CACHE = "linkhub:" + PAGINA;
  const MARCA_FMG = BASE + "img/marca-fmg.png";
  const COR_PADRAO = "#5b6675";

  const grade = document.getElementById("grade");
  const semResultado = document.getElementById("semResultado");
  const busca = document.getElementById("busca");
  let departamentos = [];

  // O banco ja recusa enderecos e cores fora do padrao; aqui a pagina confere de novo antes de exibir.
  const urlSegura = (u) => typeof u === "string" && /^https?:\/\/\S+$/i.test(u);
  const corSegura = (c) => (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c) ? c : COR_PADRAO);
  const linksValidos = (lista) => (Array.isArray(lista) ? lista : []).filter((l) => l && l.nome && urlSegura(l.url));

  async function doBanco() {
    const r = await fetch(`${API}/rest/v1/rpc/linkhub_pagina`, {
      method: "POST",
      headers: { apikey: CHAVE, "Content-Type": "application/json" },
      body: JSON.stringify({ p_slug: PAGINA }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error("banco indisponível");
    const j = await r.json();
    if (!j || !Array.isArray(j.dados)) throw new Error("resposta inesperada");
    return j.dados;
  }

  function lerCache() {
    try {
      const c = JSON.parse(localStorage.getItem(CACHE));
      return Array.isArray(c) ? c : null;
    } catch {
      return null;
    }
  }

  function criarLink(link) {
    const li = document.createElement("li");
    li.className = "link-li";
    const a = document.createElement("a");
    a.className = "link-item";
    a.href = link.url;
    a.target = "_blank";
    a.rel = "noopener";
    a.innerHTML =
      `<span class="tipo">🌐</span>` +
      `<span class="textos"><span class="nome"></span><span class="destino"></span></span>`;
    a.querySelector(".nome").textContent = link.nome;
    a.querySelector(".destino").textContent = link.url;
    a.dataset.busca = (link.nome + " " + link.url).toLowerCase();
    li.appendChild(a);
    return li;
  }

  function criarSubpasta(sp, cor) {
    const links = linksValidos(sp.links);
    const li = document.createElement("li");
    li.className = "subpasta fechada";
    li.dataset.nome = String(sp.nome).toLowerCase();

    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = "subpasta-topo";
    botao.setAttribute("aria-expanded", "false");
    botao.innerHTML =
      `<svg class="pasta" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>` +
      `<span class="sp-nome"></span><span class="qtd"></span>` +
      `<svg class="seta-mini" viewBox="0 0 24 24" fill="none" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>`;
    botao.querySelector(".pasta path").setAttribute("fill", cor);
    botao.querySelector(".sp-nome").textContent = sp.nome;
    botao.querySelector(".qtd").textContent = links.length === 1 ? "1 link" : `${links.length} links`;
    botao.addEventListener("click", () => {
      const fechada = li.classList.toggle("fechada");
      botao.setAttribute("aria-expanded", String(!fechada));
    });

    const sub = document.createElement("ul");
    links.forEach((link) => sub.appendChild(criarLink(link)));
    li.append(botao, sub);
    return li;
  }

  function montar() {
    grade.querySelectorAll(".card").forEach((c) => c.remove());
    departamentos.forEach((dep) => {
      const cor = corSegura(dep.cor);
      const card = document.createElement("section");
      card.className = "card fechado";
      card.dataset.nome = String(dep.nome).toLowerCase();

      const cabecalho = document.createElement("button");
      cabecalho.type = "button";
      cabecalho.className = "card-header";
      cabecalho.style.background = cor;
      cabecalho.setAttribute("aria-expanded", "false");
      cabecalho.innerHTML =
        `<span class="logo-chip"><img src="${MARCA_FMG}" alt=""></span><h2></h2>` +
        `<span class="seta"><svg viewBox="0 0 24 24" fill="none" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg></span>`;
      cabecalho.querySelector("h2").textContent = dep.nome;
      cabecalho.addEventListener("click", () => {
        const fechado = card.classList.toggle("fechado");
        cabecalho.setAttribute("aria-expanded", String(!fechado));
      });
      card.appendChild(cabecalho);

      const ul = document.createElement("ul");
      linksValidos(dep.links).forEach((link) => ul.appendChild(criarLink(link)));
      (Array.isArray(dep.subpastas) ? dep.subpastas : []).forEach((sp) => ul.appendChild(criarSubpasta(sp, cor)));
      card.appendChild(ul);

      grade.insertBefore(card, semResultado);
    });
  }

  function filtrar(termo) {
    termo = termo.trim().toLowerCase();
    let visiveis = 0;
    document.querySelectorAll(".card").forEach((card) => {
      const bateDep = card.dataset.nome.includes(termo);
      let linksVisiveis = 0;
      card.querySelectorAll("li.link-li").forEach((li) => {
        const sp = li.closest(".subpasta");
        const bate = bateDep
          || (sp && sp.dataset.nome.includes(termo))
          || li.querySelector(".link-item").dataset.busca.includes(termo);
        li.style.display = bate ? "" : "none";
        if (bate) linksVisiveis++;
      });
      card.querySelectorAll(".subpasta").forEach((sp) => {
        const temVisivel = [...sp.querySelectorAll("li.link-li")].some((li) => li.style.display !== "none");
        sp.style.display = temVisivel ? "" : "none";
        const abrir = termo && temVisivel;
        sp.classList.toggle("fechada", !abrir);
        sp.querySelector(".subpasta-topo").setAttribute("aria-expanded", String(!!abrir));
      });
      card.style.display = linksVisiveis ? "" : "none";
      // busca ativa abre as caixas com resultado; busca vazia recolhe tudo
      const abrir = termo && linksVisiveis;
      card.classList.toggle("fechado", !abrir);
      card.querySelector(".card-header").setAttribute("aria-expanded", String(!!abrir));
      if (linksVisiveis) visiveis++;
    });
    semResultado.textContent = departamentos.length ? "Nenhum atalho encontrado 🔍" : "Nenhum atalho cadastrado ainda.";
    semResultado.style.display = visiveis ? "none" : "block";
  }

  function montarPainel() {
    const lista = document.getElementById("painelLista");
    lista.replaceChildren();
    let total = 0;
    departamentos.forEach((dep) => {
      const grupo = document.createElement("div");
      grupo.className = "painel-grupo";
      const titulo = document.createElement("h3");
      titulo.innerHTML = `<i></i><span></span>`;
      titulo.querySelector("i").style.background = corSegura(dep.cor);
      titulo.querySelector("span").textContent = dep.nome;
      grupo.appendChild(titulo);
      const addLink = (link, naSubpasta) => {
        const a = document.createElement("a");
        a.href = link.url;
        a.target = "_blank";
        a.rel = "noopener";
        a.textContent = link.nome;
        if (naSubpasta) a.classList.add("sub");
        grupo.appendChild(a);
        total++;
      };
      linksValidos(dep.links).forEach((link) => addLink(link, false));
      (Array.isArray(dep.subpastas) ? dep.subpastas : []).forEach((sp) => {
        const nome = document.createElement("h4");
        nome.textContent = sp.nome;
        grupo.appendChild(nome);
        linksValidos(sp.links).forEach((link) => addLink(link, true));
      });
      lista.appendChild(grupo);
    });
    document.getElementById("painelTotal").textContent = `${total} atalhos em ${departamentos.length} departamentos`;
  }

  function ligarPainel() {
    const abrir = document.getElementById("abrirPainel");
    const fechar = document.getElementById("fecharPainel");
    const alternar = (aberto) => {
      document.body.classList.toggle("painel-aberto", aberto);
      abrir.setAttribute("aria-expanded", String(aberto));
      if (aberto) fechar.focus(); else abrir.focus();
    };
    abrir.addEventListener("click", () => alternar(true));
    fechar.addEventListener("click", () => alternar(false));
    document.getElementById("painelFundo").addEventListener("click", () => alternar(false));
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && document.body.classList.contains("painel-aberto")) alternar(false);
    });
  }

  function exibir(dados) {
    departamentos = Array.isArray(dados) ? dados.filter((d) => d && d.nome) : [];
    montar();
    montarPainel();
    filtrar(busca.value);
  }

  async function iniciar() {
    busca.addEventListener("input", (e) => filtrar(e.target.value));
    ligarPainel();
    // abre na hora com a ultima versao vista neste navegador e atualiza assim que o banco responder
    const cache = lerCache();
    if (cache) exibir(cache);
    else { semResultado.textContent = "Carregando atalhos..."; semResultado.style.display = "block"; }
    try {
      const dados = await doBanco();
      try { localStorage.setItem(CACHE, JSON.stringify(dados)); } catch { /* navegador sem armazenamento */ }
      if (!cache || JSON.stringify(cache) !== JSON.stringify(dados)) exibir(dados);
    } catch {
      if (cache) return;
      // banco fora do ar e nada guardado: usa a copia de seguranca publicada junto com o site
      try {
        const r = await fetch(`${BASE}dados/${PAGINA}.json`, { cache: "no-store" });
        exibir(await r.json());
      } catch {
        semResultado.textContent = "Não foi possível carregar os atalhos agora. Recarregue a página em instantes.";
        semResultado.style.display = "block";
      }
    }
  }

  iniciar();
})();
