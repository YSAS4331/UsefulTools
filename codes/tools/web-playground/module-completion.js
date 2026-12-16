// Web Playground module completion based on Editor2 Symbols / Scopes / memberIndex.
// Imported declarations are resolved to their source-file analysis; local bindings
// are then followed through their initializer (e.g. const user = new User()).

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

const getMemberItems = (shape, { staticMembers = false } = {}) => {
  if (!shape) return [];
  const names = staticMembers
    ? [...(shape.static ?? []), ...(shape.staticFields ?? [])]
    : [...(shape.instance ?? []), ...(shape.instanceFields ?? [])];
  const functions = new Set(staticMembers
    ? (shape.staticFunctions ?? [])
    : (shape.instanceFunctions ?? []));
  return [...new Map(names.map(name => [name, {
    label: name,
    insertText: name,
    kind: functions.has(name) ? "function" : "property",
    detail: functions.has(name)
      ? (staticMembers ? "Static method" : "Instance method")
      : (staticMembers ? "Static property" : "Instance property")
  }])).values()];
};

const getObjectItems = shape => {
  if (!Array.isArray(shape)) return [];
  return shape.map(member => ({
    label: member.name,
    insertText: member.name,
    kind: member.kind === "function" ? "function" : "property",
    detail: member.kind === "function" ? "Object method" : "Object property"
  }));
};

const createModuleCompletionProvider = (editor, activeName, files, parserTools) => {
  const parsedCache = new Map();
  const debugState = {
    calls: 0,
    matches: 0,
    misses: 0,
    errors: 0,
    last: null,
    history: []
  };
  const summarize = value => {
    if (value == null) return null;
    if (Array.isArray(value)) return value.map(summarize);
    if (typeof value !== "object") return value;
    const result = {};
    for (const key of ["name", "type", "kind", "id", "scopeId", "parentId", "start", "end", "from", "to", "value"]) {
      if (value[key] !== undefined && (value[key] == null || ["string", "number", "boolean"].includes(typeof value[key]))) {
        result[key] = value[key];
      }
    }
    return result;
  };
  const record = entry => {
    debugState.last = entry;
    debugState.history.push(entry);
    if (debugState.history.length > 50) debugState.history.shift();
  };
  const getDebugSnapshot = () => ({
    extension: MODULE_COMPLETION_EXTENSION_ID,
    provider: {
      id: "web-playground:module-members",
      registered: editor.completions.list().some(item => item.id === "web-playground:module-members"),
      calls: debugState.calls,
      matches: debugState.matches,
      misses: debugState.misses,
      errors: debugState.errors
    },
    activeFile: activeName,
    files: [...files.entries()].map(([name, file]) => ({
      name,
      hasContent: typeof file?.content === "string",
      length: typeof file?.content === "string" ? file.content.length : null
    })),
    parsedCache: [...parsedCache.keys()],
    last: debugState.last,
    lastExportDebug: debugState.lastExportDebug ?? null,
    history: [...debugState.history]
  });

  const parseFile = (name, source, sourceType = "module") => {
    const key = sourceType + "\\0" + source;
    const cached = parsedCache.get(name);
    if (cached?.key === key) return cached.result;

    const tokens = parserTools.JavaScriptLexer.tokenize(source);
    const parsed = parserTools.JavaScriptParser.parse(tokens, source, { sourceType });
    const analysis = parserTools.ScopeAnalyzer.analyze(parsed.ast, source);
    const result = { ...parsed, ...analysis };
    parsedCache.set(name, { key, result });
    return result;
  };

  const resolveExports = (target, sourceText = "") => {
    const exports = new Map();
    for (const statement of target.ast?.body ?? []) {
      if (statement.type === "ExportDefaultDeclaration") {
        const declaration = statement.declaration;
        const name = declaration?.id?.name;
        if (name) exports.set("default", { local: name });
        else if (declaration?.type === "Identifier") exports.set("default", { local: declaration.name });
        else if (declaration) exports.set("default", { declaration });
        continue;
      }
      if (statement.type !== "ExportNamedDeclaration") continue;
      // Some parser builds retain ExportSpecifier nodes but omit the
      // re-export source literal. Recover it from the original statement text.
      let reExportSource = statement.source?.value ?? null;
      if (!reExportSource && typeof sourceText === "string" && Number.isInteger(statement.start)) {
        const rawStatement = sourceText.slice(statement.start);
        const match = rawStatement.match(/^\s*export\s*\{[^}]*\}\s*from\s*(['"])(.*?)\1/s);
        if (match) reExportSource = match[2];
      }
      if (reExportSource) {
        for (const specifier of statement.specifiers ?? []) {
          const imported = specifier.local?.name ?? specifier.local?.value;
          const exported = specifier.exported?.name ?? specifier.exported?.value;
          if (imported && exported) exports.set(exported, { source: reExportSource, imported });
        }
        continue;
      }
      const declaration = statement.declaration;
      if (declaration?.id?.name) exports.set(declaration.id.name, { local: declaration.id.name });
      else if (declaration?.type === "VariableDeclaration") {
        for (const item of declaration.declarations ?? []) {
          if (item.id?.type === "Identifier") exports.set(item.id.name, { local: item.id.name });
        }
      }
      for (const specifier of statement.specifiers ?? []) {
        const local = specifier.local?.name ?? specifier.local?.value;
        const exported = specifier.exported?.name ?? specifier.exported?.value;
        if (local && exported) exports.set(exported, { local });
      }
    }
    return exports;
  };

  const getExportAllSource = (statement, sourceText) => {
    if (typeof statement?.source?.value === "string") return statement.source.value;
    if (!Number.isInteger(statement?.start)) return null;
    const raw = sourceText.slice(statement.start);
    const match = raw.match(/^\s*export\s*\*\s*(?:as\s+[$\w]+\s*)?from\s*(['"])(.*?)\1/s);
    return match?.[2] ?? null;
  };

  const resolveFile = (raw, fromName) => {
    let normalized;
    try { normalized = pathNormalize(raw, fromName); }
    catch { return null; }
    const candidates = [normalized];
    if (!/\\.[a-z0-9]+$/i.test(normalized)) {
      candidates.push(normalized + ".js", normalized + ".mjs", normalized + ".ts", normalized + "/index.js");
    }
    return candidates.find(name => {
      const file = files.get(name);
      return file && typeof file.content === "string";
    }) ?? null;
  };

  const getLocalDeclaration = (target, name) => {
    for (const statement of target.ast?.body ?? []) {
      const declaration = statement.type === "ExportNamedDeclaration"
        ? statement.declaration
        : statement;
      if (declaration?.type !== "VariableDeclaration") continue;
      const item = (declaration.declarations ?? []).find(entry => entry.id?.type === "Identifier" && entry.id.name === name);
      if (item) return item;
    }
    return null;
  };

  // Resolve an exported name through aliases and imported bindings. The visited
  // set prevents circular imports/re-exports from recursing forever.
  const resolveExportedBinding = (fileName, exportedName, visited = new Set()) => {
    const visitKey = fileName + "::export::" + exportedName;
    if (visited.has(visitKey)) return null;
    visited.add(visitKey);
    const file = files.get(fileName);
    if (!file || typeof file.content !== "string") return null;
    const target = parseFile(fileName, file.content, "module");
    const exportMap = resolveExports(target, file.content);
    const entry = exportMap.get(exportedName);
    debugState.lastExportDebug = {
      fileName,
      requestedExport: exportedName,
      exportKeys: [...exportMap.keys()],
      resolvedEntry: entry ? { ...entry } : null,
      body: (target.ast?.body ?? []).map(statement => ({
        type: statement?.type ?? null,
        keys: statement && typeof statement === "object" ? Object.keys(statement) : [],
        source: summarize(statement?.source),
        sourceValue: typeof statement?.source === "string" ? statement.source : undefined,
        specifiers: (statement?.specifiers ?? []).map(specifier => ({
          type: specifier?.type ?? null,
          keys: specifier && typeof specifier === "object" ? Object.keys(specifier) : [],
          local: summarize(specifier?.local),
          exported: summarize(specifier?.exported)
        }))
      }))
    };
    if (!entry) {
      if (exportedName === "default") return null;
      for (const statement of target.ast?.body ?? []) {
        if (statement.type !== "ExportAllDeclaration") continue;
        const source = getExportAllSource(statement, file.content);
        const nextFile = source ? resolveFile(source, fileName) : null;
        if (!nextFile) continue;
        const result = resolveExportedBinding(nextFile, exportedName, new Set(visited));
        if (result) return result;
      }
      return null;
    }
    if (entry.source) {
      const nextFile = resolveFile(entry.source, fileName);
      return nextFile ? resolveExportedBinding(nextFile, entry.imported, visited) : null;
    }
    if (entry.declaration) {
      return resolveExpressionShape(fileName, target, entry.declaration, visited);
    }
    return resolveLocalBinding(fileName, target, entry.local, visited);
  };

  const getModuleExportNames = (fileName, visited = new Set()) => {
    if (visited.has(fileName)) return [];
    visited.add(fileName);
    const file = files.get(fileName);
    if (!file || typeof file.content !== "string") return [];
    const target = parseFile(fileName, file.content, "module");
    const names = new Set(resolveExports(target, file.content).keys());
    for (const statement of target.ast?.body ?? []) {
      if (statement.type !== "ExportAllDeclaration") continue;
      const source = getExportAllSource(statement, file.content);
      const nextFile = source ? resolveFile(source, fileName) : null;
      if (!nextFile) continue;
      for (const name of getModuleExportNames(nextFile, new Set(visited))) {
        if (name !== "default") names.add(name);
      }
    }
    return [...names];
  };

  const resolveLocalBinding = (fileName, target, localName, visited = new Set()) => {
    if (!localName) return null;
    const visitKey = fileName + "::local::" + localName;
    if (visited.has(visitKey)) return null;
    visited.add(visitKey);

    const classShape = target.memberIndex?.classes?.find(item => item.name === localName);
    if (classShape) return { fileName, target, exportedName: localName, bindingName: localName, classShape, objectShape: null, staticMembers: true };

    const objectShape = target.memberIndex?.objects?.[localName];
    if (Array.isArray(objectShape)) {
      return { fileName, target, exportedName: localName, bindingName: localName, classShape: null, objectShape, staticMembers: false };
    }

    // An imported local binding may itself be an alias for a binding in
    // another module (import { a } from "./mod.js"; const obj = a).
    for (const declaration of target.ast?.body ?? []) {
      if (declaration.type !== "ImportDeclaration" || typeof declaration.source?.value !== "string") continue;
      const specifier = (declaration.specifiers ?? []).find(item => item.local?.name === localName);
      if (!specifier) continue;
      if (specifier.type === "ImportNamespaceSpecifier") {
        const targetName = resolveFile(declaration.source.value, fileName);
        return targetName ? { namespaceFileName: targetName, fileName: targetName, target: null, exportedName: "*", bindingName: localName, classShape: null, objectShape: null, staticMembers: false } : null;
      }
      const importedName = specifier.type === "ImportDefaultSpecifier"
        ? "default"
        : specifier.imported?.name ?? specifier.imported?.value;
      const nextFile = resolveFile(declaration.source.value, fileName);
      return nextFile ? resolveExportedBinding(nextFile, importedName, visited) : null;
    }

    const variable = getLocalDeclaration(target, localName);
    if (variable?.init) {
      return resolveExpressionShape(fileName, target, variable.init, visited);
    }
    return null;
  };

  const resolveExpressionShape = (fileName, target, expression, visited = new Set()) => {
    if (!expression) return null;
    if (expression.type === "Identifier") {
      return resolveLocalBinding(fileName, target, expression.name, visited);
    }
    if (expression.type === "NewExpression" && expression.callee?.type === "Identifier") {
      const result = resolveLocalBinding(fileName, target, expression.callee.name, visited);
      return result ? { ...result, staticMembers: false } : null;
    }
    if (expression.type === "CallExpression" && expression.callee?.type === "Identifier") {
      return resolveLocalBinding(fileName, target, expression.callee.name, visited);
    }
    return null;
  };

  const getClassDeclaration = (target, className) => {
    for (const statement of target.ast?.body ?? []) {
      const declaration = statement.type === "ExportNamedDeclaration"
        ? statement.declaration
        : statement;
      if (declaration?.type === "ClassDeclaration" && declaration.id?.name === className) {
        return declaration;
      }
    }
    return null;
  };

  // Include inherited members, resolving each superclass in the module where
  // its class is declared. This supports both local and imported extends names.
  const getClassMemberItems = (resolved, staticMembers, visited = new Set()) => {
    if (!resolved?.classShape) return [];
    const visitKey = resolved.fileName + "::class::" + resolved.bindingName + (staticMembers ? "::static" : "::instance");
    if (visited.has(visitKey)) return [];
    visited.add(visitKey);

    const ownItems = getMemberItems(resolved.classShape, { staticMembers });
    const declaration = getClassDeclaration(resolved.target, resolved.bindingName);
    const superName = declaration?.superClass?.type === "Identifier"
      ? declaration.superClass.name
      : null;
    if (!superName) return ownItems;

    const parent = resolveLocalBinding(resolved.fileName, resolved.target, superName, new Set());
    if (!parent?.classShape) return ownItems;

    const inheritedItems = getClassMemberItems(parent, staticMembers, visited);
    return [...new Map([...ownItems, ...inheritedItems].map(item => [item.label, item])).values()];
  };

  const resolveRootShape = (rootName, currentAst) => {
    // Imported roots are resolved as exports of their source module.
    for (const declaration of currentAst?.body ?? []) {
      if (declaration.type !== "ImportDeclaration" || typeof declaration.source?.value !== "string") continue;
      const specifier = (declaration.specifiers ?? []).find(item => item.local?.name === rootName);
      if (!specifier) continue;
      if (specifier.type === "ImportNamespaceSpecifier") {
        const targetName = resolveFile(declaration.source.value, activeName);
        return targetName ? { namespaceFileName: targetName, fileName: targetName, target: null, exportedName: "*", bindingName: rootName, classShape: null, objectShape: null, staticMembers: false } : null;
      }
      const importedName = specifier.type === "ImportDefaultSpecifier"
        ? "default"
        : specifier.imported?.name ?? specifier.imported?.value;
      const targetName = resolveFile(declaration.source.value, activeName);
      return targetName ? resolveExportedBinding(targetName, importedName) : null;
    }
    const activeFile = files.get(activeName);
    if (!activeFile || typeof activeFile.content !== "string") return null;
    const activeParsed = parseFile(activeName, activeFile.content, editor.sourceType);
    return resolveLocalBinding(activeName, activeParsed, rootName);
  };

  const dispose = editor.completions.add({
    id: "web-playground:module-members",
    priority: 100,

    provide(context) {
      debugState.calls++;
      const { source, position, ast, symbols = [], scopes = [] } = context;
      const before = source.slice(0, position);
      const access = before.match(/((?:[$A-Z_a-z][$\w]*\s*(?:\?\.|\.)\s*)*[$A-Z_a-z][$\w]*)\s*(?:\?\.|\.)\s*([$A-Z_a-z][$\w]*)?$/);
      if (!access) {
        debugState.misses++;
        record({ status: "skip", reason: "no-member-access", position });
        return [];
      }

      try {
        const currentAst = ast ?? parseFile(activeName, source, editor.sourceType).ast;
        const chain = access[1].match(/[$A-Z_a-z][$\w]*/g) ?? [];
        const rootName = chain[0];
        if (!rootName) {
          debugState.misses++;
          record({ status: "skip", reason: "no-root-identifier", position });
          return [];
        }

        // Use the active lexical scope's Symbols as the source of truth for
        // local bindings, rather than assuming the expression root is imported.
        const activeScope = scopes
          .filter(scope => scope.type === "global" || scope.symbols?.some(item => item.name === rootName))
          .sort((a, b) => (a.type === "global" ? 1 : 0) - (b.type === "global" ? 1 : 0))[0];
        const localSymbol = symbols.find(symbol => symbol.name === rootName) ??
          activeScope?.symbols?.find(symbol => symbol.name === rootName);

        const resolved = resolveRootShape(rootName, currentAst);
        if (!resolved) {
          debugState.misses++;
          record({
            status: "miss",
            reason: "imported-shape-not-resolved",
            activeFile: activeName,
            rootName,
            chain,
            imports: (currentAst?.body ?? []).filter(node => node.type === "ImportDeclaration").map(node => ({
              source: node.source?.value,
              specifiers: (node.specifiers ?? []).map(item => ({
                local: item.local?.name,
                imported: item.imported?.name ?? item.imported?.value ?? (item.type === "ImportDefaultSpecifier" ? "default" : "*")
              }))
            })),
            symbols: summarize(symbols),
            scopes: summarize(scopes)
          });
          return [];
        }

        let items;
        let memberChain = chain.slice(1);
        if (resolved.namespaceFileName) {
          if (memberChain.length === 0) {
            items = getModuleExportNames(resolved.namespaceFileName).map(name => ({
              label: name, insertText: name, kind: "property", detail: "Module export"
            }));
          } else {
            const namespaceExport = resolveExportedBinding(resolved.namespaceFileName, memberChain[0]);
            if (!namespaceExport) items = [];
            else {
              let current = namespaceExport;
              for (const segment of memberChain.slice(1)) {
                const member = current.objectShape?.find(item => item.name === segment);
                current = member?.object
                  ? { ...current, objectShape: member.object, classShape: null, staticMembers: false }
                  : null;
                if (!current) break;
              }
              items = current?.classShape
                ? getClassMemberItems(current, current.staticMembers)
                : getObjectItems(current?.objectShape);
            }
          }
        } else {
          items = resolved.classShape
            ? getClassMemberItems(resolved, resolved.staticMembers)
            : getObjectItems(resolved.objectShape);
          // Follow nested object members using Editor2's member index.
          if (memberChain.length > 0 && !resolved.staticMembers) {
            let shape = resolved.objectShape;
            for (const segment of memberChain) {
              const member = shape?.find(item => item.name === segment);
              if (!member?.object) { shape = null; break; }
              shape = member.object;
            }
            if (shape) items = getObjectItems(shape);
          }
        }

        const prefix = access[2] ?? "";
        items = items.filter(item =>
          item.label.toLowerCase().startsWith(prefix.toLowerCase())
        );
        if (!items.length) {
          debugState.misses++;
          record({ status: "miss", reason: "no-members-or-prefix-match", activeFile: activeName, rootName, chain, prefix, resolvedFile: resolved.fileName, candidates: [] });
          return [];
        }
        const debugEntry = {
          status: "match",
          activeFile: activeName,
          rootName,
          chain,
          prefix,
          resolvedFile: resolved.fileName,
          exportedName: resolved.exportedName,
          symbols: summarize(symbols),
          scopes: summarize(scopes),
          candidates: items.map(item => ({ label: item.label, kind: item.kind, detail: item.detail }))
        };
        debugState.matches++;
        record(debugEntry);
        return {
          items,
          prefix,
          from: position - prefix.length,
          to: position,
          shouldShow: true
        };
      } catch (error) {
        debugState.errors++;
        record({ status: "error", message: error?.message ?? String(error), stack: error?.stack ?? null, activeFile: activeName, position });
        console.warn("[web-playground] Symbols / Scopes based module completion failed.", error);
        return [];
      }
    }
  });

  return {
    dispose,
    debug: getDebugSnapshot
  };
};


const MODULE_COMPLETION_EXTENSION_ID = "WebPlaygroundModuleCompletion";

const ensureModuleCompletionExtension = editor => {
  const extensions = editor.Extensions;
  if (extensions.RegisteredExtensions.includes(MODULE_COMPLETION_EXTENSION_ID)) return;

  extensions.register(MODULE_COMPLETION_EXTENSION_ID, {
    activate(_context, options) {
      return createModuleCompletionProvider(
        options.editor,
        options.activeName,
        options.files,
        options.parserTools
      );
    },
    deactivate(_context, api) {
      api?.dispose?.();
    }
  });
};

export const enableModuleCompletionExtension = async (editor, activeName, files, parserTools) => {
  ensureModuleCompletionExtension(editor);
  await editor.Extensions.enable(MODULE_COMPLETION_EXTENSION_ID, {
    editor,
    activeName,
    files,
    parserTools
  });

  let active = true;
  return async () => {
    if (!active) return;
    active = false;
    await editor.Extensions.disable(MODULE_COMPLETION_EXTENSION_ID);
  };
};
