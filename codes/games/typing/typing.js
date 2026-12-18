(() => {
  const canvas = document.getElementById("word-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const duration = 60;
  let remaining = duration;
  let textBank = [];
  let prompts = [];
  let index = 0;
  let typed = "";
  let startedAt = 0;
  let timer = null;
  let running = false;
  let finished = false;
  let loadError = false;

  const kanaMap = {
    あ:"a", い:"i", う:"u", え:"e", お:"o",
    か:"ka", き:"ki", く:"ku", け:"ke", こ:"ko",
    さ:"sa", し:"shi", す:"su", せ:"se", そ:"so",
    た:"ta", ち:"chi", つ:"tsu", て:"te", と:"to",
    な:"na", に:"ni", ぬ:"nu", ね:"ne", の:"no",
    は:"ha", ひ:"hi", ふ:"fu", へ:"he", ほ:"ho",
    ま:"ma", み:"mi", む:"mu", め:"me", も:"mo",
    や:"ya", ゆ:"yu", よ:"yo",
    ら:"ra", り:"ri", る:"ru", れ:"re", ろ:"ro",
    わ:"wa", を:"wo", ん:"n",
    が:"ga", ぎ:"gi", ぐ:"gu", げ:"ge", ご:"go",
    ざ:"za", じ:"ji", ず:"zu", ぜ:"ze", ぞ:"zo",
    だ:"da", ぢ:"ji", づ:"zu", で:"de", ど:"do",
    ば:"ba", び:"bi", ぶ:"bu", べ:"be", ぼ:"bo",
    ぱ:"pa", ぴ:"pi", ぷ:"pu", ぺ:"pe", ぽ:"po",
    ぁ:"xa", ぃ:"xi", ぅ:"xu", ぇ:"xe", ぉ:"xo",
    ゃ:"xya", ゅ:"xyu", ょ:"xyo", ゎ:"xwa",
    ゔ:"vu"
  };
  const digraphMap = {
    きゃ:"kya", きゅ:"kyu", きょ:"kyo",
    しゃ:"sha", しゅ:"shu", しょ:"sho",
    ちゃ:"cha", ちゅ:"chu", ちょ:"cho",
    にゃ:"nya", にゅ:"nyu", にょ:"nyo",
    ひゃ:"hya", ひゅ:"hyu", ひょ:"hyo",
    みゃ:"mya", みゅ:"myu", みょ:"myo",
    りゃ:"rya", りゅ:"ryu", りょ:"ryo",
    ぎゃ:"gya", ぎゅ:"gyu", ぎょ:"gyo",
    じゃ:"ja", じゅ:"ju", じょ:"jo",
    ぢゃ:"ja", ぢゅ:"ju", ぢょ:"jo",
    びゃ:"bya", びゅ:"byu", びょ:"byo",
    ぴゃ:"pya", ぴゅ:"pyu", ぴょ:"pyo"
  };

  function toRomaji(hira) {
    let result = "";
    for (let i = 0; i < hira.length; i++) {
      const current = hira[i];
      const next = hira[i + 1] || "";
      const pair = current + next;

      if (current === "っ") {
        const following = digraphMap[next + (hira[i + 2] || "")] || kanaMap[next] || "";
        if (following) {
          result += following.startsWith("ch") ? "t" : following[0];
        }
        continue;
      }
      if (digraphMap[pair]) {
        result += digraphMap[pair];
        i++;
        continue;
      }
      if (current === "ん") {
        const after = hira.slice(i + 1);
        const nextRomaji = digraphMap[after.slice(0, 2)] || kanaMap[next] || "";
        result += /^[aiueoy]/.test(nextRomaji) ? "nn" : "n";
        continue;
      }
      if (current === "ー") {
        const lastVowel = result.match(/[aeiou](?!.*[aeiou])/);
        result += lastVowel ? lastVowel[0] : "";
        continue;
      }
      result += kanaMap[current] ?? current;
    }
    return result;
  }

  const makePrompts = (count = 48) =>
    Array.from({ length: count }, () => {
      const item = textBank[Math.floor(Math.random() * textBank.length)];
      return { text: item.text, romaji: toRomaji(item.hira) };
    });
  const target = () => prompts[index]?.romaji || "";

  function draw() {
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(280, canvas.clientWidth);
    const height = canvas.clientHeight || 280;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const styles = getComputedStyle(canvas);
    const primary = styles.getPropertyValue("--text-primary").trim() || getComputedStyle(document.body).color;
    const muted = styles.getPropertyValue("--text-tertiary").trim() || "#888";
    const accent = styles.getPropertyValue("--accent").trim() || "#16a34a";
    ctx.clearRect(0, 0, width, height);
    ctx.textBaseline = "middle";
    drawKeyboard(width, height, primary, muted, accent);

    ctx.textAlign = "left";
    ctx.font = "600 13px system-ui,sans-serif";
    ctx.fillStyle = muted;
    ctx.fillText(loadError ? "LOAD ERROR" : finished ? "FINISHED" : running ? "TYPING" : "READY", 24, 28);

    ctx.textAlign = "right";
    ctx.font = "700 20px ui-monospace,monospace";
    ctx.fillStyle = primary;
    ctx.fillText(String(remaining).padStart(2, "0"), width - 24, 28);

    if (loadError) {
      ctx.textAlign = "center";
      ctx.font = "600 14px system-ui,sans-serif";
      ctx.fillStyle = muted;
      ctx.fillText("texts.json を読み込めませんでした", width / 2, height / 2);
      return;
    }
    if (finished) {
      ctx.textAlign = "center";
      ctx.font = "700 30px system-ui,sans-serif";
      ctx.fillStyle = primary;
      ctx.fillText("TIME UP", width / 2, height / 2 - 15);
      ctx.font = "600 14px system-ui,sans-serif";
      ctx.fillStyle = muted;
      ctx.fillText("SPACE キーでもう一度", width / 2, height / 2 + 28);
      canvas.setAttribute("aria-label", "終了しました。Spaceキーでもう一度プレイできます。");
      return;
    }
    if (!running) {
      ctx.textAlign = "center";
      ctx.font = "600 16px system-ui,sans-serif";
      ctx.fillStyle = muted;
      ctx.fillText("SPACE キーでスタート", width / 2, height / 2);
      canvas.setAttribute("aria-label", "Spaceキーでタイピングゲームを開始。制限時間60秒。");
      return;
    }

    const japanese = prompts[index]?.text || "";
    const roman = target();
    ctx.textAlign = "center";
    ctx.font = "600 28px system-ui,sans-serif";
    ctx.fillStyle = primary;
    ctx.fillText(japanese, width / 2, height * 0.30, width - 40);

    ctx.font = "600 18px ui-monospace,SFMono-Regular,monospace";
    const completed = roman.slice(0, typed.length);
    const rest = roman.slice(typed.length);
    const completedWidth = ctx.measureText(completed).width;
    const restWidth = ctx.measureText(rest).width;
    const totalWidth = completedWidth + restWidth;
    const startX = (width - totalWidth) / 2;
    ctx.textAlign = "left";
    ctx.fillStyle = accent;
    ctx.fillText(completed, startX, height * 0.43);
    ctx.fillStyle = primary;
    ctx.fillText(rest, startX + completedWidth, height * 0.43);
    canvas.setAttribute("aria-label", "お題: " + japanese + "。ローマ字: " + roman + "。残り" + remaining + "秒");
  }

  function drawKeyboard(width, height, primary, muted, accent) {
    const unit = 43;
    const gap = 5;
    const keyHeight = 29;
    const rowGap = 6;
    const rows = [
      [["Esc",1],["F1",1],["F2",1],["F3",1],["F4",1],["F5",1],["F6",1],["F7",1],["F8",1],["F9",1],["F10",1],["F11",1],["F12",1],["PrtSc",1.25],["ScrLk",1.25],["Pause",1.25]],
      [["半角",1.2],["1",1],["2",1],["3",1],["4",1],["5",1],["6",1],["7",1],["8",1],["9",1],["0",1],["-",1],["^",1],["\\",1],["Backspace",2.1]],
      [["Tab",1.55],["Q",1],["W",1],["E",1],["R",1],["T",1],["Y",1],["U",1],["I",1],["O",1],["P",1],["@",1],["[",1]],
      [["Caps",1.9],["A",1],["S",1],["D",1],["F",1],["G",1],["H",1],["J",1],["K",1],["L",1],[";",1],[":",1],["]",1],["Enter",1.6]],
      [["Shift",2.35],["Z",1],["X",1],["C",1],["V",1],["B",1],["N",1],["M",1],[",",1],[".",1],["/",1],["\\",1],["Shift",2.35]],
      [["Ctrl",1.45],["Win",1.35],["Alt",1.35],["無変換",1.35],["Space",5.6],["変換",1.35],["かな",1.35],["Alt",1.35],["Win",1.35],["Menu",1.2],["Ctrl",1.45]]
    ];
    const naturalWidth = Math.max(...rows.map(row => row.reduce((sum, key) => sum + key[1], 0) * unit + (row.length - 1) * gap));
    const scale = Math.min(1, (width - 24) / naturalWidth);
    const keyW = unit * scale;
    const keyH = keyHeight * scale;
    const scaledGap = gap * scale;
    const scaledRowGap = rowGap * scale;
    const totalHeight = rows.length * keyH + (rows.length - 1) * scaledRowGap;
    const top = height - totalHeight - 14;
    const nextKey = running ? target()[typed.length]?.toUpperCase() : "";

    rows.forEach((row, rowIndex) => {
      const rowUnits = row.reduce((sum, key) => sum + key[1], 0);
      const rowWidth = rowUnits * keyW + (row.length - 1) * scaledGap;
      let x = (width - rowWidth) / 2;
      const y = top + rowIndex * (keyH + scaledRowGap);
      row.forEach(([label, units]) => {
        const w = units * keyW;
        const active = label.length === 1 && label.toUpperCase() === nextKey;
        ctx.beginPath();
        ctx.roundRect(x, y, w, keyH, 5 * scale);
        ctx.fillStyle = active ? accent : "rgba(127,127,127,0.09)";
        ctx.fill();
        ctx.strokeStyle = active ? accent : "rgba(127,127,127,0.24)";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = active ? "#fff" : muted || primary;
        ctx.font = `600 ${Math.max(6, (label.length > 5 ? 8 : label.length > 3 ? 9 : 11) * scale)}px system-ui,sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText(label, x + w / 2, y + keyH / 2 + 0.5, w - 3);
        x += w + scaledGap;
      });
    });
  }

  function reset() {
    clearInterval(timer);
    running = false;
    finished = false;
    remaining = duration;
    prompts = makePrompts();
    index = 0;
    typed = "";
    startedAt = 0;
    draw();
  }

  function finish() {
    clearInterval(timer);
    running = false;
    finished = true;
    draw();
  }

  function start() {
    if (running || loadError || !textBank.length) return;
    if (finished) reset();
    running = true;
    startedAt = Date.now();
    draw();
    timer = setInterval(() => {
      remaining = Math.max(0, duration - Math.floor((Date.now() - startedAt) / 1000));
      if (remaining <= 0) finish();
      else draw();
    }, 100);
  }

  function advance() {
    index++;
    if (index >= prompts.length - 8) prompts.push(...makePrompts(24));
    typed = "";
    draw();
  }

  document.addEventListener("keydown", event => {
    if (event.code === "Escape") {
      if (running || finished) {
        event.preventDefault();
        reset();
      }
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code === "Space") {
      event.preventDefault();
      if (!running) start();
      return;
    }
    if (finished || !running || !/^[a-z]$/i.test(event.key)) return;
    event.preventDefault();
    const key = event.key.toLowerCase();
    if (key !== target()[typed.length]) return;
    typed += key;
    if (typed === target()) advance();
    else draw();
  });

  window.addEventListener("resize", draw);
  fetch("./texts.json")
    .then(response => {
      if (!response.ok) throw new Error("texts.json: " + response.status);
      return response.json();
    })
    .then(data => {
      if (!Array.isArray(data.texts) || !data.texts.length) throw new Error("texts.json has no texts");
      textBank = data.texts.filter(item => typeof item.text === "string" && typeof item.hira === "string" && item.text && item.hira);
      if (!textBank.length) throw new Error("texts.json has no valid entries");
      reset();
    })
    .catch(error => {
      console.error("[typing] Failed to load texts.json:", error);
      loadError = true;
      draw();
    });
  draw();
})();
