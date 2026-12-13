const $ = (selector, root = document) => root.querySelector(selector);
let cleanup = null;

const init = () => {
  cleanup?.();
  const root = $("#tool.business-card-maker");
  if (!root) return;

  const fields = {
    name: $("#card-name", root),
    organization: $("#card-organization", root),
    role: $("#card-role", root),
    email: $("#card-email", root),
    social: $("#card-social", root)
  };
  const preview = {
    name: $("#preview-name", root),
    organization: $("#preview-organization", root),
    role: $("#preview-role", root),
    email: $("#preview-email", root),
    social: $("#preview-social", root)
  };
  const placeholders = {
    name: "あなたの名前",
    organization: "会社・所属",
    role: "役職・肩書き",
    email: "メールアドレス",
    social: "SNS・Webサイト"
  };
  const controller = new AbortController();
  const {signal} = controller;

  const update = () => {
    for (const key of Object.keys(fields)) {
      preview[key].textContent = fields[key].value.trim() || placeholders[key];
    }
  };

  for (const input of Object.values(fields)) {
    input.addEventListener("input", update, {signal});
  }
  update();

  cleanup = () => controller.abort();
};

const unmount = () => {
  cleanup?.();
  cleanup = null;
};

export {init, unmount};
