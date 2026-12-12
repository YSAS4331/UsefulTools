// UsefulTools-side Editor2 completion extension for local ES modules.
// Each imported file is analyzed with Editor2's public ScopeAnalyzer API.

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

export const createModuleCompletionExtension = (editor, activeName, files, parserTools) => {
  const parsedCache = new Map();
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

  const getClassMembers = (className, memberIndex, visited = new Set()) => {
    if (!className || visited.has(className)) return [];
    visited.add(className);
    const classes = new Map((memberIndex?.classes ?? []).map(item => [item.name, item]));
    const shape = classes.get(className);
    if (!shape) return [];
    const members = new Map();
    if (shape.superClass) {
      for (const member of getClassMembers(shape.superClass, memberIndex, visited)) {
        members.set(member.label, member);
      }
    }
    for (const name of shape.instance ?? []) {
      const isFunction = (shape.instanceFunctions ?? []).includes(name);
      members.set(name, {
        label: name, insertText: name,
        kind: isFunction ? "function" : "property",
        detail: isFunction ? "Instance method" : "Instance property"
      });
    }
    for (const name of shape.instanceFields ?? []) {
      const isFunction = (shape.instanceFunctions ?? []).includes(name);
      members.set(name, {
        label: name, insertText: name,
        kind: isFunction ? "function" : "property",
        detail: "Instance property"
      });
    }
    return [...members.values()];
  };

  const getObjectMembers = (nameOrShape, memberIndex) => {
    const shape = typeof nameOrShape === "string"
      ? memberIndex?.objects?.[nameOrShape]
      : nameOrShape;
    if (!Array.isArray(shape)) return [];
    return shape.map(member => ({
      label: member.name,
      insertText: member.name,
      kind: member.kind === "function" ? "function" : "property",
      detail: member.kind === "function" ? "Object method" : "Object property"
    }));
  };

  return editor.completions.add({
    id: "web-playground:module-members",
    priority: 100,

    provide(context) {
      const { source, position, ast, symbols } = context;
      const before = source.slice(0, position);
      const access = before.match(/((?:[$A-Z_a-z][$\w]*\s*(?:\?\.|\.)\s*)*[$A-Z_a-z][$\w]*)\s*(?:\?\.|\.)\s*([$A-Z_a-z][$\w]*)?$/);
      if (!access) return [];

      try {
        const currentAst = ast ?? parseFile(activeName, source, editor.sourceType).ast;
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

        const chain = access[1].match(/[$A-Z_a-z][$\w]*/g) ?? [];
        const rootName = chain.shift();
        const importedBinding = imports.get(rootName);
        if (!importedBinding || importedBinding.imported === "*") return [];
        const targetFile = files.get(importedBinding.target);
        if (!targetFile) return [];

        const target = parseFile(importedBinding.target, targetFile.content, "module");
        const exported = new Map();
        for (const statement of target.ast?.body ?? []) {
          if (statement.type !== "ExportNamedDeclaration") continue;
          const declaration = statement.declaration;
          if (declaration?.type === "ClassDeclaration" && declaration.id?.name) {
            exported.set(declaration.id.name, declaration.id.name);
          } else if (declaration?.type === "VariableDeclaration") {
            for (const item of declaration.declarations ?? []) {
              if (item.id?.type === "Identifier") exported.set(item.id.name, item.id.name);
            }
          }
        }

        const exportedName = importedBinding.imported;
        const bindingName = exported.get(exportedName);
        if (!bindingName) return [];

        const globalScope = target.scopes?.find(scope => scope.type === "global");
        const globalBinding = globalScope?.symbols?.find(symbol => symbol.name === bindingName);
        const importedSymbol = target.symbols?.find(symbol =>
          symbol.name === bindingName && symbol.scopeId === globalScope?.id
        );
        if (!globalBinding || !importedSymbol) return [];

        const memberIndex = target.analysis?.memberIndex ?? target.memberIndex;
        const className = memberIndex?.instances?.[bindingName] ??
          (importedSymbol.kind === "class" ? bindingName : null);
        let items = className
          ? getClassMembers(className, memberIndex)
          : getObjectMembers(bindingName, memberIndex);

        // Follow nested object properties, e.g. User.profile.settings.
        if (!className) {
          let shape = memberIndex?.objects?.[bindingName];
          for (const segment of chain) {
            const member = shape?.find(item => item.name === segment);
            if (!member?.object) return [];
            shape = member.object;
          }
          if (chain.length) items = getObjectMembers(shape, memberIndex);
        }

        const prefix = access[2] ?? "";
        items = items.filter(item => item.label.toLowerCase().startsWith(prefix.toLowerCase()));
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
