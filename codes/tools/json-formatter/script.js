const $ = (selector, root = document) => root.querySelector(selector);
let cleanup = null;

const EDITOR2_URL = "https://cdn.jsdelivr.net/gh/YSAS4331/Editor2@0.6.0/components/editor.js";
const EDITOR2_PROMISE_KEY = Symbol.for("UsefulTools.JSONFormatter.Editor2");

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
        const editorSettings = {
          showSyntaxError,
          theme: codingTheme === "auto" ? (document.documentElement.classList.contains("dark") ? "dark" : "light") : codingTheme,
          indent: {
            tabSize: indent === "\t" ? 4 : indent,
            insertSpaces: indent !== "\t"
          }
        };
        input.editorSettings = editorSettings;
        output.editorSettings = editorSettings;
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
