const $ = (selector, root = document) => root.querySelector(selector);
let cleanup = null;

const palettes = {
  green: {accent:"#16845b", soft:"#e7f4ee"},
  navy: {accent:"#294b73", soft:"#eaf0f7"},
  terracotta: {accent:"#b65f48", soft:"#f8eee9"},
  violet: {accent:"#7656a8", soft:"#f1edf8"},
  mono: {accent:"#343a40", soft:"#eceeef"}
};

const templates = {
  minimal: {
    background:"#ffffff", primary:"#17212b", secondary:"#64748b",
    accentShape:{x:0,y:0,width:18,height:550,rx:0},
    decoration:{x:72,y:150,width:48,height:5,rx:2.5},
    organization:{x:72,y:112}, name:{x:72,y:250}, role:{x:74,y:302},
    email:{x:72,y:430}, social:{x:72,y:474}
  },
  corporate: {
    background:"#ffffff", primary:"#17212b", secondary:"#64748b",
    accentShape:{x:0,y:0,width:910,height:18,rx:0},
    decoration:{x:72,y:150,width:76,height:5,rx:2.5},
    organization:{x:72,y:112}, name:{x:72,y:250}, role:{x:74,y:302},
    email:{x:72,y:430}, social:{x:72,y:474}
  },
  modern: {
    background:"#202b3a", primary:"#ffffff", secondary:"#c1cad5",
    accentShape:{x:0,y:0,width:14,height:550,rx:0},
    decoration:{x:72,y:150,width:76,height:5,rx:2.5},
    organization:{x:72,y:112}, name:{x:72,y:250}, role:{x:74,y:302},
    email:{x:72,y:430}, social:{x:72,y:474}
  },
  creator: {
    background:"#ffffff", primary:"#17212b", secondary:"#64748b",
    accentShape:{x:790,y:0,width:120,height:550,rx:0},
    decoration:{x:72,y:150,width:48,height:5,rx:2.5},
    organization:{x:72,y:112}, name:{x:72,y:250}, role:{x:74,y:302},
    email:{x:72,y:430}, social:{x:72,y:474}
  }
};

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
  const svg = $("#card-preview", root);
  const background = $("#preview-background", svg);
  const accent = $("#preview-accent", svg);
  const decoration = $("#preview-decoration", svg);
  const openImageEditor = $("#open-image-editor", root);
  const controller = new AbortController();
  const {signal} = controller;
  const storage = window.spaRouter?.commonStorage;
  const savedState = storage?.get("businessCardMaker:state");
  let selectedTemplate = savedState?.template || "minimal";
  let selectedPalette = savedState?.palette || "green";

  if (savedState?.fields) {
    for (const [key, value] of Object.entries(savedState.fields)) {
      if (fields[key]) fields[key].value = value;
    }
    storage.delete("businessCardMaker:state");
  }

  const pendingResult = storage?.get("imageEditor:result");
  if (pendingResult?.target === "business-card-maker" && pendingResult.dataUrl) {
    let image = $("#card-artwork", svg);
    if (!image) {
      image = document.createElementNS("http://www.w3.org/2000/svg", "image");
      image.id = "card-artwork";
      image.setAttribute("x", "0");
      image.setAttribute("y", "0");
      image.setAttribute("width", "910");
      image.setAttribute("height", "550");
      image.setAttribute("preserveAspectRatio", "xMidYMid slice");
      svg.insertBefore(image, accent);
    }
    image.setAttribute("href", pendingResult.dataUrl);
    window.spaRouter.commonStorage.delete("imageEditor:result");
  }

  const updateContent = () => {
    for (const key of Object.keys(fields)) {
      preview[key].textContent = fields[key].value.trim() || placeholders[key];
    }
  };

  const updateDesign = () => {
    const template = templates[selectedTemplate];
    const palette = palettes[selectedPalette];
    background.setAttribute("fill", template.background);
    accent.setAttribute("fill", palette.accent);
    decoration.setAttribute("fill", palette.accent);

    for (const key of Object.keys(preview)) {
      const position = template[key];
      preview[key].setAttribute("x", position.x);
      preview[key].setAttribute("y", position.y);
      preview[key].setAttribute("fill", key === "name" ? template.primary : template.secondary);
    }

    Object.entries(template.accentShape).forEach(([key, value]) => accent.setAttribute(key, value));
    Object.entries(template.decoration).forEach(([key, value]) => decoration.setAttribute(key, value));

    root.querySelectorAll("[data-template]").forEach(button => {
      const active = button.dataset.template === selectedTemplate;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    root.querySelectorAll("[data-palette]").forEach(button => {
      const active = button.dataset.palette === selectedPalette;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  };

  openImageEditor?.addEventListener("click", () => {
    const storage = window.spaRouter?.commonStorage;
    const navigate = window.spaRouter?.navigate;
    if (!storage || !navigate) return;
    storage.set("businessCardMaker:state", {
      template: selectedTemplate,
      palette: selectedPalette,
      fields: Object.fromEntries(Object.entries(fields).map(([key, input]) => [key, input.value]))
    });
    storage.set("imageEditor:handoff", {
      target: "business-card-maker",
      returnTo: location.pathname + location.search
    });
    navigate("/tools/image-editor/");
  }, {signal});

  Object.values(fields).forEach(input => input.addEventListener("input", updateContent, {signal}));
  root.querySelectorAll("[data-template]").forEach(button => {
    button.addEventListener("click", () => {
      selectedTemplate = button.dataset.template;
      updateDesign();
    }, {signal});
  });
  root.querySelectorAll("[data-palette]").forEach(button => {
    button.addEventListener("click", () => {
      selectedPalette = button.dataset.palette;
      updateDesign();
    }, {signal});
  });

  updateContent();
  updateDesign();
  cleanup = () => controller.abort();
};

const unmount = () => {
  cleanup?.();
  cleanup = null;
};

export {init, unmount};
