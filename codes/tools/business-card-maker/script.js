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
  let editedDocument = savedState?.editedDocument || storage?.get("businessCardMaker:editedDocument") || null;

  if (savedState?.fields) {
    for (const [key, value] of Object.entries(savedState.fields)) {
      if (fields[key]) fields[key].value = value;
    }
    storage.delete("businessCardMaker:state");
  }

  const pendingResult = storage?.get("imageEditor:result");
  if (pendingResult?.target === "business-card-maker" && pendingResult.dataUrl) {
    editedDocument = pendingResult.document || editedDocument;
    if (editedDocument) storage?.set("businessCardMaker:editedDocument", editedDocument);
    let image = $("#card-artwork", svg);
    if (!image) {
      image = document.createElementNS("http://www.w3.org/2000/svg", "image");
      image.id = "card-artwork";
      image.setAttribute("x", "0");
      image.setAttribute("y", "0");
      image.setAttribute("width", "910");
      image.setAttribute("height", "550");
      image.setAttribute("preserveAspectRatio", "none");
      svg.append(image);
    }
    image.setAttribute("href", pendingResult.dataUrl);
    storage?.delete("imageEditor:result");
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

  const buildEditableDocument = () => {
    const template = templates[selectedTemplate];
    const palette = palettes[selectedPalette];
    const scale = 1200 / 910;
    const offsetY = (750 - 550 * scale) / 2;
    const point = (x, y) => ({x:x * scale, y:y * scale + offsetY});
    const layers = [];
    const shape = template.accentShape;
    layers.push({
      id:"layer-1", type:"rect", name:"アクセント",
      x:shape.x * scale, y:shape.y * scale + offsetY,
      width:shape.width * scale, height:shape.height * scale,
      color:palette.accent, opacity:1, visible:true, locked:false
    });
    const line = template.decoration;
    layers.push({
      id:"layer-2", type:"rect", name:"装飾ライン",
      x:line.x * scale, y:line.y * scale + offsetY,
      width:line.width * scale, height:line.height * scale,
      color:palette.accent, opacity:1, visible:true, locked:false
    });
    const fontSizes = {organization:28,name:64,role:27,email:25,social:25};
    const fontColors = {
      organization:template.secondary,
      name:template.primary,
      role:template.secondary,
      email:"#334155",
      social:"#334155"
    };
    for (const key of Object.keys(fields)) {
      const position = template[key];
      const size = fontSizes[key];
      const {x,y} = point(position.x, position.y - size * .8);
      layers.push({
        id:"layer-" + (layers.length + 1),
        type:"text",
        name:({organization:"会社・所属",name:"名前",role:"役職・肩書き",email:"メールアドレス",social:"SNS・Webサイト"})[key],
        text:fields[key].value.trim() || placeholders[key],
        x,y,size:size * scale,color:fontColors[key],
        weight:key === "name" ? 700 : 400,
        fontFamily:"system-ui, sans-serif",
        opacity:1,visible:true,locked:false
      });
    }
    return {version:1,width:1200,height:750,background:template.background,layers};
  };

  const clearEditedPreview = () => {
    $("#card-artwork", svg)?.remove();
    editedDocument = null;
    storage?.delete("businessCardMaker:editedDocument");
  };

  openImageEditor?.addEventListener("click", () => {
    const storage = window.spaRouter?.commonStorage;
    const navigate = window.spaRouter?.navigate;
    if (!storage || !navigate) return;
    const documentData = editedDocument || buildEditableDocument();
    storage.set("businessCardMaker:state", {
      template: selectedTemplate,
      palette: selectedPalette,
      fields: Object.fromEntries(Object.entries(fields).map(([key, input]) => [key, input.value])),
      editedDocument:documentData
    });
    storage.set("imageEditor:handoff", {
      target:"business-card-maker",
      returnTo:location.pathname + location.search,
      document:documentData
    });
    navigate("/tools/image-editor/");
  }, {signal});

  Object.values(fields).forEach(input => input.addEventListener("input", () => {
    clearEditedPreview();
    updateContent();
  }, {signal}));
  root.querySelectorAll("[data-template]").forEach(button => {
    button.addEventListener("click", () => {
      selectedTemplate = button.dataset.template;
      clearEditedPreview();
      updateDesign();
    }, {signal});
  });
  root.querySelectorAll("[data-palette]").forEach(button => {
    button.addEventListener("click", () => {
      selectedPalette = button.dataset.palette;
      clearEditedPreview();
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
