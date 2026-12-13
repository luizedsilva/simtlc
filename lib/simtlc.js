/*
 * simtlc — simuladores de Teoria de Linguagens e Compiladores no navegador.
 *
 * Núcleo comum aos simuladores. Cada simulador (lib/er-af.js, ...) se registra com
 * SimTLC.register(nome, montar) e é montado em qualquer elemento da página:
 *
 *   <div class="simtlc" data-sim="er-af">(0|1)*01</div>
 *   <script>SimTLC.autoMount();</script>
 *
 * O texto do elemento é a entrada inicial do simulador (uma expressão regular, uma
 * gramática, ...). Os demais atributos data-* são opções de cada simulador.
 *
 * API:
 *   SimTLC.register(nome, montar)   registra um simulador: montar(elemento, opções)
 *   SimTLC.mount(elemento, opções)  monta o simulador indicado em data-sim (ou opções.sim)
 *   SimTLC.autoMount(seletor)       monta todos os elementos (padrão: ".simtlc[data-sim]")
 *   SimTLC.graphviz(dot)            Promise com o <svg> desenhado pelo Graphviz (Viz.js)
 *   SimTLC.ui                       funções de apoio à interface (el, button, tabs, ...)
 */
(function (global) {
  "use strict";

  const doc = global.document;
  const registry = Object.create(null);

  // Viz.js (Graphviz em WebAssembly). Só é baixado quando algum diagrama é desenhado.
  // A página pode trocar o endereço com window.SIMTLC_VIZ_URL.
  const DEFAULT_VIZ = "https://cdn.jsdelivr.net/npm/@viz-js/viz@3.32.0/dist/viz-global.js";

  // ---------- interface ----------

  function el(tag, cls, text) {
    const node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function button(label, cls, title) {
    const b = el("button", "simtlc-btn" + (cls ? " " + cls : ""), label);
    b.type = "button";
    if (title) b.title = title;
    return b;
  }

  // Abas: [[id, rótulo], ...] -> { bar, select(id), current(), onChange(fn) }
  function tabs(list) {
    const bar = el("div", "simtlc-tabs");
    bar.setAttribute("role", "tablist");
    const buttons = {};
    let current = null;
    let listener = null;
    for (const [id, label, title] of list) {
      const b = button(label, "simtlc-tab", title);
      b.setAttribute("role", "tab");
      b.addEventListener("click", () => select(id));
      buttons[id] = b;
      bar.appendChild(b);
    }
    function select(id) {
      if (!buttons[id]) return;
      current = id;
      for (const k in buttons) {
        buttons[k].classList.toggle("simtlc-active", k === id);
        buttons[k].setAttribute("aria-selected", k === id ? "true" : "false");
      }
      if (listener) listener(id);
    }
    return {
      bar,
      select,
      current: () => current,
      onChange(fn) { listener = fn; },
      button: (id) => buttons[id],
    };
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // ---------- Graphviz ----------

  const loading = Object.create(null);

  function loadScript(src) {
    if (!loading[src]) {
      loading[src] = new Promise((resolve, reject) => {
        const s = doc.createElement("script");
        s.src = src;
        s.async = true;
        s.onload = resolve;
        s.onerror = () => {
          delete loading[src];
          reject(new Error("não foi possível carregar " + src));
        };
        doc.head.appendChild(s);
      });
    }
    return loading[src];
  }

  let vizPromise = null;

  function viz() {
    if (!vizPromise) {
      vizPromise = (async () => {
        if (typeof global.Viz === "undefined") await loadScript(global.SIMTLC_VIZ_URL || DEFAULT_VIZ);
        return global.Viz.instance();
      })();
      vizPromise.catch(() => { vizPromise = null; });
    }
    return vizPromise;
  }

  async function graphviz(dot) {
    const v = await viz();
    const svg = v.renderSVGElement(dot);
    // O tamanho natural do desenho vira o tamanho máximo; a largura acompanha a página.
    const w = parseFloat(svg.getAttribute("width"));
    const h = parseFloat(svg.getAttribute("height"));
    if (!svg.getAttribute("viewBox") && w && h) svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    if (w) {
      svg.style.maxWidth = w + "pt";
      // abaixo de 70% do tamanho natural o texto fica pequeno demais: a área rola para o lado
      svg.style.minWidth = Math.round(w * 0.7) + "pt";
    }
    svg.removeAttribute("width");
    svg.removeAttribute("height");
    svg.classList.add("simtlc-svg");
    // O Graphviz põe um <title> em cada nó e aresta; o navegador os mostraria como dica.
    for (const t of svg.querySelectorAll("title")) t.remove();
    return svg;
  }

  // ---------- montagem ----------

  function register(name, mountFn) {
    registry[name] = mountFn;
  }

  function mount(target, options) {
    if (typeof target === "string") target = doc.querySelector(target);
    if (!target || target.__simtlc) return target && target.__simtlc;
    const name = (options && options.sim) || target.dataset.sim;
    const fn = registry[name];
    if (!fn) {
      console.warn(`simtlc: simulador "${name}" não carregado`);
      return null;
    }
    // O texto inicial pode vir dentro de um <pre> (blocos de código do Quarto).
    const pre = target.querySelector("pre");
    const text = (pre ? pre.textContent : target.textContent).replace(/^\n+|\s+$/g, "");
    target.textContent = "";
    target.classList.add("simtlc", "simtlc-sim-" + name, "simtlc-" + (target.dataset.layout || "inline"));
    const instance = fn(target, Object.assign({ text }, target.dataset, options || {}));
    target.__simtlc = instance || true;
    return instance;
  }

  function autoMount(selector, options) {
    return Array.from(doc.querySelectorAll(selector || ".simtlc[data-sim]")).map((n) => mount(n, options));
  }

  global.SimTLC = {
    version: "0.1.0",
    register,
    mount,
    autoMount,
    graphviz,
    ui: { el, button, tabs, escapeHtml },
    sims: registry,
  };
})(typeof window !== "undefined" ? window : globalThis);
