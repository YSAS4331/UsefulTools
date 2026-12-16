// Build a language-specific external analysis context from the active file's
// reachable local ES-module dependencies. Editor2 remains unaware of VFS paths.
const normalizePath = (value, from = "") => {
  const parts = from ? from.split("/").slice(0, -1) : [];
  for (const part of String(value).split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!parts.length) return null;
      parts.pop();
    } else {
      parts.push(part);
    }
  }
  return parts.join("/");
};

const createModuleCompletionContext = (editor, activeName, files, parserTools, editorInstances = new Map()) => {
  const { JavaScriptLexer, JavaScriptParser, ScopeAnalyzer } = parserTools;
  const cache = new Map();
  const contextId = "web-playground:project";
  let disposed = false;
  let refreshQueued = false;

  const parse = (name, source) => {
    const cached = cache.get(name);
    if (cached?.source === source) return cached.result;
    const tokens = JavaScriptLexer.tokenize(source);
    const parsed = JavaScriptParser.parse(tokens, source, { sourceType: "module" });
    const analysis = ScopeAnalyzer.analyze(parsed.ast, source);
    const result = { ...parsed, ...analysis };
    cache.set(name, { source, result });
    return result;
  };

  const resolveFile = (raw, fromName) => {
    if (typeof raw !== "string" || !raw || /^[a-z][a-z\d+.-]*:/i.test(raw) || raw.startsWith("//")) return null;
    const normalized = normalizePath(raw, fromName);
    if (!normalized) return null;
    const candidates = [normalized];
    if (!/\.[a-z\d]+$/i.test(normalized)) {
      candidates.push(normalized + ".js", normalized + ".mjs", normalized + "/index.js");
    }
    return candidates.find(name => {
      const file = files.get(name);
      return file && !file.binary && typeof file.content === "string";
    }) ?? null;
  };

  const getDependencies = (ast, source, fileName) => {
    const dependencies = [];
    for (const statement of ast?.body ?? []) {
      if (!["ImportDeclaration", "ExportNamedDeclaration", "ExportAllDeclaration"].includes(statement.type)) continue;
      let raw = statement.source?.value;
      if (typeof raw !== "string" && Number.isInteger(statement.start)) {
        const text = source.slice(statement.start, statement.end ?? source.length);
        const match = text.match(/\b(?:import|export)\b[\s\S]*?\bfrom\s*(['"])(.*?)\1/);
        raw = match?.[2] ?? null;
      }
      const target = resolveFile(raw, fileName);
      if (target) dependencies.push(target);
    }
    return dependencies;
  };

  const refresh = () => {
    if (disposed) return;
    const pending = [];
    const visited = new Set([activeName]);
    const active = files.get(activeName);
    if (active && typeof active.content === "string") {
      try {
        const parsed = parse(activeName, active.content);
        pending.push(...getDependencies(parsed.ast, active.content, activeName));
      } catch (error) {
        console.warn("[web-playground] Active module analysis failed.", error);
      }
    }

    const symbols = [];
    const classes = [];
    const objects = {};
    const instances = {};
    while (pending.length) {
      const name = pending.shift();
      if (visited.has(name)) continue;
      visited.add(name);
      const file = files.get(name);
      if (!file || file.binary || typeof file.content !== "string") continue;
      try {
        const parsed = parse(name, file.content);
        symbols.push(...(parsed.symbols ?? []));
        const index = parsed.memberIndex ?? parsed.analysis?.memberIndex;
        if (index) {
          classes.push(...(index.classes ?? []));
          Object.assign(objects, index.objects ?? {});
          Object.assign(instances, index.instances ?? {});
        }
        pending.push(...getDependencies(parsed.ast, file.content, name));
      } catch (error) {
        console.warn("[web-playground] Dependency analysis failed:", name, error);
      }
    }

    editor.completion.addContext(contextId, {
      languages: {
        javascript: {
          symbols,
          memberIndex: {
            classes,
            objects: Object.fromEntries(objects),
            instances: Object.fromEntries(instances)
          }
        }
      }
    });
  };

  const queueRefresh = () => {
    if (refreshQueued || disposed) return;
    refreshQueued = true;
    queueMicrotask(() => {
      refreshQueued = false;
      refresh();
    });
  };

  const observedEditors = new Set(editorInstances.values());
  observedEditors.add(editor);
  for (const instance of observedEditors) instance.addEventListener("input", queueRefresh);
  refresh();

  return {
    refresh,
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const instance of observedEditors) instance.removeEventListener("input", queueRefresh);
      editor.completion.removeContext(contextId);
    }
  };
};

export const enableModuleCompletionContext = async (editor, activeName, files, parserTools, editorInstances) => {
  const context = createModuleCompletionContext(editor, activeName, files, parserTools, editorInstances);
  const cleanup = async () => context.dispose();
  cleanup.refresh = () => context.refresh();
  return cleanup;
};
