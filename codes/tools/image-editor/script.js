const $ = (selector, root = document) => root.querySelector(selector);
let cleanup = null;

const init = () => {
  cleanup?.();
  const root = $("#tool.image-editor");
  if (!root) return;

  const storage = window.spaRouter?.commonStorage;
  const canvas = $("#editor-canvas", root);
  const ctx = canvas.getContext("2d");
  const status = $("#editor-status", root);
  const imageInput = $("#image-file", root);
  const addTextButton = $("#add-text", root);
  const addRectButton = $("#add-rect", root);
  const deleteButton = $("#delete-item", root);
  const resetButton = $("#editor-reset", root);
  const exportButton = $("#editor-export", root);
  const applyButton = $("#editor-apply", root);
  const textInput = $("#property-text", root);
  const colorInput = $("#property-color", root);
  const sizeInput = $("#property-size", root);
  const emptySelection = $("#selection-empty", root);
  const controller = new AbortController();
  const {signal} = controller;

  const W = canvas.width, H = canvas.height;
  const items = [];
  let selectedId = null;
  let nextId = 1;
  let drag = null;
  let backgroundImage = null;
  let handoff = storage?.get("imageEditor:handoff") || null;
  let destroyed = false;

  const selected = () => items.find(item => item.id === selectedId) || null;
  const setStatus = message => { status.textContent = message; };

  const draw = () => {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    if (backgroundImage) {
      const scale = Math.min(W / backgroundImage.width, H / backgroundImage.height);
      const width = backgroundImage.width * scale;
      const height = backgroundImage.height * scale;
      ctx.drawImage(backgroundImage, (W - width) / 2, (H - height) / 2, width, height);
    }
    for (const item of items) {
      if (item.type === "text") {
        ctx.font = `600 ${item.size}px system-ui, sans-serif`;
        ctx.textBaseline = "top";
        ctx.fillStyle = item.color;
        ctx.fillText(item.text, item.x, item.y, Math.max(20, W - item.x));
      } else if (item.type === "rect") {
        ctx.fillStyle = item.color;
        ctx.fillRect(item.x, item.y, item.width, item.height);
      } else if (item.type === "image" && item.image) {
        ctx.drawImage(item.image, item.x, item.y, item.width, item.height);
      }
      if (item.id === selectedId) {
        const bounds = getBounds(item);
        ctx.save();
        ctx.strokeStyle = "#16845b";
        ctx.lineWidth = 3;
        ctx.setLineDash([9, 6]);
        ctx.strokeRect(bounds.x - 5, bounds.y - 5, bounds.width + 10, bounds.height + 10);
        ctx.restore();
      }
    }
  };

  const getBounds = item => {
    if (item.type === "text") {
      ctx.font = `600 ${item.size}px system-ui, sans-serif`;
      return {x:item.x,y:item.y,width:Math.max(30,ctx.measureText(item.text).width),height:item.size * 1.25};
    }
    return {x:item.x,y:item.y,width:item.width,height:item.height};
  };

  const updateProperties = () => {
    const item = selected();
    deleteButton.disabled = !item;
    textInput.disabled = !item || item.type !== "text";
    colorInput.disabled = !item;
    sizeInput.disabled = !item || item.type !== "text";
    emptySelection.hidden = !!item;
    if (!item) return;
    textInput.value = item.type === "text" ? item.text : "";
    colorInput.value = item.color || "#16845b";
    sizeInput.value = item.size || 48;
  };

  const addItem = item => {
    item.id = nextId++;
    items.push(item);
    selectedId = item.id;
    updateProperties();
    draw();
  };

  const loadImage = source => new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = source;
  });

  const loadSource = async source => {
    if (!source) return;
    try {
      backgroundImage = await loadImage(source);
      setStatus("連携元の画像を読み込みました");
      draw();
    } catch {
      setStatus("画像を読み込めませんでした");
    }
  };

  const toPoint = event => {
    const rect = canvas.getBoundingClientRect();
    return {x:(event.clientX - rect.left) * W / rect.width,y:(event.clientY - rect.top) * H / rect.height};
  };

  const hitTest = point => {
    for (let index = items.length - 1; index >= 0; index--) {
      const item = items[index];
      const bounds = getBounds(item);
      if (point.x >= bounds.x - 8 && point.x <= bounds.x + bounds.width + 8 && point.y >= bounds.y - 8 && point.y <= bounds.y + bounds.height + 8) return item;
    }
    return null;
  };

  canvas.addEventListener("pointerdown", event => {
    const point = toPoint(event);
    const item = hitTest(point);
    selectedId = item?.id ?? null;
    drag = item ? {id:item.id,dx:point.x-item.x,dy:point.y-item.y} : null;
    if (drag) canvas.setPointerCapture(event.pointerId);
    updateProperties();
    draw();
  }, {signal});

  canvas.addEventListener("pointermove", event => {
    if (!drag) return;
    const item = selected();
    if (!item || item.id !== drag.id) return;
    const point = toPoint(event);
    item.x = Math.max(0,Math.min(W-20,point.x-drag.dx));
    item.y = Math.max(0,Math.min(H-20,point.y-drag.dy));
    draw();
  }, {signal});

  const stopDrag = () => { drag = null; };
  canvas.addEventListener("pointerup", stopDrag, {signal});
  canvas.addEventListener("pointercancel", stopDrag, {signal});

  imageInput.addEventListener("change", async () => {
    const file = imageInput.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setStatus("画像ファイルを選択してください");
      return;
    }
    try {
      const url = URL.createObjectURL(file);
      const image = await loadImage(url);
      URL.revokeObjectURL(url);
      const scale = Math.min(700/image.width,500/image.height,1);
      addItem({type:"image",image,x:250,y:125,width:image.width*scale,height:image.height*scale,color:"#16845b"});
      setStatus("画像を追加しました");
    } catch {
      setStatus("画像を読み込めませんでした");
    }
    imageInput.value = "";
  }, {signal});

  addTextButton.addEventListener("click", () => {
    addItem({type:"text",text:"テキスト",x:100,y:100,size:54,color:"#17212b"});
    textInput.focus();
    textInput.select();
  }, {signal});

  addRectButton.addEventListener("click", () => {
    addItem({type:"rect",x:120,y:120,width:260,height:150,color:"#16845b"});
  }, {signal});

  deleteButton.addEventListener("click", () => {
    const index = items.findIndex(item => item.id === selectedId);
    if (index < 0) return;
    items.splice(index,1);
    selectedId = null;
    updateProperties();
    draw();
  }, {signal});

  textInput.addEventListener("input", () => {
    const item = selected();
    if (!item || item.type !== "text") return;
    item.text = textInput.value;
    draw();
  }, {signal});

  colorInput.addEventListener("input", () => {
    const item = selected();
    if (!item) return;
    item.color = colorInput.value;
    draw();
  }, {signal});

  sizeInput.addEventListener("input", () => {
    const item = selected();
    if (!item || item.type !== "text") return;
    item.size = Number(sizeInput.value);
    draw();
  }, {signal});

  const exportPng = () => {
    selectedId = null;
    draw();
    return canvas.toDataURL("image/png");
  };

  exportButton.addEventListener("click", () => {
    const link = document.createElement("a");
    link.download = "image.png";
    link.href = exportPng();
    link.click();
    updateProperties();
    setStatus("PNGを書き出しました");
  }, {signal});

  applyButton.addEventListener("click", () => {
    if (!handoff || typeof handoff.onApply !== "function") return;
    const result = exportPng();
    try {
      handoff.onApply(result);
      storage?.delete("imageEditor:handoff");
      const returnTo = handoff.returnTo;
      handoff = null;
      setStatus("編集結果を元のツールに返しました");
      if (returnTo) window.spaRouter?.navigate(returnTo);
    } catch (error) {
      console.error("[image-editor] apply failed:", error);
      setStatus("元のツールへの適用に失敗しました");
    }
  }, {signal});

  resetButton.addEventListener("click", () => {
    items.length = 0;
    selectedId = null;
    backgroundImage = null;
    updateProperties();
    draw();
    setStatus("キャンバスをリセットしました");
  }, {signal});

  if (handoff) {
    applyButton.hidden = typeof handoff.onApply !== "function";
    exportButton.textContent = "PNGを書き出す";
    loadSource(handoff.source);
  } else {
    applyButton.hidden = true;
    setStatus("画像を追加して編集を始めましょう");
  }

  updateProperties();
  draw();
  cleanup = () => {
    destroyed = true;
    controller.abort();
    if (storage?.get("imageEditor:handoff") === handoff) storage.delete("imageEditor:handoff");
  };
};

const unmount = () => {
  cleanup?.();
  cleanup = null;
};

export {init, unmount};