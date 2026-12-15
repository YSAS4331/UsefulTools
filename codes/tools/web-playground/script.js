import { initEditors, loadEditor2, loadEditor2Modules } from "/assets/scripts/editor2.js";
import { createModuleCompletionExtension } from "./module-completion.js";
import { VFS } from "https://cdn.jsdelivr.net/gh/YSAS4331/VFS@1.0.0/vfs.min.js";

const $ = (selector, root = document) => root.querySelector(selector);
const STORAGE_KEY = "UsefulTools.WebPlayground.Project.v1";
let cleanup = null;

const DEFAULT_FILES = {
  "index.html": {
    lang: "html",
    content: "<main class=\"app\">\n  <h1>Hello, Playground!</h1>\n  <p>HTML・CSS・JavaScriptを自由に追加して試してみよう。</p>\n</main>"
  }
};

const isValidProjectPath = value => typeof value === "string" && value.length > 0 && !value.startsWith("/") && !value.includes("\\") && value.split("/").every(part => part && part !== "." && part !== ".." && /^[\w.-]+$/.test(part) && !part.startsWith("."));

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

const readStyleEntries = html => {
  const entries = [];
  const pattern = /<link\b([^>]*)>/gi;
  for (const match of html.matchAll(pattern)) {
    const attributes = match[1];
    const rel = attributes.match(/\brel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    if (!(rel?.[1] ?? rel?.[2] ?? rel?.[3] ?? "").toLowerCase().split(/\s+/).includes("stylesheet")) continue;
    const href = attributes.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    if (!href) continue;
    entries.push({
      raw: href[1] ?? href[2] ?? href[3],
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



const init = async () => {
  cleanup?.();
  const root = $("#tool.web-playground");
  if (!root) return;
  const controller = new AbortController();
  const { signal } = controller;
  let initialFiles = DEFAULT_FILES;
  let initialFolders = [];
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (saved && typeof saved === "object" && !Array.isArray(saved)) {
      initialFolders = Array.isArray(saved.__folders) ? saved.__folders.filter(isValidProjectPath) : [];
      const valid = Object.entries(saved).filter(([name, file]) =>
        name !== "importmap.json" && isValidProjectPath(name) && file && typeof file.content === "string" &&
        typeof file.lang === "string"
      );
      if (valid.length) initialFiles = Object.fromEntries(valid);
    }
  } catch (error) {
    console.warn("[web-playground] 保存データを読み込めませんでした。", error);
  }
  const fs = new VFS();
  await fs.ready;
  const files = new Map();
  const folderPaths = new Set(initialFolders);
  const ensureVfsDirectory = async path => {
    let current = "";
    for (const part of path.split("/").filter(Boolean)) {
      current += "/" + part;
      folderPaths.add(current.slice(1));
      if (!(await fs.exists(current))) await fs.mkdir(current);
    }
  };
  for (const folder of initialFolders) await ensureVfsDirectory(folder);
  for (const [name, file] of Object.entries(initialFiles)) {
    if (!isValidProjectPath(name)) continue;
    const directory = name.includes("/") ? name.slice(0, name.lastIndexOf("/")) : "";
    if (directory) await ensureVfsDirectory(directory);
    await fs.writeTextFile("/" + name, file.content);
    files.set(name, { ...file });
  }
  let fsWriteQueue = Promise.resolve();
  const writeVfsFile = (name, content) => {
    fsWriteQueue = fsWriteQueue.catch(() => {}).then(async () => {
      const directory = name.includes("/") ? name.slice(0, name.lastIndexOf("/")) : "";
      if (directory) await ensureVfsDirectory(directory);
      await fs.writeTextFile("/" + name, content);
    });
    return fsWriteQueue;
  };
  const readVfsFile = async name => fs.readTextFile(`/${name}`);
  const readProjectSnapshot = async () => {
    await fsWriteQueue;
    const snapshot = Object.create(null);
    for (const [name, metadata] of files) {
      const content = await readVfsFile(name);
      metadata.content = content;
      snapshot[name] = { lang: metadata.lang, content };
    }
    return snapshot;
  };
  const persist = () => {
    try { const saved = Object.fromEntries(files); saved.__folders = [...folderPaths]; localStorage.setItem(STORAGE_KEY, JSON.stringify(saved)); }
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
  const editorInstances = new Map();
  let editorCleanup = null;
  let parserTools = null;
  let runId = 0;
  let dirty = false;

  const setStatus = (message, error = false) => {
    status.textContent = message;
    if (error) status.setAttribute("state", "error");
    else status.removeAttribute("state");
  };
  const setView = view => {
    root.querySelectorAll(".view-tab").forEach(button => {
      const active = button.dataset.view === view;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", String(active));
    });
    root.querySelectorAll("[data-panel]").forEach(panel => {
      panel.hidden = panel.dataset.panel !== view;
    });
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
  const expandedFolders = new Set([""]);
  const expandFolderPath = path => {
    let current = "";
    for (const part of path.split("/").filter(Boolean)) { current = current ? current + "/" + part : part; expandedFolders.add(current); }
  };
  const renderTabs = () => {
    tabs.replaceChildren();
    const tree = { folders: new Map(), files: [], path: "" };
    const ensureTreeFolder = path => {
      let node = tree;
      let current = "";
      for (const part of path.split("/").filter(Boolean)) {
        current = current ? current + "/" + part : part;
        if (!node.folders.has(part)) node.folders.set(part, { folders: new Map(), files: [], path: current });
        node = node.folders.get(part);
      }
    };
    for (const folder of folderPaths) ensureTreeFolder(folder);
    for (const name of files.keys()) {
      const parts = name.split("/");
      let node = tree;
      for (const part of parts.slice(0, -1)) {
        if (!node.folders.has(part)) node.folders.set(part, { folders: new Map(), files: [], path: node.path ? node.path + "/" + part : part });
        node = node.folders.get(part);
      }
      node.files.push({ name, label: parts[parts.length - 1] });
    }
    const renderNode = (node, depth = 0) => {
      for (const [folder, child] of [...node.folders].sort(([a], [b]) => a.localeCompare(b))) {
        const button = document.createElement("button");
        button.type = "button"; button.className = "file-tree-item file-tree-folder";
        button.style.paddingLeft = (depth * 14 + 8) + "px";
        button.setAttribute("aria-expanded", String(expandedFolders.has(child.path)));
        const icon = document.createElement("i"); icon.setAttribute("data-lucide", expandedFolders.has(child.path) ? "chevron-down" : "chevron-right");
        const folderIcon = document.createElement("i"); folderIcon.setAttribute("data-lucide", "folder");
        const label = document.createElement("span"); label.textContent = folder;
        button.append(icon, folderIcon, label);
        button.addEventListener("click", () => { expandedFolders.has(child.path) ? expandedFolders.delete(child.path) : expandedFolders.add(child.path); renderTabs(); }, { signal });
        tabs.append(button);
        if (expandedFolders.has(child.path)) renderNode(child, depth + 1);
      }
      for (const file of node.files.sort((a, b) => a.label.localeCompare(b.label))) {
        const button = document.createElement("button");
        button.type = "button"; button.className = "file-tree-item file-tree-file";
        button.style.paddingLeft = (depth * 14 + 26) + "px";
        button.setAttribute("role", "tab"); button.setAttribute("aria-selected", String(file.name === activeFile));
        const icon = document.createElement("i"); icon.setAttribute("data-lucide", file.label.endsWith(".html") ? "file-code" : file.label.endsWith(".css") ? "file-code-2" : "file");
        const label = document.createElement("span"); label.textContent = file.label;
        button.append(icon, label); button.title = file.name;
        button.addEventListener("click", () => { switchFile(file.name); }, { signal });
        tabs.append(button);
      }
    };
    renderNode(tree);
    window.lucide?.createIcons?.();
  };
  const saveCurrent = () => {
    if (!editor || !files.has(activeFile)) return;
    files.get(activeFile).content = editor.value;
    writeVfsFile(activeFile, editor.value).catch(error => {
      console.warn("[web-playground] VFSへの保存に失敗しました。", error);
      setStatus("ファイルの保存に失敗しました", true);
    });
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
    await fsWriteQueue;
    file.content = await readVfsFile(name);
    let next = editorInstances.get(name);
    if (!next) {
      next = document.createElement("com-editor");
      next.setAttribute("lang", file.lang);
      next.setAttribute("tab", "2");
      next.setAttribute("aria-label", name);
      next.value = file.content;
      next.addEventListener("input", () => {
        files.get(name).content = next.value;
        writeVfsFile(name, next.value).catch(error => {
          console.warn("[web-playground] VFSへの保存に失敗しました。", error);
          setStatus("ファイルの保存に失敗しました", true);
        });
        persist();
        dirty = true;
        statusMessage.textContent = "未実行の変更あり";
      }, { signal });
      editorInstances.set(name, next);
    } else {
      next.setAttribute("aria-label", name);
    }
    host.replaceChildren(next);
    editor = next;
    const html = files.has("index.html") ? await readVfsFile("index.html") : "";
    const scriptEntries = readScriptEntries(html);
    const moduleEntry = scriptEntries.find(entry => {
      if (!entry.module) return false;
      try { return pathNormalize(entry.raw, "index.html") === name; }
      catch { return false; }
    });
    editorCleanup = await initEditors([next]);
    next.sourceType = moduleEntry ? "module" : "script";
    const cleanupDependencyCompletion = createModuleCompletionExtension(next, name, files, parserTools);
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
      const projectFiles = await readProjectSnapshot();
      const html = projectFiles["index.html"]?.content ?? "";
      const scriptEntries = readScriptEntries(html);
      const styleEntries = readStyleEntries(html);
      const moduleEntries = [];
      const replacements = [];
      for (const entry of scriptEntries) {
        let target;
        try { target = pathNormalize(entry.raw, "index.html"); }
        catch { continue; }
        const file = projectFiles[target];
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
      for (const entry of styleEntries) {
        let target;
        try { target = pathNormalize(entry.raw, "index.html"); }
        catch { continue; }
        const file = projectFiles[target];
        if (!file || !/\.css$/i.test(target)) continue;
        const safeCss = (file.content ?? "").replace(/<\/style/gi, "<\\/style");
        replacements.push({
          start: entry.start,
          end: entry.end,
          value: `<style>\n${safeCss}\n</style>`
        });
      }
      const runtime = await createProjectRuntime(projectFiles, parserTools, moduleEntries);
      if (runtime.parseErrors.length) {
        runtime.parseErrors.forEach(message => log("error", [message]));
        setStatus("Import解析に問題があります", true);
      }
      let outputHtml = html;
      for (const item of replacements.sort((a, b) => b.start - a.start)) {
        outputHtml = outputHtml.slice(0, item.start) + item.value + outputHtml.slice(item.end);
      }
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
      const injected = `<style>html,body{background-color:#fff;color:#000;}</style>${bridge}${boot}`;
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
    const [, modules] = await Promise.all([loadEditor2(), loadEditor2Modules()]);
    if (!root.isConnected) return;
    parserTools = modules;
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
    if (button.classList.contains("view-tab")) { setView(button.dataset.view); return; }
    if (button.id === "run-project") { run(); setView("preview"); }
    if (button.id === "refresh-preview") run();
    if (button.id === "clear-console") consoleOutput.replaceChildren();
    if (button.id === "add-file") {
      const name = prompt("ファイルパスを入力してください（例: src/helper.js）");
      if (!name) return;
      if (!isValidProjectPath(name) || files.has(name) || folderPaths.has(name) || [...folderPaths].some(path => path.startsWith(name + "/"))) { setStatus("使用できないファイルパスです", true); return; }
      const extension = name.split(".").pop().toLowerCase();
      const lang = extension === "html" ? "html" : extension === "js" || extension === "mjs" ? "javascript" : extension === "css" ? "css" : extension === "json" ? "json" : "plain";
      files.set(name, { lang, content: "" });
      writeVfsFile(name, "").then(() => {
        persist();
        const parent = name.includes("/") ? name.slice(0, name.lastIndexOf("/")) : "";
        if (parent) expandFolderPath(parent);
        switchFile(name);
      }).catch(error => { files.delete(name); setStatus("ファイルを作成できませんでした: " + error.message, true); });
    }
    if (button.id === "add-folder") {
      const path = prompt("フォルダパスを入力してください（例: src/components）");
      if (!path) return;
      if (!isValidProjectPath(path) || folderPaths.has(path) || files.has(path)) { setStatus("使用できないフォルダパスです", true); return; }
      fsWriteQueue = fsWriteQueue.catch(() => {}).then(() => ensureVfsDirectory(path));
      fsWriteQueue.then(() => { expandFolderPath(path); persist(); renderTabs(); setStatus("フォルダを作成しました"); })
        .catch(error => setStatus("フォルダを作成できませんでした: " + error.message, true));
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
    fsWriteQueue.finally(() => fs.close()).catch(error => console.warn("[web-playground] VFSの終了に失敗しました。", error));
  };
  renderTabs();
  run();
};

const unmount = () => {
  cleanup?.();
  cleanup = null;
};

export { init, unmount };
