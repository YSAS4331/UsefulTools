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
  const ctx = canvas.getContext("2d");
  const panel = document.querySelector(".typing-area");
  const durationButtons = [...document.querySelectorAll("[data-duration]")];

  let duration = 30, remaining = duration, prompts = [], index = 0, typed = "";
  let startedAt = 0, timer = null, running = false, finished = false;

  const makePrompts = (count=48) => Array.from({length:count},()=>bank[Math.floor(Math.random()*bank.length)]);
  const target = () => prompts[index]?.[1] || "";

  function draw() {
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(280, canvas.clientWidth);
    const height = canvas.clientHeight || 240;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);

    const styles = getComputedStyle(canvas);
    const primary = styles.getPropertyValue("--text-primary").trim() || getComputedStyle(document.body).color;
    const muted = styles.getPropertyValue("--text-tertiary").trim() || "#888";
    const accent = styles.getPropertyValue("--accent").trim() || "#16a34a";
    const surface = styles.getPropertyValue("--surface").trim() || "#fff";
    ctx.clearRect(0,0,width,height);
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";

    ctx.font = "600 13px system-ui,sans-serif";
    ctx.fillStyle = muted;
    ctx.fillText(finished ? "FINISHED" : running ? "TYPING" : "READY", 4, 20);
    ctx.textAlign = "right";
    ctx.font = "700 18px ui-monospace,monospace";
    ctx.fillStyle = primary;
    ctx.fillText(String(remaining).padStart(2,"0"), width - 4, 20);
    ctx.textAlign = "left";

    if (finished) {
      ctx.textAlign = "center";
      ctx.font = "700 28px system-ui,sans-serif";
      ctx.fillStyle = primary;
      ctx.fillText("TIME UP", width / 2, height / 2 - 12);
      ctx.font = "14px system-ui,sans-serif";
      ctx.fillStyle = muted;
      ctx.fillText("リスタートしてもう一度プレイ", width / 2, height / 2 + 24);
      ctx.textAlign = "left";
      canvas.setAttribute("aria-label","終了しました。リスタートしてください。");
      return;
    }

    ctx.font = "600 29px system-ui,sans-serif";
    ctx.fillStyle = primary;
    ctx.fillText(prompts[index]?.[0] || "", 4, height * .39);

    const roman = target();
    ctx.font = "17px ui-monospace,SFMono-Regular,monospace";
    const completed = roman.slice(0,typed.length);
    const rest = roman.slice(typed.length);
    const completedWidth = ctx.measureText(completed).width;
    ctx.fillStyle = accent;
    ctx.fillText(completed,4,height * .57);
    ctx.fillStyle = primary;
    ctx.fillText(rest,4 + completedWidth,height * .57);

    if (!running) {
      ctx.textAlign = "center";
      ctx.font = "600 14px system-ui,sans-serif";
      ctx.fillStyle = muted;
      ctx.fillText("SPACE キーでスタート",width / 2,height - 28);
      ctx.textAlign = "left";
    }
    canvas.setAttribute("aria-label","お題: "+(prompts[index]?.[0] || "")+"。ローマ字: "+roman+"。残り"+remaining+"秒");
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
    if (running || finished) return;
    running = true;
    startedAt = Date.now();
    draw();
    timer = setInterval(() => {
      remaining = Math.max(0, duration - Math.floor((Date.now() - startedAt) / 1000));
      if (remaining <= 0) finish();
      else draw();
    },100);
  }

  function advance() {
    index++;
    if (index >= prompts.length - 8) prompts.push(...makePrompts(24));
    typed = "";
    draw();
  }

  document.addEventListener("keydown",event => {
    if (finished || event.ctrlKey || event.metaKey || event.altKey) return;
    const active = document.activeElement;
    if (active && /^(BUTTON|A|INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) return;

    if (event.code === "Space") {
      if (!running) {
        event.preventDefault();
        start();
      }
      return;
    }
    if (!running || !/^[a-z]$/i.test(event.key)) return;
    event.preventDefault();
    const key = event.key.toLowerCase();
    if (key !== target()[typed.length]) return;
    typed += key;
    if (typed === target()) advance();
    else draw();
  });

  durationButtons.forEach(button => button.addEventListener("click",() => {
    duration = Number(button.dataset.duration);
    durationButtons.forEach(item => {
      const active = item === button;
      item.classList.toggle("is-active",active);
      item.setAttribute("aria-pressed",String(active));
    });
    reset();
    canvas.focus();
  }));
  document.getElementById("restart").addEventListener("click",() => {
    reset();
    canvas.focus();
  });
  canvas.addEventListener("click",() => canvas.focus());
  window.addEventListener("resize",draw);
  reset();
})();