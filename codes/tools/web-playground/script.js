import { initEditors, loadEditor2 } from "/assets/scripts/editor2.js";

const $ = (selector, root = document) => root.querySelector(selector);
const LEXER_URL = "https://cdn.jsdelivr.net/gh/YSAS4331/Editor2@b2f5db864044eced05774b26cb9b17229667f5ca/lexers/javascript.js";
const PARSER_URL = "https://cdn.jsdelivr.net/gh/YSAS4331/Editor2@b2f5db864044eced05774b26cb9b17229667f5ca/parsers/javascript.js";
const STORAGE_KEY = "UsefulTools.WebPlayground.Project.v1";
let cleanup = null;

const DEFAULT_FILES = {
  "index.html": {
    lang: "html",
    content: "<main class=\"app\">\n  <h1>Hello, Playground!</h1>\n  <p>HTML・CSS・JavaScriptを自由に追加して試してみよう。</p>\n</main>"
  }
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

const createProjectRuntime = async (files, parserTools, entries = []) => {
  const { JavaScriptLexer, JavaScriptParser } = parserTools;
  const imports = Object.create(null);
  const moduleContents = new Map();
  const parseErrors = [];
  const pending = [...entries];
  const visited = new Set();
  while (pending.length) {
    const name = pending.shift();
    if (visited.has(name)) continue;
    visited.add(name);
    const file = files[name];
    if (!file || !/\.(?:m?js)$/i.test(name)) continue;
    const source = file.content ?? "";
    const tokens = JavaScriptLexer.tokenize(source);
    const parsed = JavaScriptParser.parse(tokens, source, { sourceType: "module" });
    if (parsed.diagnostics?.length) parseErrors.push(...parsed.diagnostics.map(item => `${name}: ${item.message}`));
    const nodes = collectImportNodes(parsed.ast);
    const replacements = [];
    for (const node of nodes) {
      const raw = node.value;
      if (typeof raw !== "string" || (!raw.startsWith("./") && !raw.startsWith("../"))) continue;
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
      pending.push(target);
      replacements.push({ start: node.start, end: node.end, value: JSON.stringify(alias) });
    }
    let transformed = source;
    for (const item of replacements.sort((a, b) => b.start - a.start)) {
      transformed = transformed.slice(0, item.start) + item.value + transformed.slice(item.end);
    }
    moduleContents.set(name, transformed);
  }
  for (const name of visited) {
    if (moduleContents.has(name)) imports[`__playground__/${name}`] = name;
  }
  const importMap = { imports: {} };
  for (const [alias, target] of Object.entries(imports)) {
    importMap.imports[alias] = toDataUrl(moduleContents.get(target), "text/javascript");
  }
  return { importMap, parseErrors };
};

const readScriptEntries = html => {
  const entries = [];
  const pattern = /<script\b([^>]*)>(?:[\s\S]*?<\/script\s*>|)/gi;
  for (const match of html.matchAll(pattern)) {
    const attributes = match[1];
    const src = attributes.match(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    if (!src) continue;
    const type = attributes.match(/\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    entries.push({
      raw: src[1] ?? src[2] ?? src[3],
      module: (type?.[1] ?? type?.[2] ?? type?.[3] ?? "").toLowerCase() === "module",
      start: match.index,
      end: match.index + match[0].length
    });
  }
  return entries;
};


const collectAstNodes = (root, predicate) => {
  const output = [];
  const visited = new Set();
  const visit = value => {
    if (!value || typeof value !== "object" || visited.has(value)) return;
    visited.add(value);
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (typeof value.type === "string" && predicate(value)) output.push(value);
    for (const [key, child] of Object.entries(value)) {
      if (["parent", "scope", "analysis"].includes(key)) continue;
      if (child && typeof child === "object") visit(child);
    }
  };
  visit(root);
  return output;
};

const createDependencyCompletion = (editor, activeName, files, parserTools) => {
  const parsedCache = new Map();
  const parseFile = (name, source, sourceType = "module") => {
    const key = sourceType + "\\0" + source;
    const cached = parsedCache.get(name);
    if (cached?.key === key) return cached.ast;
    const tokens = parserTools.JavaScriptLexer.tokenize(source);
    const result = parserTools.JavaScriptParser.parse(tokens, source, { sourceType });
    parsedCache.set(name, { key, ast: result.ast });
    return result.ast;
  };

  const getClassMembers = (classNode, classMap, visited = new Set()) => {
    if (!classNode || visited.has(classNode)) return [];
    visited.add(classNode);
    const members = new Map();
    if (classNode.superClass?.type === "Identifier") {
      const parent = classMap.get(classNode.superClass.name);
      for (const member of getClassMembers(parent, classMap, visited)) members.set(member.label, member);
    }
    const body = classNode.body?.body ?? [];
    for (const member of body) {
      const name = member.key?.name ?? member.key?.value;
      if (!name || member.static || member.kind === "constructor") continue;
      if (member.type === "MethodDefinition") {
        members.set(name, {
          label: name,
          insertText: name,
          kind: "function",
          detail: "Instance method"
        });
      } else if (member.type === "PropertyDefinition") {
        members.set(name, {
          label: name,
          insertText: name,
          kind: "property",
          detail: "Instance property"
        });
      }
    }

    for (const constructor of body.filter(member =>
      member.type === "MethodDefinition" && member.kind === "constructor"
    )) {
      const assignments = collectAstNodes(constructor.body, node =>
        node.type === "AssignmentExpression" &&
        node.left?.type === "MemberExpression" &&
        node.left.object?.type === "ThisExpression" &&
        !node.left.computed &&
        node.left.property?.type === "Identifier"
      );
      for (const assignment of assignments) {
        const name = assignment.left.property.name;
        members.set(name, {
          label: name,
          insertText: name,
          kind: "property",
          detail: "Instance property"
        });
      }
    }
    return [...members.values()];
  };

  return editor.completions.add({
    id: "web-playground:module-members",
    priority: 100,

    provide(context) {
      const { source, position, ast, symbols, analysis, memberIndex } = context;
      const before = source.slice(0, position);
      const access = before.match(/([$A-Z_a-z][$\w]*)\s*(?:\?\.|\.)\s*([$A-Z_a-z][$\w]*)?$/);
      if (!access) return [];

      try {
        const currentAst = ast ?? parseFile(activeName, source, editor.sourceType);
        const imports = new Map();
        for (const declaration of currentAst?.body ?? []) {
          if (declaration.type !== "ImportDeclaration" || typeof declaration.source?.value !== "string") continue;
          const raw = declaration.source.value;
          if (!raw.startsWith("./") && !raw.startsWith("../")) continue;
          let target;
          try { target = pathNormalize(raw, activeName); } catch { continue; }
          for (const specifier of declaration.specifiers ?? []) {
            const local = specifier.local?.name;
            if (!local) continue;
            const imported = specifier.type === "ImportDefaultSpecifier" ? "default" :
              specifier.type === "ImportNamespaceSpecifier" ? "*" :
              specifier.imported?.name ?? specifier.imported?.value;
            imports.set(local, { target, imported });
          }
        }

        const instance = (symbols ?? []).find(symbol =>
          symbol.name === access[1] &&
          symbol.initializer?.type === "NewExpression" &&
          symbol.initializer.callee?.type === "Identifier"
        );
        const variable = instance?.declaration?.type === "VariableDeclarator"
          ? instance.declaration
          : collectAstNodes(currentAst, node =>
              node.type === "VariableDeclarator" &&
              node.id?.type === "Identifier" &&
              node.id.name === access[1] &&
              node.init?.type === "NewExpression" &&
              node.init.callee?.type === "Identifier"
            )[0];
        if (!variable) return [];

        const importedClass = imports.get(variable.init.callee.name);
        if (!importedClass || importedClass.imported === "*") return [];
        const targetFile = files.get(importedClass.target);
        if (!targetFile) return [];
        const targetAst = parseFile(importedClass.target, targetFile.content, "module");
        const exportedClasses = new Map();
        for (const statement of targetAst?.body ?? []) {
          if (statement.type !== "ExportNamedDeclaration") continue;
          const declaration = statement.declaration;
          if (declaration?.type === "ClassDeclaration" && declaration.id?.name) {
            exportedClasses.set(declaration.id.name, declaration);
          }
        }
        const classNode = exportedClasses.get(importedClass.imported);
        if (!classNode) return [];

        const prefix = access[2] ?? "";
        const items = getClassMembers(classNode, exportedClasses).filter(item =>
          item.label.toLowerCase().startsWith(prefix.toLowerCase())
        );
        if (!items.length) return [];
        return {
          items,
          prefix,
          from: position - prefix.length,
          to: position,
          shouldShow: true
        };
      } catch (error) {
        console.warn("[web-playground] 依存関係の補完解析に失敗しました。", error);
        return [];
      }
    }
  });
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
        name !== "importmap.json" && /^[\\w.-]+$/.test(name) && file && typeof file.content === "string" &&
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
  let editorCleanup = null;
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
      button.addEventListener("click", () => { switchFile(name); }, { signal });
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
  const switchFile = async name => {
    saveCurrent();
    editorCleanup?.();
    editorCleanup = null;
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
    const html = files.get("index.html")?.content ?? "";
    const scriptEntries = readScriptEntries(html);
    const moduleEntry = scriptEntries.find(entry => {
      if (!entry.module) return false;
      try { return pathNormalize(entry.raw, "index.html") === name; }
      catch { return false; }
    });
    editorCleanup = await initEditors([next]);
    next.sourceType = moduleEntry ? "module" : "script";
    const cleanupDependencyCompletion = createDependencyCompletion(next, name, files, parserTools);
    const previousCleanup = editorCleanup;
    editorCleanup = () => {
      cleanupDependencyCompletion();
      previousCleanup?.();
    };
    activeName.textContent = name;
    renderTabs();
  };
  const run = async () => {
    saveCurrent();
    const id = ++runId;
    consoleOutput.replaceChildren();
    setStatus("依存関係を解析しています…");
    try {
      const html = files.get("index.html")?.content ?? "";
      const scriptEntries = readScriptEntries(html);
      const moduleEntries = [];
      const replacements = [];
      for (const entry of scriptEntries) {
        let target;
        try { target = pathNormalize(entry.raw, "index.html"); }
        catch { continue; }
        const file = files.get(target);
        if (!file || !/\.(?:m?js)$/i.test(target)) continue;
        if (entry.module) {
          moduleEntries.push(target);
          replacements.push({
            start: entry.start,
            end: entry.end,
            value: `<script type="module">import ${JSON.stringify(`__playground__/${target}`)};</script>`
          });
        } else {
          const safeSource = (file.content ?? "").replace(/<\/script/gi, "<\\/script");
          replacements.push({ start: entry.start, end: entry.end, value: `<script>${safeSource}</script>` });
        }
      }
      const runtime = await createProjectRuntime(Object.fromEntries(files), parserTools, moduleEntries);
      if (runtime.parseErrors.length) {
        runtime.parseErrors.forEach(message => log("error", [message]));
        setStatus("Import解析に問題があります", true);
      }
      let outputHtml = html;
      for (const item of replacements.sort((a, b) => b.start - a.start)) {
        outputHtml = outputHtml.slice(0, item.start) + item.value + outputHtml.slice(item.end);
      }
      const css = files.get("style.css")?.content ?? "";
      const hasModules = moduleEntries.length > 0;
      const importMapText = JSON.stringify(runtime.importMap).replace(/</g, "\\u003c");
      const boot = hasModules ? `<script type="importmap">${importMapText}</script>` : "";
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
      const injected = `<style>html,body{background-color:#fff;color:#000;}\n${css.replace(/<\/style/gi, "<\\/style")}</style>${bridge}${boot}`;
      const headTag = /<head(?:\\s[^>]*)?>/i;
      const documentText = headTag.test(outputHtml)
        ? outputHtml.replace(headTag, match => match + injected)
        : injected + outputHtml;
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
    await switchFile(activeFile);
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
    editorCleanup?.();
    editorCleanup = null;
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
