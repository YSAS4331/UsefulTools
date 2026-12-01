const $ = (selector, root = document) => root.querySelector(selector);
let cleanup = null;

const EDITOR2_URL = "https://cdn.jsdelivr.net/gh/YSAS4331/Editor2@0.5.1/components/editor.js";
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

  // Editor2 keeps its actual textarea inside Shadow DOM.
  // Give each native field a stable identity and accessible name.
  Object.assign(input.textarea, {
    id: "json-input-field",
    name: "json-input",
    ariaLabel: "入力 JSON"
  });
  Object.assign(output.textarea, {
    id: "json-output-field",
    name: "json-output",
    ariaLabel: "結果 JSON"
  });
  const controller = new AbortController();
  const {signal} = controller;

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
      output.value = JSON.stringify(value, null, compact ? 0 : 2);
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

  cleanup = () => controller.abort();
};

const unmount = () => {
  cleanup?.();
  cleanup = null;
};

export {init, unmount};
