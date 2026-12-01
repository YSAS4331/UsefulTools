const $ = (selector, root = document) => root.querySelector(selector);
let cleanup = null;

const EDITOR2_URL = "https://cdn.jsdelivr.net/gh/YSAS4331/Editor2@0.8.14/components/editor.js";
const EDITOR2_PROMISE_KEY = Symbol.for("UsefulTools.JSONFormatter.Editor2");

const EDITOR_PALETTES = Object.freeze({
  "light": {
    "--one-bg": "#fafafa",
    "--one-fg": "#383a42",
    "--one-comment": "#a0a1a7",
    "--one-keyword": "#a626a4",
    "--one-ident": "#4078f2",
    "--one-function": "#4078f2",
    "--one-property": "#986801",
    "--one-class": "#c18401",
    "--one-constant": "#986801",
    "--one-string": "#50a14f",
    "--one-number": "#986801",
    "--one-punc": "#383a42",
    "--one-template": "#50a14f",
    "--one-template-expr": "#986801",
    "--one-regex": "#c18401",
    "--one-error-fg": "#e45649",
    "--one-error-bg": "rgba(228,86,73,.08)",
    "--one-border": "#c0c7d1",
    "--one-panel": "#f3f4f6",
    "--one-panel-border": "#d7dbe1",
    "--one-gutter": "#a0a1a7",
    "--one-gutter-bg": "rgba(127,127,127,.035)",
    "--one-selection": "rgba(75,145,220,.28)",
    "--one-muted": "#858991",
    "--one-placeholder": "#999da5"
  },
  "dark": {
    "--one-bg": "#1e1e1e",
    "--one-fg": "#d4d4d4",
    "--one-comment": "#6a9955",
    "--one-keyword": "#c586c0",
    "--one-ident": "#9cdcfe",
    "--one-function": "#dcdcaa",
    "--one-property": "#9cdcfe",
    "--one-class": "#4ec9b0",
    "--one-constant": "#4fc1ff",
    "--one-string": "#ce9178",
    "--one-number": "#b5cea8",
    "--one-punc": "#d4d4d4",
    "--one-template": "#ce9178",
    "--one-template-expr": "#dcdcaa",
    "--one-regex": "#d16969",
    "--one-error-fg": "#f48771",
    "--one-error-bg": "rgba(244,135,113,.14)",
    "--one-border": "#3c3c3c",
    "--one-panel": "#252526",
    "--one-panel-border": "#3c3c3c",
    "--one-gutter": "#858585",
    "--one-gutter-bg": "rgba(255,255,255,.035)",
    "--one-selection": "rgba(38,79,120,.65)",
    "--one-muted": "#858585",
    "--one-placeholder": "#777777"
  },
  "dracula": {
    "--one-bg": "#282a36",
    "--one-fg": "#f8f8f2",
    "--one-comment": "#6272a4",
    "--one-keyword": "#ff79c6",
    "--one-ident": "#8be9fd",
    "--one-function": "#50fa7b",
    "--one-property": "#8be9fd",
    "--one-class": "#8be9fd",
    "--one-constant": "#bd93f9",
    "--one-string": "#f1fa8c",
    "--one-number": "#bd93f9",
    "--one-punc": "#f8f8f2",
    "--one-template": "#f1fa8c",
    "--one-template-expr": "#50fa7b",
    "--one-regex": "#ffb86c",
    "--one-error-fg": "#ff5555",
    "--one-error-bg": "rgba(255,85,85,.14)",
    "--one-border": "#44475a",
    "--one-panel": "#21222c",
    "--one-panel-border": "#44475a",
    "--one-gutter": "#6272a4",
    "--one-gutter-bg": "rgba(255,255,255,.035)",
    "--one-selection": "rgba(68,71,90,.8)",
    "--one-muted": "#a0a0ad",
    "--one-placeholder": "#858595"
  },
  "nord": {
    "--one-bg": "#2e3440",
    "--one-fg": "#d8dee9",
    "--one-comment": "#616e88",
    "--one-keyword": "#81a1c1",
    "--one-ident": "#88c0d0",
    "--one-function": "#88c0d0",
    "--one-property": "#8fbcbb",
    "--one-class": "#8fbcbb",
    "--one-constant": "#b48ead",
    "--one-string": "#a3be8c",
    "--one-number": "#b48ead",
    "--one-punc": "#d8dee9",
    "--one-template": "#a3be8c",
    "--one-template-expr": "#88c0d0",
    "--one-regex": "#ebcb8b",
    "--one-error-fg": "#bf616a",
    "--one-error-bg": "rgba(191,97,106,.16)",
    "--one-border": "#434c5e",
    "--one-panel": "#3b4252",
    "--one-panel-border": "#434c5e",
    "--one-gutter": "#616e88",
    "--one-gutter-bg": "rgba(255,255,255,.035)",
    "--one-selection": "rgba(76,86,106,.8)",
    "--one-muted": "#7b88a1",
    "--one-placeholder": "#7b88a1"
  }
});


const loadEditor2 = async () => {
  if (customElements.get("com-editor")) return;

  let promise = window[EDITOR2_PROMISE_KEY];
  if (!promise) {
    promise = import(EDITOR2_URL)
      .then(() => customElements.whenDefined("com-editor"))
      .catch(error => {
        delete window[EDITOR2_PROMISE_KEY];
        throw error;
      });
    window[EDITOR2_PROMISE_KEY] = promise;
  }

  await promise;
};

const sortObjectKeys = value => {
  if (Array.isArray(value)) return value.map(sortObjectKeys);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value).sort((a, b) => a.localeCompare(b, "en"))
        .map(key => [key, sortObjectKeys(value[key])])
    );
  }
  return value;
};

const init = async () => {
  cleanup?.();
  const root = $("#tool.json-formatter");
  if (!root) return;

  try {
    await loadEditor2();
  } catch (error) {
    const status = $("#json-status", root);
    if (status) {
      status.textContent = "Editor2の読み込みに失敗しました: " + error.message;
      status.classList.add("is-error");
    }
    console.error("[json-formatter] Editor2の読み込みに失敗しました。", error);
    return;
  }
  if (!root.isConnected) return;

  const input = $("#json-input", root);
  const output = $("#json-output", root);
  const status = $("#json-status", root);
  const formatButton = $("#format-json", root);
  const minifyButton = $("#minify-json", root);
  const sortSwitch = $("#sort-keys", root);

  const controller = new AbortController();
  const {signal} = controller;

  let indent = 2;
  let showSyntaxError = true;
  let codingTheme = "auto";
  let settingsDB = null;
  let unsubscribeSettings = null;
  let themeObserver = null;
  try {
    const getDatabase = window.spaRouter?.commonStorage?.get("getDatabase");
    if (getDatabase) {
      settingsDB = await getDatabase();
      const [saved, savedSyntax, savedTheme] = await Promise.all([
        settingsDB.store("settings").get("codingIndent"),
        settingsDB.store("settings").get("codingShowSyntaxError"),
        settingsDB.store("settings").get("codingTheme")
      ]);
      if (saved?.value === "tab") indent = "\t";
      else if (["2", "4"].includes(String(saved?.value))) indent = Number(saved.value);
      showSyntaxError = savedSyntax?.value !== false;
      codingTheme = ["auto", "light", "dark", "dracula", "nord"].includes(savedTheme?.value) ? savedTheme.value : "auto";
      const applyEditorSettings = () => {
        const themeName = codingTheme === "auto"
          ? (document.documentElement.classList.contains("dark") ? "dark" : "light")
          : codingTheme;
        const palette = EDITOR_PALETTES[themeName] || EDITOR_PALETTES.light;
        for (const editor of [input, output]) {
          for (const [property, value] of Object.entries(palette)) {
            editor.style.setProperty(property, value);
          }
          editor.editorSettings = {
            showSyntaxError,
            indent: {
              tabSize: indent === "\t" ? 4 : indent,
              insertSpaces: indent !== "\t"
            }
          };
        }
      };
      const syncSettings = async () => {
        const [current, currentSyntax, currentTheme] = await Promise.all([
          settingsDB.store("settings").get("codingIndent"),
          settingsDB.store("settings").get("codingShowSyntaxError"),
          settingsDB.store("settings").get("codingTheme")
        ]);
        indent = current?.value === "tab" ? "\t" :
          ["2", "4"].includes(String(current?.value)) ? Number(current.value) : 2;
        showSyntaxError = currentSyntax?.value !== false;
        codingTheme = ["auto", "light", "dark", "dracula", "nord"].includes(currentTheme?.value) ? currentTheme.value : "auto";
        applyEditorSettings();
      };
      applyEditorSettings();
      themeObserver = new MutationObserver(() => {
        if (codingTheme === "auto" && root.isConnected) applyEditorSettings();
      });
      themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
      unsubscribeSettings = settingsDB.on("change", event => {
        if (event.stores?.includes("settings") && root.isConnected) syncSettings();
      });
    }
  } catch (error) {
    console.warn("[json-formatter] インデント設定を読み込めませんでした。", error);
  }

  const transform = compact => {
    const source = input.value.trim();
    if (!source) {
      output.value = "";
      status.textContent = "JSONを入力してください。";
      status.classList.remove("is-error", "is-success");
      return;
    }

    try {
      let value = JSON.parse(source);
      if (sortSwitch.checked) value = sortObjectKeys(value);
      output.value = JSON.stringify(value, null, compact ? 0 : indent);
      output.refresh();
      status.textContent = compact ? "JSONを圧縮しました。" : "JSONを整形しました。";
      status.classList.remove("is-error");
      status.classList.add("is-success");
    } catch (error) {
      output.value = "";
      output.refresh();
      status.textContent = "JSONの構文エラー: " + error.message;
      status.classList.add("is-error");
      status.classList.remove("is-success");
    }
  };

  formatButton.addEventListener("click", () => transform(false), {signal});
  minifyButton.addEventListener("click", () => transform(true), {signal});

  input.addEventListener("keydown", event => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      transform(false);
    }
  }, {signal});

  cleanup = () => {
    controller.abort();
    unsubscribeSettings?.();
    unsubscribeSettings = null;
    themeObserver?.disconnect();
    themeObserver = null;
  };
};

const unmount = () => {
  cleanup?.();
  cleanup = null;
};

export {init, unmount};
