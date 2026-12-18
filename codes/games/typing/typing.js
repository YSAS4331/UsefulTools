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
    ctx.fillText(rest, startX + completedWidth, height * 0.57);

    canvas.setAttribute("aria-label", "お題: " + japanese + "。ローマ字: " + roman + "。残り" + remaining + "秒");
  }


  function drawKeyboard(width, height, primary, muted, accent) {
    const rows = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];
    const keyHeight = 27;
    const gap = 5;
    const rowGap = 6;
    const bottom = height - 14;
    const keyWidth = Math.min(31, (width - 48 - gap * 9) / 10);
    const total = rows[0].length * keyWidth + (rows[0].length - 1) * gap;
    const top = bottom - (keyHeight * 3 + rowGap * 2);
    const nextKey = running ? target()[typed.length]?.toUpperCase() : "";

    rows.forEach((row, rowIndex) => {
      const rowWidth = row.length * keyWidth + (row.length - 1) * gap;
      const offset = (width - rowWidth) / 2 + rowIndex * (rowIndex === 1 ? 4 : rowIndex === 2 ? 13 : 0);
      for (let i = 0; i < row.length; i++) {
        const key = row[i];
        const x = offset + i * (keyWidth + gap);
        const y = top + rowIndex * (keyHeight + rowGap);
        const active = key === nextKey;
        ctx.beginPath();
        ctx.roundRect(x, y, keyWidth, keyHeight, 5);
        ctx.fillStyle = active ? accent : "rgba(127,127,127,0.09)";
        ctx.fill();
        ctx.strokeStyle = active ? accent : "rgba(127,127,127,0.22)";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = active ? "#fff" : muted || primary;
        ctx.font = "600 11px ui-monospace,monospace";
        ctx.textAlign = "center";
        ctx.fillText(key, x + keyWidth / 2, y + keyHeight / 2 + 0.5);
      }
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
