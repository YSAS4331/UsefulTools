const $ = (selector, root = document) => root.querySelector(selector);
const EDITOR2_URL = "https://cdn.jsdelivr.net/gh/YSAS4331/Editor2@0.9.37/components/editor.js";
const LEXER_URL = "https://cdn.jsdelivr.net/gh/YSAS4331/Editor2@0.9.37/lexers/javascript.js";
const PARSER_URL = "https://cdn.jsdelivr.net/gh/YSAS4331/Editor2@0.9.37/parsers/javascript.js";
const LOAD_KEY = Symbol.for("UsefulTools.WebPlayground.Editor2");
const STORAGE_KEY = "UsefulTools.WebPlayground.Project.v1";
let cleanup = null;

const DEFAULT_FILES = {
  "index.html": {
    lang: "html",
    content: "<main class=\"app\">\n  <h1>Hello, Playground!</h1>\n  <p>複数ファイルのESMを試してみよう。</p>\n  <button id=\"hello\">Click me</button>\n</main>"
  },
  "style.css": {
    lang: "plain",
    content: "body {\n  margin: 0;\n  padding: 2rem;\n  font-family: system-ui, sans-serif;\n  color: #222;\n}\n\n.app { max-width: 42rem; margin: auto; }\nbutton { padding: .6rem 1rem; cursor: pointer; }"
  },
  "main.js": {
    lang: "javascript",
    content: "import { greet } from \"./utils.js\";\n\ndocument.querySelector(\"#hello\").addEventListener(\"click\", () => {\n  console.log(greet(\"UsefulTools\"));\n});"
  },
  "utils.js": {
    lang: "javascript",
    content: "export function greet(name) {\n  return `Hello, ${name}!`;\n}"
  },
  "importmap.json": {
    lang: "json",
    content: "{\n  \"imports\": {}\n}"
  }
};

const loadEditor2 = async () => {
  if (customElements.get("com-editor")) return;
  let promise = window[LOAD_KEY];
  if (!promise) {
    promise = import(EDITOR2_URL).then(() => customElements.whenDefined("com-editor"))
      .catch(error => { delete window[LOAD_KEY]; throw error; });
    window[LOAD_KEY] = promise;
  }
  await promise;
};

const pathNormalize = (value, from = "") => {
  const parts = from ? from.split("/").slice(0, -1) : [];
  for (const part of value.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!parts.length) throw new Error(`Import path escapes project root: ${value}`);
      parts.pop();
    } else {
      parts.push(part);
    }
  }
  return parts.join("/");
};

const toDataUrl = (content, mime) =>
  `data:${mime};charset=utf-8,${encodeURIComponent(content)}`;

const collectImportNodes = (value, output = [], visited = new Set()) => {
  if (!value || typeof value !== "object" || visited.has(value)) return output;
  visited.add(value);
  if (Array.isArray(value)) {
    for (const item of value) collectImportNodes(item, output, visited);
    return output;
  }
  if (["ImportDeclaration", "ExportNamedDeclaration", "ExportAllDeclaration"].includes(value.type) &&
      value.source && Number.isInteger(value.source.start) && Number.isInteger(value.source.end)) {
    output.push(value.source);
  } else if (value.type === "ImportExpression" && value.source?.type === "Literal" &&
      Number.isInteger(value.source.start) && Number.isInteger(value.source.end)) {
    output.push(value.source);
  }
  for (const [key, child] of Object.entries(value)) {
    if (["parent", "scope", "analysis"].includes(key)) continue;
    if (child && typeof child === "object") collectImportNodes(child, output, visited);
  }
  return output;
};

const createProjectRuntime = async (files, parserTools, externalMap) => {
  const { JavaScriptLexer, JavaScriptParser } = parserTools;
  const modules = Object.entries(files).filter(([name]) => /\.(?:m?js)$/i.test(name));
  const imports = Object.create(null);
  const moduleContents = new Map();
  const parseErrors = [];

  for (const [name, file] of modules) {
    const source = file.content ?? "";
    const tokens = JavaScriptLexer.tokenize(source);
    const parsed = JavaScriptParser.parse(tokens, source, { sourceType: "module" });
    if (parsed.diagnostics?.length) {
      parseErrors.push(...parsed.diagnostics.map(item => `${name}: ${item.message}`));
    }
    const nodes = collectImportNodes(parsed.ast);
    const replacements = [];
    for (const node of nodes) {
      const raw = node.value;
      if (typeof raw !== "string" || !raw.startsWith("./") && !raw.startsWith("../")) continue;
      const target = pathNormalize(raw, name);
      if (!files[target]) {
        parseErrors.push(`${name}: module not found: ${raw}`);
        continue;
      }
      if (!/\.(?:m?js)$/i.test(target)) {
        parseErrors.push(`${name}: JavaScript module以外はimportできません: ${raw}`);
        continue;
      }
      const alias = `__playground__/${target}`;
      imports[alias] = target;
      replacements.push({ start: node.start, end: node.end, value: JSON.stringify(alias) });
    }
    let transformed = source;
    for (const item of replacements.sort((a, b) => b.start - a.start)) {
      transformed = transformed.slice(0, item.start) + item.value + transformed.slice(item.end);
    }
    moduleContents.set(name, transformed);
  }

  for (const [name] of modules) imports[`__playground__/${name}`] = name;
  const importMap = { imports: {} };
  for (const [alias, target] of Object.entries(imports)) {
    importMap.imports[alias] = toDataUrl(moduleContents.get(target), "text/javascript");
  }
  for (const [specifier, url] of Object.entries(externalMap.imports ?? {})) {
    if (specifier.startsWith("__playground__/")) continue;
    if (typeof url === "string" && url.trim()) importMap.imports[specifier] = url;
  }
  return { importMap, parseErrors };
};

const init = async () => {
  cleanup?.();
  const root = $("#tool.web-playground");
  if (!root) return;
  const controller = new AbortController();
  const { signal } = controller;
  let initialFiles = DEFAULT_FILES;
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (saved && typeof saved === "object" && !Array.isArray(saved)) {
      const valid = Object.entries(saved).filter(([name, file]) =>
        /^[\\w.-]+$/.test(name) && file && typeof file.content === "string" &&
        typeof file.lang === "string"
      );
      if (valid.length) initialFiles = Object.fromEntries(valid);
    }
  } catch (error) {
    console.warn("[web-playground] 保存データを読み込めませんでした。", error);
  }
  const files = new Map(Object.entries(initialFiles).map(([name, file]) => [name, { ...file }]));
  const persist = () => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(files))); }
    catch (error) { console.warn("[web-playground] 自動保存に失敗しました。", error); }
  };
  const host = $("#editor-host", root);
  const tabs = $("#file-tabs", root);
  const status = $("#project-status", root);
  const activeName = $("#active-file-name", root);
  const statusMessage = $("#editor-status-message", root);
  const frame = $("#playground-preview", root);
  const consoleOutput = $("#console-output", root);
  let activeFile = "index.html";
  let editor = null;
  let parserTools = null;
  let runId = 0;
  let dirty = false;

  const setStatus = (message, error = false) => {
    status.textContent = message;
    status.classList.toggle("is-error", error);
  };
  const log = (level, values) => {
    const line = document.createElement("div");
    line.className = `console-line ${level}`;
    line.textContent = values.map(value => {
      if (typeof value === "string") return value;
      try { return JSON.stringify(value); } catch { return String(value); }
    }).join(" ");
    consoleOutput.querySelector(".console-empty")?.remove();
    consoleOutput.append(line);
    consoleOutput.scrollTop = consoleOutput.scrollHeight;
  };
  const renderTabs = () => {
    tabs.replaceChildren();
    for (const name of files.keys()) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "file-tab";
      button.setAttribute("role", "tab");
      button.setAttribute("aria-selected", String(name === activeFile));
      button.textContent = name;
      button.addEventListener("click", () => switchFile(name), { signal });
      tabs.append(button);
    }
  };
  const saveCurrent = () => {
    if (!editor || !files.has(activeFile)) return;
    files.get(activeFile).content = editor.value;
    persist();
    dirty = true;
    statusMessage.textContent = "未実行の変更あり";
  };
  const switchFile = name => {
    saveCurrent();
    activeFile = name;
    const file = files.get(name);
    const next = document.createElement("com-editor");
    next.setAttribute("lang", file.lang);
    next.setAttribute("tab", "2");
    next.setAttribute("aria-label", name);
    next.value = file.content;
    next.addEventListener("input", () => {
      files.get(activeFile).content = next.value;
      persist();
      dirty = true;
      statusMessage.textContent = "未実行の変更あり";
    }, { signal });
    host.replaceChildren(next);
    editor = next;
    activeName.textContent = name;
    renderTabs();
  };
  const getExternalMap = () => {
    const source = files.get("importmap.json")?.content ?? "{\"imports\":{}}";
    const value = JSON.parse(source);
    if (!value || typeof value !== "object" || !value.imports || typeof value.imports !== "object" || Array.isArray(value.imports)) {
      throw new Error("importmap.json は { \"imports\": {} } の形式にしてください。");
    }
    return value;
  };
  const run = async () => {
    saveCurrent();
    const id = ++runId;
    consoleOutput.replaceChildren();
    setStatus("依存関係を解析しています…");
    try {
      const externalMap = getExternalMap();
      const runtime = await createProjectRuntime(Object.fromEntries(files), parserTools, externalMap);
      if (runtime.parseErrors.length) {
        runtime.parseErrors.forEach(message => log("error", [message]));
        setStatus("Import解析に問題があります", true);
      }
      if (!files.has("main.js")) throw new Error("エントリーポイント main.js がありません。");
      const html = files.get("index.html")?.content ?? "";
      const css = files.get("style.css")?.content ?? "";
      const importMapText = JSON.stringify(runtime.importMap).replace(/</g, "\\u003c");
      const entry = "__playground__/main.js";
      const boot = `<script type="importmap">${importMapText}</script><script type="module">import ${JSON.stringify(entry)};</script>`;
      const bridge = `<script>
        const send = (level, args) => parent.postMessage({ __webPlayground: true, runId: ${id}, level, args: Array.from(args, value => {
          try { return typeof value === "object" && value !== null ? JSON.parse(JSON.stringify(value)) : String(value); }
          catch { return String(value); }
        }) }, "*");
        for (const level of ["log", "info", "warn", "error"]) {
          const original = console[level].bind(console);
          console[level] = (...args) => { original(...args); send(level, args); };
        }
        addEventListener("error", event => send("error", [event.message]));
        addEventListener("unhandledrejection", event => send("error", [event.reason?.message || event.reason]));
      <\/script>`;
      const injected = `<style>${css.replace(/<\/style/gi, "<\\/style")}</style>${bridge}${boot}`;
      const headTag = /<head(?:\\s[^>]*)?>/i;
      const documentText = headTag.test(html)
        ? html.replace(headTag, match => match + injected)
        : injected + html;
      frame.srcdoc = documentText;
      if (!runtime.parseErrors.length) setStatus("実行しました");
      dirty = false;
      statusMessage.textContent = "実行済み";
    } catch (error) {
      log("error", [error.message]);
      setStatus("実行に失敗しました", true);
    }
  };

  try {
    const [, lexerModule, parserModule] = await Promise.all([
      loadEditor2(),
      import(LEXER_URL),
      import(PARSER_URL)
    ]);
    if (!root.isConnected) return;
    parserTools = { JavaScriptLexer: lexerModule.JavaScriptLexer, JavaScriptParser: parserModule.JavaScriptParser };
    switchFile(activeFile);
  } catch (error) {
    host.textContent = "Editor2の読み込みに失敗しました: " + error.message;
    setStatus("Editor2を読み込めませんでした", true);
    console.error("[web-playground] Editor2 load failed", error);
    return;
  }

  root.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.id === "run-project" || button.id === "refresh-preview") run();
    if (button.id === "clear-console") consoleOutput.replaceChildren();
    if (button.id === "add-file") {
      const name = prompt("ファイル名を入力してください（例: helper.js）");
      if (!name) return;
      if (name.includes("/") || name.includes("\\") || name.startsWith(".") || files.has(name) || !/^[\w.-]+$/.test(name)) {
        setStatus("使用できないファイル名です", true);
        return;
      }
      const extension = name.split(".").pop().toLowerCase();
      const lang = extension === "html" ? "html" : extension === "js" || extension === "mjs" ? "javascript" : extension === "json" ? "json" : "plain";
      files.set(name, { lang, content: "" });
      persist();
      switchFile(name);
    }
  }, { signal });

  window.addEventListener("message", event => {
    const data = event.data;
    if (event.source !== frame.contentWindow || !data?.__webPlayground || data.runId !== runId) return;
    log(data.level, data.args ?? []);
  }, { signal });

  cleanup = () => {
    controller.abort();
    frame.srcdoc = "";
    editor = null;
  };
  renderTabs();
  run();
};

const unmount = () => {
  cleanup?.();
  cleanup = null;
};

export { init, unmount };
