const { Modals, LibDB, LibDBError } = window;


const modals = new Modals();

let dialogSequence = 0;

const installDialogStyles = () => {
  if (document.getElementById("api-dialog-styles")) return;
  const style = document.createElement("style");
  style.id = "api-dialog-styles";
  style.textContent = `
    .api-dialog-message {
      margin: 0;
      color: var(--text-secondary);
      font-size: .92rem;
      line-height: 1.65;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .api-dialog-message-tool {
      margin: 1em 0;
      color: var(--text-primary);
      font-size: inherit;
      line-height: normal;
      white-space: normal;
      overflow-wrap: normal;
    }
    .api-dialog-actions {
      display: flex;
      justify-content: flex-end;
      flex-wrap: wrap;
      gap: .55rem;
      margin-top: 1.15rem;
    }
    .api-dialog-button-tool {
      min-width: 0;
      min-height: 2.25rem;
      padding: .4rem .85rem;
      border-radius: 7px;
      font-size: .76rem;
      line-height: 1.25;
    }
    .api-dialog-input {
      display: block;
      width: 100%;
      min-width: 0;
      margin-top: .85rem;
      padding: .65rem .75rem;
      border: 1px solid var(--border-color);
      border-radius: var(--radius-md, 8px);
      background: var(--surface);
      color: var(--text-primary);
      font: inherit;
      font-size: .9rem;
    }
    .api-dialog-input:focus-visible {
      outline: 2px solid var(--accent-strong);
      outline-offset: 2px;
    }
    .api-dialog-button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 5.5rem;
      min-height: 2.35rem;
      padding: .45rem .85rem;
      border: 1px solid var(--border-color);
      border-radius: var(--radius-md, 8px);
      background: var(--surface);
      color: var(--text-primary);
      font: inherit;
      font-size: .85rem;
      font-weight: 600;
      cursor: pointer;
      transition: background-color .16s ease, border-color .16s ease;
    }
    .api-dialog-button:hover { background: var(--surface-hover); }
    .api-dialog-button:focus-visible {
      outline: 2px solid var(--accent-strong);
      outline-offset: 2px;
    }
    .api-dialog-button-primary {
      border-color: transparent;
      background: var(--accent);
      color: #fff;
    }
    .api-dialog-button-primary:hover {
      background: var(--accent-strong);
      color: #fff;
    }
  `;
  document.head.append(style);
};

const createDialogButton = (label, variant, onClick) => {
  const button = document.createElement("button");
  button.type = "button";
  if (variant !== "tool") button.slot = "footer";
  button.className = "api-dialog-button" + (variant === "tool-primary" || variant === "tool-secondary" ? " api-dialog-button-tool" : "") + (variant === "primary" || variant === "tool-primary" ? " api-dialog-button-primary" : "");
  button.textContent = label;
  button.addEventListener("click", onClick);
  return button;
};

const showDialog = (type, message, options = {}) => new Promise((resolve) => {
  installDialogStyles();

  const id = "api-dialog-" + (++dialogSequence);
  const toolStyles = options.appearance === "tool" ? {
    backdrop: {
      zIndex: "1100",
      padding: "1rem",
      background: "color-mix(in srgb, var(--bg) 55%, transparent)",
      transitionDuration: ".18s"
    },
    dialog: {
      maxHeight: "min(88dvh, 60rem)",
      overflow: "auto",
      borderRadius: "var(--radius-lg, 12px)",
      background: "var(--surface)",
      boxShadow: "var(--glass-inner-shadow)",
      transform: "translateY(8px)",
      transitionDuration: ".18s"
    },
    header: {
      minHeight: "0",
      padding: ".9rem 1rem",
      background: "var(--surface)"
    },
    close: {
      width: "2rem",
      height: "2rem",
      border: "0",
      borderRadius: "var(--radius-md, 8px)",
      background: "transparent",
      color: "var(--text-secondary)",
      transition: "none"
    },
    content: {
      overflow: "visible",
      padding: "1rem",
      color: "var(--text-primary)",
      lineHeight: "normal"
    },
    footer: {
      display: "none"
    }
  } : {};

  const modal = modals.create(id, {
    title: options.title ?? (type === "alert" ? "通知" : type === "confirm" ? "確認" : "入力"),
    dialogWidth: options.appearance === "tool" ? "42rem" : "32rem",
    styles: Object.fromEntries([...new Set([...Object.keys(toolStyles), ...Object.keys(options.styles ?? {})])].map(key => [key, Object.assign({}, toolStyles[key] ?? {}, options.styles?.[key] ?? {})]))
  });
  if (options.appearance) modal.setAttribute("appearance", options.appearance);

  const content = document.createElement("div");
  const messageElement = document.createElement("p");
  messageElement.className = "api-dialog-message" + (options.appearance === "tool" ? " api-dialog-message-tool" : "");
  messageElement.textContent = String(message ?? "");
  content.append(messageElement);

  let input = null;
  if (type === "prompt") {
    input = document.createElement("input");
    input.className = "api-dialog-input";
    input.type = "text";
    input.autocomplete = "off";
    input.value = String(options.value ?? "");
    input.placeholder = String(options.placeholder ?? "");
    input.setAttribute("aria-label", String(options.inputLabel ?? options.title ?? "入力"));
    input.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      finish(input.value);
    });
    content.append(input);
  }

  const actions = document.createElement("div");
  actions.className = "api-dialog-actions";
  if (options.appearance === "tool") content.append(actions);
  modal.append(content);

  let settled = false;
  let removalTimer = 0;
  const finish = (value) => {
    if (settled) return;
    settled = true;
    resolve(value);
    modal.close();
  };

  modal.addEventListener("close", () => {
    if (!settled) {
      settled = true;
      resolve(type === "confirm" ? false : type === "prompt" ? null : undefined);
    }
    if (!removalTimer) removalTimer = window.setTimeout(() => modals.remove(id), 260);
  }, { once: true });

  if (type === "alert") {
    const button = createDialogButton(options.confirmText ?? "閉じる", options.appearance === "tool" ? "tool-primary" : "primary", () => finish(undefined));
    if (options.appearance === "tool") actions.append(button);
    else modal.append(button);
  } else if (type === "confirm") {
    const buttons = [
      createDialogButton(options.cancelText ?? "キャンセル", options.appearance === "tool" ? "tool-secondary" : "secondary", () => finish(false)),
      createDialogButton(options.confirmText ?? "確認する", options.appearance === "tool" ? "tool-primary" : "primary", () => finish(true))
    ];
    if (options.appearance === "tool") actions.append(...buttons);
    else modal.append(...buttons);
  } else {
    const buttons = [
      createDialogButton(options.cancelText ?? "キャンセル", options.appearance === "tool" ? "tool-secondary" : "secondary", () => finish(null)),
      createDialogButton(options.confirmText ?? "決定", options.appearance === "tool" ? "tool-primary" : "primary", () => finish(input.value))
    ];
    if (options.appearance === "tool") actions.append(...buttons);
    else modal.append(...buttons);
  }

  modal.open();
  if (input) requestAnimationFrame(() => input.focus());
});

const Dialog = Object.freeze({
  alert(message, options = {}) {
    return showDialog("alert", message, options);
  },
  confirm(message, options = {}) {
    return showDialog("confirm", message, options);
  },
  prompt(message, options = {}) {
    return showDialog("prompt", message, options);
  }
});

const APIs = Object.freeze({ Dialog });


/* ---- Editor2 共通リフレッシュ ---- */
const refreshEditors = (mode) => {
  document.querySelectorAll("com-editor").forEach((editor) => {
    if (typeof editor.refresh !== "function") return;
    try {
      const result = editor.refresh({ mode });
      if (!result?.success) {
        console.warn(`[Editor2] ${mode} refresh に失敗しました。`, result?.errors || result);
      }
    } catch (error) {
      console.warn(`[Editor2] ${mode} refresh を実行できませんでした。`, error);
    }
  });
};

let resizeRefreshFrame = 0;
const scheduleLayoutRefresh = () => {
  if (resizeRefreshFrame) cancelAnimationFrame(resizeRefreshFrame);
  resizeRefreshFrame = requestAnimationFrame(() => {
    resizeRefreshFrame = 0;
    refreshEditors("layout");
  });
};

window.addEventListener("resize", scheduleLayoutRefresh, { passive: true });
document.addEventListener("fullscreenchange", scheduleLayoutRefresh);
window.addEventListener("app:appearance-change", () => {
  refreshEditors("render");
});


const icons = Object.create(null);
const iconPromises = new Map();
const failedIcons = new Set();
const lucideModuleUrl = "https://cdn.jsdelivr.net/npm/lucide@1.25.0/+esm";
let lucideModulePromise;

const toIconKey = (name) => name
  .split("-")
  .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
  .join("");

const loadLucideModule = () => {
  if (!lucideModulePromise) {
    lucideModulePromise = import(lucideModuleUrl).catch((error) => {
      lucideModulePromise = null;
      throw error;
    });
  }
  return lucideModulePromise;
};

const loadIcon = (name) => {
  const key = toIconKey(name);
  if (icons[key]) return Promise.resolve(icons[key]);
  if (failedIcons.has(name)) {
    return Promise.reject(new Error(`Lucide icon "${name}" could not be loaded.`));
  }

  if (!iconPromises.has(name)) {
    const promise = loadLucideModule()
      .then((module) => {
        const icon = module[key];
        if (!Array.isArray(icon)) {
          throw new TypeError(`Lucide icon export not found: ${name}`);
        }
        icons[key] = icon;
        return icon;
      })
      .catch((error) => {
        failedIcons.add(name);
        throw error;
      });
    iconPromises.set(name, promise);
  }

  return iconPromises.get(name);
};

const createIcons = async ({
  icons: providedIcons,
  root = document.body,
  ...options
} = {}) => {
  if (providedIcons && providedIcons !== icons) {
    Object.assign(icons, providedIcons);
  }

  const elements = [
    ...(root?.matches?.("[data-lucide], [icon-name]") ? [root] : []),
    ...(root?.querySelectorAll?.("[data-lucide], [icon-name]") || [])
  ];
  const names = [...new Set(elements
    .map((element) => element.getAttribute("data-lucide") || element.getAttribute("icon-name"))
    .filter((name) => name && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name))
    .filter((name) => !icons[toIconKey(name)]))];

  await Promise.all(names.map(async (name) => {
    try {
      await loadIcon(name);
    } catch (error) {
      console.warn(`[icons] "${name}" の読み込みに失敗しました。folder にフォールバックします。`, error);
      try {
        icons[toIconKey(name)] = await loadIcon("folder");
      } catch (fallbackError) {
        console.error("[icons] フォールバックアイコンの読み込みにも失敗しました。", fallbackError);
      }
    }
  }));

  if (!Object.keys(icons).length) return;

  const module = await loadLucideModule();
  module.createIcons({ ...options, icons, root });
};

const setupIcons = (root = document.body) => createIcons({ root });

const setupCommonStorage = () => {
  const cs = window.spaRouter?.commonStorage;
  if (!cs) return false;

  const getDatabase = () => {
    let promise = cs.get("databasePromise");
    if (!promise) {
      const db = new LibDB("UsefulTools", "auto", {
        favorite: { keyPath: "id" },
        history: { keyPath: "id" },
        settings: { keyPath: "key" }
      });
      promise = db.ready.then(() => db).catch((error) => {
        cs.delete("databasePromise");
        cs.delete("favoriteDBPromise");
        db.close();
        throw error;
      });
      cs.set("databasePromise", promise);
      cs.set("favoriteDBPromise", promise);
    }
    return promise;
  };

  cs.set("createIcons", createIcons);
  cs.set("lucideIcons", icons);
  cs.set("getDatabase", getDatabase);
  cs.set("LibDB", LibDB);
  cs.set("LibDBError", LibDBError);
  cs.set("Modals", modals);
  cs.set("APIs", APIs);

  const toolsPromise = fetch("/assets/tools.json")
    .then((response) => {
      if (!response.ok) {
        throw new Error(`tools.jsonの読み込みに失敗しました: HTTP ${response.status}`);
      }
      return response.json();
    })
    .then((tools) => {
      cs.set("tools", tools);
      return tools;
    });

  cs.set("toolsPromise", toolsPromise);

  let currentTheme = "system";
  let currentAccentColor = "green";
  let currentCodingTheme = "auto";
  let systemThemeQuery;

  const editorPalettes = {
    light: {
      "--one-bg": "#fafafa", "--one-fg": "#383a42", "--one-comment": "#a0a1a7",
      "--one-keyword": "#a626a4", "--one-ident": "#4078f2", "--one-function": "#4078f2",
      "--one-property": "#986801", "--one-class": "#c18401", "--one-constant": "#986801",
      "--one-string": "#50a14f", "--one-number": "#986801", "--one-punc": "#383a42",
      "--one-template": "#50a14f", "--one-template-expr": "#986801", "--one-regex": "#c18401",
      "--one-error-fg": "#e45649", "--one-error-bg": "rgba(228,86,73,.08)",
      "--one-border": "#c0c7d1", "--one-panel": "#f3f4f6", "--one-panel-border": "#d7dbe1",
      "--one-gutter": "#a0a1a7", "--one-gutter-bg": "rgba(127,127,127,.035)",
      "--one-selection": "rgba(75,145,220,.28)", "--one-muted": "#858991",
      "--one-placeholder": "#999da5", "--one-fold-placeholder-bg": "rgba(127,127,127,.12)"
    },
    dark: {
      "--one-bg": "#1e1e1e", "--one-fg": "#d4d4d4", "--one-comment": "#6a9955",
      "--one-keyword": "#c586c0", "--one-ident": "#9cdcfe", "--one-function": "#dcdcaa",
      "--one-property": "#9cdcfe", "--one-class": "#4ec9b0", "--one-constant": "#4fc1ff",
      "--one-string": "#ce9178", "--one-number": "#b5cea8", "--one-punc": "#d4d4d4",
      "--one-template": "#ce9178", "--one-template-expr": "#dcdcaa", "--one-regex": "#d16969",
      "--one-error-fg": "#f48771", "--one-error-bg": "rgba(244,135,113,.12)",
      "--one-border": "#454545", "--one-panel": "#252526", "--one-panel-border": "#383838",
      "--one-gutter": "#858585", "--one-gutter-bg": "rgba(255,255,255,.035)",
      "--one-selection": "rgba(75,145,220,.32)", "--one-muted": "#858585",
      "--one-placeholder": "#777777", "--one-fold-placeholder-bg": "rgba(255,255,255,.12)"
    },
    dracula: {
      "--one-bg": "#282a36", "--one-fg": "#f8f8f2", "--one-comment": "#6272a4",
      "--one-keyword": "#ff79c6", "--one-ident": "#8be9fd", "--one-function": "#50fa7b",
      "--one-property": "#8be9fd", "--one-class": "#f1fa8c", "--one-constant": "#bd93f9",
      "--one-string": "#f1fa8c", "--one-number": "#bd93f9", "--one-punc": "#f8f8f2",
      "--one-template": "#f1fa8c", "--one-template-expr": "#ffb86c", "--one-regex": "#ffb86c",
      "--one-error-fg": "#ff5555", "--one-error-bg": "rgba(255,85,85,.14)",
      "--one-border": "#44475a", "--one-panel": "#21222c", "--one-panel-border": "#44475a",
      "--one-gutter": "#6272a4", "--one-gutter-bg": "rgba(255,255,255,.035)",
      "--one-selection": "rgba(189,147,249,.28)", "--one-muted": "#8990a8",
      "--one-placeholder": "#8990a8", "--one-fold-placeholder-bg": "rgba(255,255,255,.12)"
    },
    nord: {
      "--one-bg": "#2e3440", "--one-fg": "#d8dee9", "--one-comment": "#616e88",
      "--one-keyword": "#81a1c1", "--one-ident": "#88c0d0", "--one-function": "#88c0d0",
      "--one-property": "#8fbcbb", "--one-class": "#8fbcbb", "--one-constant": "#b48ead",
      "--one-string": "#a3be8c", "--one-number": "#b48ead", "--one-punc": "#d8dee9",
      "--one-template": "#a3be8c", "--one-template-expr": "#ebcb8b", "--one-regex": "#d08770",
      "--one-error-fg": "#bf616a", "--one-error-bg": "rgba(191,97,106,.14)",
      "--one-border": "#4c566a", "--one-panel": "#3b4252", "--one-panel-border": "#434c5e",
      "--one-gutter": "#7b879e", "--one-gutter-bg": "rgba(255,255,255,.035)",
      "--one-selection": "rgba(136,192,208,.28)", "--one-muted": "#7b879e",
      "--one-placeholder": "#7b879e", "--one-fold-placeholder-bg": "rgba(255,255,255,.12)"
    }
  };

  const applyEditorTheme = () => {
    const selected = currentCodingTheme === "auto"
      ? (document.documentElement.classList.contains("dark") ? "dark" : "light")
      : currentCodingTheme;
    const palette = editorPalettes[selected] || editorPalettes.light;
    document.querySelectorAll("com-editor").forEach((editor) => {
      for (const [property, value] of Object.entries(palette)) {
        editor.style.setProperty(property, value);
      }
    });
    refreshEditors("render");
  };

  window.addEventListener("spa:router", (event) => {
    if (event.detail?.type === "after") applyEditorTheme();
  });
  const applyAccentColor = (value) => {
    const colors = ["green", "blue", "red", "purple", "orange", "pink"];
    const root = document.documentElement;
    colors.forEach((color) => root.classList.toggle(color, color === value));
  };
  const applyTheme = (value) => {
    const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches;
    document.documentElement.classList.toggle("dark", value === "dark" || (value === "system" && prefersDark));
  };
  const applyAppearance = () => {
    applyTheme(currentTheme);
    applyAccentColor(currentAccentColor);
    applyEditorTheme();
    window.dispatchEvent(new Event("app:appearance-change"));
  };
  const onSystemThemeChange = () => {
    if (currentTheme === "system") applyAppearance();
  };
  systemThemeQuery = window.matchMedia?.("(prefers-color-scheme: dark)");
  systemThemeQuery?.addEventListener?.("change", onSystemThemeChange);

  const themePromise = getDatabase().then(async (db) => {
    const settings = db.store("settings");
    const saved = await settings.get("theme");
    const accent = await settings.get("accentColor");
    const codingTheme = await settings.get("codingTheme");
    currentTheme = saved?.value || "system";
    currentAccentColor = accent?.value || "green";
    currentCodingTheme = ["auto", "light", "dark", "dracula", "nord"].includes(codingTheme?.value)
      ? codingTheme.value
      : "auto";
    applyAppearance();
    db.on("change", async (event) => {
      if (!event.stores?.includes("settings")) return;
      const [record, accentRecord, codingThemeRecord] = await Promise.all([
        settings.get("theme"),
        settings.get("accentColor"),
        settings.get("codingTheme")
      ]);
      currentTheme = record?.value || "system";
      currentAccentColor = accentRecord?.value || "green";
      currentCodingTheme = ["auto", "light", "dark", "dracula", "nord"].includes(codingThemeRecord?.value)
        ? codingThemeRecord.value
        : "auto";
      applyAppearance();
    });
  });

  const loadingTimeout = setTimeout(() => {
    const overlay = document.getElementById("app-loading");
    if (!overlay) return;
    overlay.classList.add("is-hidden");
    setTimeout(() => overlay.remove(), 500);
    console.error("[loading] 初期化がタイムアウトしました。");
  }, 15000);

  Promise.allSettled([getDatabase(), toolsPromise, themePromise]).then(() => {
    clearTimeout(loadingTimeout);
    const overlay = document.getElementById("app-loading");
    if (overlay) {
      overlay.classList.add("is-hidden");
      overlay.addEventListener("transitionend", () => overlay.remove(), { once: true });
      setTimeout(() => overlay.remove(), 500);
    }
    window.dispatchEvent(new Event("app:ready"));
  });

  toolsPromise.catch((error) => {
    console.error("[tools] ツール一覧の読み込みに失敗しました。", error);
  });

  return true;
};

if (!setupCommonStorage()) {
  window.addEventListener("spa:router", (e) => {
    if (e.detail?.type === "setup-ok") {
      setupCommonStorage();
    }
    if (e.detail?.type === "after") setupIcons();
  });
} else {
  window.addEventListener("spa:router", (e) => {
    if (e.detail?.type === "after") setupIcons();
  });
}

setupIcons();
