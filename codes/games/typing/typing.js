(() => {
  const bank = [
    ["今日はいい天気ですね","kyouhaiitenkidesune"],
    ["新しいことに挑戦しよう","atarashiikotonichousenshiyou"],
    ["継続は力なり","keizokuhachikaranari"],
    ["好きな音楽を聴く","sukinonaongakuwokiku"],
    ["プログラミングは楽しい","puroguraminguhatanoshii"],
    ["焦らず自分のペースで","aserazujibunnopeesude"],
    ["小さな一歩が大切","chiisanaippogataisetsu"],
    ["明日はきっと晴れる","ashitahakittohareru"],
    ["新しいアイデアを考える","atarashiiaideawokangaeru"],
    ["毎日少しずつ成長する","mainichisukoshizutsuseichousuru"],
    ["画面をよく見て入力","gamenwoyokumitenyuuryoku"],
    ["正確さと速さのバランス","seikakusatohayasanobaransu"],
    ["好きな道を進もう","sukinamichiwosusumou"],
    ["準備ができたら始めよう","junbigadekitarahajimeyou"],
    ["言葉をつないで文章にする","kotobawotsunaidebunshounisuru"],
    ["毎日の積み重ねが未来を作る","mainichinotsumikasanegamiraiotsukuru"],
    ["雨の日は本を読もう","amenohihahonwoyomou"],
    ["考える時間も大切","kangaerujikanmotaisetsu"],
    ["便利な道具を使いこなす","benrinadouguwotsukaikonasu"],
    ["自分だけの作品を作る","jibundakenosakuhinwotsukuru"],
    ["今日できることをやろう","kyoudekirukotowoyarou"],
    ["まずは落ち着いて","mazuhaochitsuite"],
    ["画面の向こうに広がる世界","gamennomukounihirogarusekai"],
    ["失敗から学ぶこともある","shippaikaramanabukotomoaru"],
    ["何度でもやり直せる","nandodemoyarinaoseru"],
    ["言葉には力がある","kotobanihachikaragaaru"],
    ["自分のペースで進めばいい","jibunnopeesudesusumebaii"],
    ["新しい発見を楽しもう","atarashiihakkenwotanoshimou"],
    ["集中して最後までやりきる","shuuchuushitesaigomadeyarikiru"],
    ["今日も一日おつかれさま","kyoumoichinichiotsukaresama"]
  ];

  const canvas = document.getElementById("word-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const duration = 60;
  let remaining = duration;
  let prompts = [];
  let index = 0;
  let typed = "";
  let startedAt = 0;
  let timer = null;
  let running = false;
  let finished = false;

  const makePrompts = (count = 48) =>
    Array.from({ length: count }, () => bank[Math.floor(Math.random() * bank.length)]);
  const target = () => prompts[index]?.[1] || "";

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
    ctx.fillText(finished ? "FINISHED" : running ? "TYPING" : "READY", 24, 28);

    ctx.textAlign = "right";
    ctx.font = "700 20px ui-monospace,monospace";
    ctx.fillStyle = primary;
    ctx.fillText(String(remaining).padStart(2, "0"), width - 24, 28);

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

    const japanese = prompts[index]?.[0] || "";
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
    const maxUnits = Math.max(...rows.map(row => row.reduce((sum, key) => sum + key[1], 0)));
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
    if (running) return;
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
  reset();
})();
