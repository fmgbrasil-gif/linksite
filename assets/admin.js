// Painel /admin: login (usuarios do Hub Central) e edicao dos cards, subpastas e links das paginas do portal.
(() => {
  const { url, key } = window.LINKHUB;
  const sb = window.supabase.createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: "linkhub-admin" } });

  const $ = (id) => document.getElementById(id);
  const telas = ["telaLogin", "telaSemPermissao", "telaCarregando", "telaEditor"];
  const mostrar = (id) => telas.forEach((t) => { $(t).hidden = t !== id; });

  const COR_PADRAO = "#5b6675";
  const DICAS = {
    principal: "Página principal do portal, aberta por toda a equipe.",
    extra: "Página extra (endereço /extra), que não aparece na página principal.",
  };

  // estado do editor
  let pagina = "principal";
  let dados = [];
  let versao = null;      // versao que esta no banco quando a pagina foi aberta (evita salvar por cima de outra janela)
  let original = "[]";    // o que esta no ar, para saber se ha alteracoes
  const abertos = new WeakSet(); // cards abertos no editor (por referencia ao objeto do card)

  const alterado = () => JSON.stringify(limpar(dados)) !== original;

  // ---------- login ----------
  async function iniciar() {
    mostrar("telaCarregando");
    const { data } = await sb.auth.getSession();
    if (data.session) await entrou(data.session);
    else mostrar("telaLogin");
  }

  $("formLogin").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = $("email").value.trim();
    const senha = $("senha").value;
    const erro = $("erroLogin");
    erro.hidden = true;
    if (!email || !senha) { erro.textContent = "Informe o e-mail e a senha."; erro.hidden = false; return; }
    $("entrar").disabled = true;
    $("entrar").textContent = "Entrando...";
    const { data, error } = await sb.auth.signInWithPassword({ email, password: senha });
    $("entrar").disabled = false;
    $("entrar").textContent = "Entrar";
    if (error) {
      erro.textContent = /invalid login credentials/i.test(error.message)
        ? "E-mail ou senha incorretos."
        : /rate|too many/i.test(error.message)
          ? "Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo."
          : "Não foi possível entrar agora. Confira a internet e tente de novo.";
      erro.hidden = false;
      return;
    }
    $("senha").value = "";
    await entrou(data.session);
  });

  async function entrou(session) {
    mostrar("telaCarregando");
    const email = session.user.email;
    const { data: editor, error } = await sb.rpc("linkhub_sou_editor");
    if (error) { await sb.auth.signOut(); mostrar("telaLogin"); return; }
    $("contaEmail").textContent = email;
    $("conta").hidden = false;
    if (!editor) { $("semPermEmail").textContent = email; mostrar("telaSemPermissao"); return; }
    await abrirPagina("principal");
    mostrar("telaEditor");
  }

  async function sair() {
    if (alterado() && !confirm("Há alterações não salvas. Sair mesmo assim?")) return;
    original = JSON.stringify(limpar(dados));
    await sb.auth.signOut();
    $("conta").hidden = true;
    mostrar("telaLogin");
  }
  $("sair").addEventListener("click", sair);
  $("sair2").addEventListener("click", sair);

  // ---------- carregar e salvar ----------
  async function abrirPagina(slug) {
    const { data, error } = await sb.rpc("linkhub_pagina", { p_slug: slug });
    if (error || !data) { mostrarErro("Não foi possível carregar a página. Recarregue e tente de novo."); return false; }
    pagina = slug;
    dados = normalizar(data.dados);
    versao = data.versao;
    original = JSON.stringify(limpar(dados));
    document.querySelectorAll(".adm-aba").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.pagina === slug)));
    $("dicaPagina").textContent = DICAS[slug];
    mostrarErro("");
    renderizar();
    atualizarStatus();
    return true;
  }

  document.querySelectorAll(".adm-aba").forEach((b) => b.addEventListener("click", async () => {
    if (b.dataset.pagina === pagina) return;
    if (alterado() && !confirm("Há alterações não salvas nesta página. Trocar de página e descartá-las?")) return;
    await abrirPagina(b.dataset.pagina);
  }));

  $("descartar").addEventListener("click", () => {
    if (!confirm("Descartar todas as alterações que ainda não foram salvas?")) return;
    dados = normalizar(JSON.parse(original));
    renderizar();
    atualizarStatus();
    mostrarErro("");
  });

  $("salvar").addEventListener("click", salvar);
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s" && !$("telaEditor").hidden) { e.preventDefault(); salvar(); }
  });

  async function salvar() {
    if (!alterado()) return;
    if (!validar()) return;
    const botao = $("salvar");
    botao.disabled = true;
    botao.textContent = "Salvando...";
    const limpo = limpar(dados);
    const { data, error } = await sb.rpc("linkhub_salvar", { p_slug: pagina, p_dados: limpo, p_versao: versao });
    botao.textContent = "Salvar";
    if (error) {
      atualizarStatus();
      if (error.code === "42501") mostrarErro("Sua sessão não tem permissão para salvar. Saia e entre de novo.");
      else if (error.code === "40001") mostrarErro("Esta página foi alterada em outra janela depois que você a abriu. Copie o que mudou, recarregue a página e refaça as alterações.");
      else if (error.code === "P0001") mostrarErro(error.message);
      else mostrarErro("Não foi possível salvar agora. Confira a internet e tente de novo. Nada foi perdido: as alterações continuam aqui.");
      return;
    }
    versao = data;
    original = JSON.stringify(limpo);
    dados = normalizar(limpo);
    renderizar();
    mostrarErro("");
    atualizarStatus(`Salvo às ${new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}. Já está no site.`);
  }

  window.addEventListener("beforeunload", (e) => { if (alterado()) { e.preventDefault(); e.returnValue = ""; } });

  // ---------- versoes anteriores ----------
  $("versoes").addEventListener("click", async () => {
    const lista = $("listaVersoes");
    lista.replaceChildren(item("Carregando..."));
    $("dlgVersoes").showModal();
    const { data, error } = await sb.rpc("linkhub_historico", { p_slug: pagina });
    lista.replaceChildren();
    if (error) { lista.append(item("Não foi possível carregar as versões.")); return; }
    if (!data.length) { lista.append(item("Ainda não há versões anteriores desta página. Elas aparecem aqui depois do primeiro salvamento.")); return; }
    for (const v of data) {
      const li = document.createElement("li");
      const txt = document.createElement("span");
      txt.textContent = new Date(v.salvo_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
      const sub = document.createElement("small");
      sub.textContent = `${v.cards} ${v.cards === 1 ? "card" : "cards"}${v.salvo_por ? " · " + v.salvo_por : ""}`;
      txt.append(sub);
      const b = botao("Abrir esta versão", async () => {
        if (alterado() && !confirm("Há alterações não salvas. Substituir pelo conteúdo desta versão?")) return;
        const r = await sb.rpc("linkhub_versao", { p_id: v.id });
        if (r.error || !Array.isArray(r.data)) { alert("Não foi possível abrir esta versão."); return; }
        dados = normalizar(r.data);
        renderizar();
        atualizarStatus();
        $("dlgVersoes").close();
        mostrarErro("");
        atualizarStatus(`Versão de ${txt.firstChild.textContent} aberta. Confira e clique em Salvar para colocá-la no ar.`, true);
      });
      li.append(txt, b);
      lista.append(li);
    }
  });
  $("fecharVersoes").addEventListener("click", () => $("dlgVersoes").close());
  const item = (t) => { const li = document.createElement("li"); li.textContent = t; return li; };

  // ---------- dados ----------
  function normalizar(lista) {
    return (Array.isArray(lista) ? lista : []).map((c) => ({
      nome: String(c?.nome ?? ""),
      cor: /^#[0-9a-f]{6}$/i.test(c?.cor ?? "") ? c.cor : COR_PADRAO,
      links: (Array.isArray(c?.links) ? c.links : []).map((l) => ({ nome: String(l?.nome ?? ""), url: String(l?.url ?? "") })),
      subpastas: (Array.isArray(c?.subpastas) ? c.subpastas : []).map((s) => ({
        nome: String(s?.nome ?? ""),
        links: (Array.isArray(s?.links) ? s.links : []).map((l) => ({ nome: String(l?.nome ?? ""), url: String(l?.url ?? "") })),
      })),
    }));
  }

  // Formato gravado no banco: sem espacos sobrando, sem linhas de link totalmente vazias e sem listas vazias.
  function limpar(lista) {
    const lks = (ls) => ls.map((l) => ({ nome: l.nome.trim(), url: l.url.trim() })).filter((l) => l.nome || l.url);
    return lista.map((c) => {
      const card = { nome: c.nome.trim(), cor: c.cor.toLowerCase() };
      const links = lks(c.links);
      if (links.length) card.links = links;
      const subs = c.subpastas.map((s) => ({ nome: s.nome.trim(), links: lks(s.links) }));
      if (subs.length) card.subpastas = subs;
      return card;
    });
  }

  const urlValida = (u) => /^https?:\/\/[^\s]+\.[^\s]+$/i.test(u) || /^https?:\/\/localhost/i.test(u);

  // Marca os campos com problema, abre o card e leva o cursor ate o primeiro.
  function validar() {
    document.querySelectorAll(".invalido").forEach((el) => { el.classList.remove("invalido"); el.removeAttribute("aria-invalid"); });
    const problemas = [];
    const marcar = (el, msg) => { el.classList.add("invalido"); el.setAttribute("aria-invalid", "true"); problemas.push([el, msg]); };
    document.querySelectorAll("#editor [data-campo]").forEach((el) => {
      const v = el.value.trim();
      const linha = el.closest(".ed-link");
      const outro = linha ? linha.querySelector(el.dataset.campo === "nome" ? "[data-campo=url]" : "[data-campo=nome]") : null;
      const linhaVazia = linha && !v && !outro.value.trim();
      if (linhaVazia) return;
      if (el.dataset.campo === "url" && !urlValida(v)) marcar(el, "Endereço inválido: use um endereço completo, como https://site.com.br.");
      else if (!v) marcar(el, el.dataset.campo === "card" ? "Dê um nome ao card." : el.dataset.campo === "subpasta" ? "Dê um nome à subpasta." : "Dê um nome ao link.");
    });
    if (!problemas.length) return true;
    const [el, msg] = problemas[0];
    const card = el.closest(".ed-card");
    if (card && !card.classList.contains("aberto")) card.querySelector(".ed-abrir").click();
    el.focus();
    mostrarErro(problemas.length === 1 ? msg : `${msg} Há ${problemas.length} campos para corrigir, marcados em vermelho.`);
    return false;
  }

  // ---------- interface ----------
  function mostrarErro(msg) { const e = $("erroEditor"); e.textContent = msg; e.hidden = !msg; }

  function atualizarStatus(msgSalvo, destacar) {
    const mudou = alterado();
    $("salvar").disabled = !mudou;
    $("descartar").disabled = !mudou;
    const s = $("status");
    if (destacar) { s.textContent = msgSalvo; s.className = "adm-status pendente"; return; }
    if (mudou) { s.textContent = "Alterações não salvas"; s.className = "adm-status pendente"; }
    else if (msgSalvo) { s.textContent = msgSalvo; s.className = "adm-status salvo"; }
    else { s.textContent = ""; s.className = "adm-status"; }
  }

  function botao(texto, aoClicar, { classe = "", titulo = "", desativado = false } = {}) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `adm-btn ${classe}`.trim();
    b.textContent = texto;
    if (titulo) { b.title = titulo; b.setAttribute("aria-label", titulo); }
    b.disabled = desativado;
    b.addEventListener("click", aoClicar);
    return b;
  }

  function campo(tipo, valor, rotulo, campoNome, aoMudar, placeholder = "") {
    const i = document.createElement("input");
    i.type = tipo;
    i.value = valor;
    i.placeholder = placeholder;
    i.dataset.campo = campoNome;
    i.setAttribute("aria-label", rotulo);
    i.maxLength = tipo === "url" ? 2000 : campoNome === "nome" ? 120 : 80;
    i.addEventListener("input", () => { i.classList.remove("invalido"); i.removeAttribute("aria-invalid"); aoMudar(i.value); atualizarStatus(); });
    if (tipo === "url") {
      // quem digita "site.com.br" quase sempre quer "https://site.com.br"
      i.addEventListener("blur", () => {
        const v = i.value.trim();
        if (v && !/^[a-z][a-z0-9+.-]*:/i.test(v)) { i.value = "https://" + v.replace(/^\/+/, ""); aoMudar(i.value); atualizarStatus(); }
      });
    }
    return i;
  }

  // Botoes de subir, descer e excluir de um item dentro de uma lista.
  function controles(lista, indice, nomeItem, confirmar) {
    const box = document.createElement("div");
    box.className = "ed-botoes";
    box.append(
      botao("↑", () => mover(lista, indice, -1), { classe: "adm-btn-icone", titulo: `Subir ${nomeItem}`, desativado: indice === 0 }),
      botao("↓", () => mover(lista, indice, 1), { classe: "adm-btn-icone", titulo: `Descer ${nomeItem}`, desativado: indice === lista.length - 1 }),
      botao("✕", () => {
        const pergunta = confirmar && confirmar();
        if (pergunta && !confirm(pergunta)) return;
        lista.splice(indice, 1);
        renderizar();
        atualizarStatus();
      }, { classe: "adm-btn-icone adm-btn-perigo", titulo: `Excluir ${nomeItem}` }),
    );
    return box;
  }

  function mover(lista, i, passo) {
    const j = i + passo;
    if (j < 0 || j >= lista.length) return;
    [lista[i], lista[j]] = [lista[j], lista[i]];
    renderizar();
    atualizarStatus();
  }

  function linhasDeLinks(links, contexto, lista) {
    const box = document.createElement("div");
    box.className = "ed-links";
    box.dataset.lista = lista;
    if (!links.length) {
      const p = document.createElement("p");
      p.className = "ed-vazio";
      p.textContent = "Nenhum link ainda.";
      box.append(p);
    }
    links.forEach((l, i) => {
      const linha = document.createElement("div");
      linha.className = "ed-link";
      linha.append(
        campo("text", l.nome, `Nome do link ${i + 1} ${contexto}`, "nome", (v) => { l.nome = v; }, "Nome do atalho"),
        campo("url", l.url, `Endereço do link ${i + 1} ${contexto}`, "url", (v) => { l.url = v; }, "https://..."),
        controles(links, i, `o link ${l.nome || i + 1}`, null),
      );
      box.append(linha);
    });
    return box;
  }

  const contar = (c) => c.links.length + c.subpastas.reduce((a, s) => a + s.links.length, 0);
  const resumo = (c) => {
    const n = contar(c);
    const partes = [`${n} ${n === 1 ? "link" : "links"}`];
    if (c.subpastas.length) partes.push(`${c.subpastas.length} ${c.subpastas.length === 1 ? "subpasta" : "subpastas"}`);
    return partes.join(" · ");
  };

  function renderizar() {
    const ed = $("editor");
    ed.replaceChildren();
    if (!dados.length) {
      const p = document.createElement("p");
      p.className = "ed-vazio";
      p.textContent = "Esta página ainda não tem cards. Clique em “+ Novo card” para começar.";
      ed.append(p);
    }
    dados.forEach((c, ci) => {
      const card = document.createElement("section");
      card.className = "ed-card" + (abertos.has(c) ? " aberto" : "");

      const topo = document.createElement("div");
      topo.className = "ed-card-topo";
      const faixa = document.createElement("span");
      faixa.className = "ed-faixa";
      faixa.style.background = c.cor;
      const abrir = document.createElement("button");
      abrir.type = "button";
      abrir.className = "ed-abrir";
      abrir.setAttribute("aria-expanded", String(abertos.has(c)));
      abrir.innerHTML = `<svg class="ed-seta" viewBox="0 0 24 24" fill="none" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg><span class="ed-nome"></span><span class="ed-resumo"></span>`;
      const nomeEl = abrir.querySelector(".ed-nome");
      const resumoEl = abrir.querySelector(".ed-resumo");
      nomeEl.textContent = c.nome || "(sem nome)";
      resumoEl.textContent = resumo(c);
      abrir.addEventListener("click", () => {
        if (abertos.has(c)) abertos.delete(c); else abertos.add(c);
        card.classList.toggle("aberto", abertos.has(c));
        abrir.setAttribute("aria-expanded", String(abertos.has(c)));
      });
      topo.append(faixa, abrir, controles(dados, ci, `o card ${c.nome}`, () => (contar(c) ? `Excluir o card “${c.nome}” e os ${contar(c)} links dentro dele?` : null)));
      card.append(topo);

      const corpo = document.createElement("div");
      corpo.className = "ed-corpo";

      const campos = document.createElement("div");
      campos.className = "ed-campos";
      const boxNome = document.createElement("div");
      const lNome = document.createElement("label");
      lNome.textContent = "Nome do card";
      const iNome = campo("text", c.nome, "Nome do card", "card", (v) => { c.nome = v; nomeEl.textContent = v || "(sem nome)"; }, "Ex.: Fiscal");
      boxNome.append(lNome, iNome);
      const boxCor = document.createElement("div");
      const lCor = document.createElement("label");
      lCor.textContent = "Cor";
      const cor = document.createElement("div");
      cor.className = "ed-cor";
      const iCor = document.createElement("input");
      iCor.type = "color";
      iCor.value = c.cor;
      iCor.setAttribute("aria-label", `Cor do card ${c.nome}`);
      iCor.addEventListener("input", () => { c.cor = iCor.value; faixa.style.background = iCor.value; atualizarStatus(); });
      cor.append(iCor);
      boxCor.append(lCor, cor);
      campos.append(boxNome, boxCor);
      corpo.append(campos);

      const tLinks = document.createElement("h3");
      tLinks.className = "ed-secao";
      tLinks.textContent = "Links";
      corpo.append(tLinks, linhasDeLinks(c.links, `do card ${c.nome}`, "card"));
      corpo.append(botao("+ Adicionar link", () => { c.links.push({ nome: "", url: "" }); renderizar(); focarUltimo(ci, "card"); atualizarStatus(); }, { classe: "ed-add" }));

      const tSub = document.createElement("h3");
      tSub.className = "ed-secao";
      tSub.textContent = "Subpastas";
      corpo.append(tSub);
      if (!c.subpastas.length) {
        const p = document.createElement("p");
        p.className = "ed-vazio";
        p.textContent = "Nenhuma subpasta. Use subpastas para agrupar links dentro do card.";
        corpo.append(p);
      }
      c.subpastas.forEach((s, si) => {
        const box = document.createElement("div");
        box.className = "ed-sub";
        const st = document.createElement("div");
        st.className = "ed-sub-topo";
        const sn = document.createElement("div");
        const ls = document.createElement("label");
        ls.textContent = "Nome da subpasta";
        sn.append(ls, campo("text", s.nome, `Nome da subpasta ${si + 1} do card ${c.nome}`, "subpasta", (v) => { s.nome = v; }, "Ex.: Empresa A"));
        st.append(sn, controles(c.subpastas, si, `a subpasta ${s.nome}`, () => (s.links.length ? `Excluir a subpasta “${s.nome}” e os ${s.links.length} links dentro dela?` : null)));
        box.append(st, linhasDeLinks(s.links, `da subpasta ${s.nome}`, `sub-${si}`));
        box.append(botao("+ Adicionar link na subpasta", () => { s.links.push({ nome: "", url: "" }); renderizar(); focarUltimo(ci, `sub-${si}`); atualizarStatus(); }, { classe: "ed-add" }));
        corpo.append(box);
      });
      corpo.append(botao("+ Nova subpasta", () => { c.subpastas.push({ nome: "", links: [{ nome: "", url: "" }] }); renderizar(); focarNovaSubpasta(ci); atualizarStatus(); }, { classe: "ed-add" }));

      card.append(corpo);
      ed.append(card);
    });
  }

  // depois de renderizar, os elementos sao novos: procura o card pela posicao e foca o campo
  const cardNaTela = (ci) => $("editor").querySelectorAll(".ed-card")[ci];
  function focarUltimo(ci, lista) {
    const nomes = cardNaTela(ci)?.querySelectorAll(`[data-lista="${lista}"] [data-campo=nome]`) ?? [];
    if (nomes.length) nomes[nomes.length - 1].focus();
  }
  function focarNovaSubpasta(ci) {
    const nomes = cardNaTela(ci)?.querySelectorAll("[data-campo=subpasta]") ?? [];
    if (nomes.length) nomes[nomes.length - 1].focus();
  }

  $("novoCard").addEventListener("click", () => {
    const c = { nome: "", cor: COR_PADRAO, links: [{ nome: "", url: "" }], subpastas: [] };
    dados.push(c);
    abertos.add(c);
    renderizar();
    atualizarStatus();
    const cards = $("editor").querySelectorAll(".ed-card");
    const ultimo = cards[cards.length - 1];
    ultimo.scrollIntoView({ behavior: "smooth", block: "center" });
    ultimo.querySelector("[data-campo=card]").focus();
  });

  sb.auth.onAuthStateChange((evento) => {
    if (evento === "SIGNED_OUT") { $("conta").hidden = true; mostrar("telaLogin"); }
  });

  iniciar();
})();
