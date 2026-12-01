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
  const copyButton = $("#copy-json", root);
  const controller = new AbortController();
  const {signal} = controller;

  const transform = compact => {
    const source = input.value.trim();
    if (!source) {
      output.value = "";
      copyButton.disabled = true;
      status.textContent = "JSONを入力してください。";
      status.classList.remove("is-error", "is-success");
      return;
    }

    try {
      let value = JSON.parse(source);
      if ($("#sort-keys", root).checked) value = sortObjectKeys(value);
      const indentValue = $("#indent-size", root).value;
      const indent = indentValue === "tab" ? "\t" : Number(indentValue);
      output.value = JSON.stringify(value, null, compact ? 0 : indent);
      output.refresh();
      copyButton.disabled = false;
      status.textContent = compact ? "JSONを圧縮しました。" : "JSONを整形しました。";
      status.classList.remove("is-error");
      status.classList.add("is-success");
    } catch (error) {
      output.value = "";
      output.refresh();
      copyButton.disabled = true;
      status.textContent = "JSONの構文エラー: " + error.message;
      status.classList.add("is-error");
      status.classList.remove("is-success");
    }
  };

  formatButton.addEventListener("click", () => transform(false), {signal});
  minifyButton.addEventListener("click", () => transform(true), {signal});
  $("#clear-json", root).addEventListener("click", () => {
    input.value = "";
    output.value = "";
    output.refresh();
    copyButton.disabled = true;
    status.textContent = "JSONを入力してください。";
    status.classList.remove("is-error", "is-success");
    input.focus();
  }, {signal});

  copyButton.addEventListener("click", async () => {
    if (!output.value) return;
    try {
      await navigator.clipboard.writeText(output.value);
      status.textContent = "結果をコピーしました。";
      status.classList.remove("is-error");
      status.classList.add("is-success");
    } catch {
      output.select();
      status.textContent = "結果を選択しました。コピーしてください。";
    }
  }, {signal});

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
