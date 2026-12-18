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
  const hint = document.getElementById("hint");
  const timeEl = document.getElementById("time");
  const wpmEl = document.getElementById("wpm");
  const accuracyEl = document.getElementById("accuracy");
  const wordsEl = document.getElementById("words");
  const progress = document.getElementById("progress");
  const status = document.getElementById("status");
  const result = document.getElementById("result");
  const panel = document.querySelector(".typing-area");
  const durationButtons = [...document.querySelectorAll("[data-duration]")];

  let duration = 30, remaining = duration, prompts = [], index = 0, typed = "";
  let correctChars = 0, totalChars = 0, completedWords = 0;
  let startedAt = 0, timer = null, running = false, finished = false;

  const makePrompts = (count=48) => Array.from({length:count},()=>bank[Math.floor(Math.random()*bank.length)]);
  const target = () => prompts[index]?.[1] || "";
  const matches = () => {
    const value=typed;
    let n=0;
    while(n<value.length && value[n]===target()[n]) n++;
    return n;
  };

  function draw() {
    const dpr=window.devicePixelRatio||1;
    const width=Math.max(280,canvas.clientWidth);
    const height=canvas.clientHeight||148;
    canvas.width=Math.round(width*dpr);
    canvas.height=Math.round(height*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    const styles=getComputedStyle(canvas);
    const primary=styles.getPropertyValue("--text-primary").trim() || getComputedStyle(document.body).color;
    const muted=styles.getPropertyValue("--text-tertiary").trim() || "#888";
    const accent=styles.getPropertyValue("--accent").trim() || "#16a34a";
    ctx.clearRect(0,0,width,height);
    ctx.textBaseline="middle";
    ctx.textAlign="left";
    ctx.font='600 12px system-ui,sans-serif';
    ctx.fillStyle=muted;
    ctx.fillText("TYPE THIS IN ROMAJI",2,16);
    ctx.font='600 27px system-ui,sans-serif';
    ctx.fillStyle=primary;
    ctx.fillText(prompts[index]?.[0]||"",2,58);
    const roman=target();
    ctx.font='15px ui-monospace,monospace';
    ctx.fillStyle=muted;
    ctx.fillText(roman,2,96);
    const typedWidth=ctx.measureText(roman.slice(0,Math.min(matches(),roman.length))).width;
    ctx.fillStyle=accent;
    ctx.fillText(roman.slice(0,Math.min(matches(),roman.length)),2,96);
    if(typed.length>matches()) {
      const wrong=typed.slice(matches());
      ctx.fillStyle="#dc5555";
      ctx.fillText(wrong,2+typedWidth,96);
    }
    ctx.font='12px system-ui,sans-serif';
    ctx.fillStyle=muted;
    const next=prompts.slice(index+1,index+4).map(p=>p[0]).join("　 ·　 ");
    ctx.fillText(next,2,128,width-4);
    canvas.setAttribute("aria-label", "お題: "+(prompts[index]?.[0]||"")+"。ローマ字: "+roman);
  }

  function stats() {
    const elapsed=running?Math.max(1,(Date.now()-startedAt)/60000):Math.max(1/60,(duration-remaining)/60);
    const wpm=Math.round(completedWords/elapsed);
    const accuracy=totalChars+typed.length?Math.round((correctChars+matches())/(totalChars+typed.length)*100):100;
    wpmEl.textContent=String(wpm);
    accuracyEl.replaceChildren(String(accuracy));
    const unit=document.createElement("span"); unit.className="unit"; unit.textContent="%"; accuracyEl.append(unit);
    wordsEl.textContent=String(completedWords);
  }
  function reset() {
    clearInterval(timer); running=false; finished=false; remaining=duration;
    prompts=makePrompts(); index=0; correctChars=0; totalChars=0; completedWords=0; startedAt=0;
    typed=""; timeEl.textContent=String(duration);
    progress.style.width="0%"; status.textContent="READY";
    hint.textContent="入力欄をクリックしてスタート";
    result.hidden=true; panel.hidden=false; stats(); draw();
  }
  function finish() {
    clearInterval(timer); running=false; finished=true; 
    status.textContent="FINISHED"; hint.textContent="おつかれさま！"; stats();
    document.getElementById("result-wpm").textContent=wpmEl.textContent;
    document.getElementById("result-accuracy").textContent=accuracyEl.textContent;
    document.getElementById("result-words").textContent=String(completedWords);
    panel.hidden=true; result.hidden=false;
  }
  function start() {
    if(running||finished)return;
    running=true; startedAt=Date.now(); status.textContent="PLAYING";
    hint.textContent="表示された日本語をローマ字で入力。";
    timer=setInterval(()=>{
      remaining=Math.max(0,duration-Math.floor((Date.now()-startedAt)/1000));
      timeEl.textContent=String(remaining);
      progress.style.width=((duration-remaining)/duration*100)+"%";
      stats(); if(remaining<=0)finish();
    },100);
  }
  function advance() {
    totalChars+=typed.length; correctChars+=target().length;
    completedWords++; index++;
    if(index>=prompts.length-8)prompts.push(...makePrompts(24));
    typed=""; draw(); stats();
  }
  document.addEventListener("keydown",event=>{
    if(finished || event.ctrlKey || event.metaKey || event.altKey) return;
    const active=document.activeElement;
    if(active && (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(active.tagName) || active.closest("ui-button"))) return;
    if(event.key==="Backspace") {
      if(!typed.length) return;
      event.preventDefault();
      typed=typed.slice(0,-1);
      draw(); stats();
      return;
    }
    if(!/^[a-z]$/i.test(event.key)) return;
    event.preventDefault();
    if(!running) start();
    typed+=event.key.toLowerCase();
    if(typed===target()) advance();
    else {draw();stats();}
  });
  durationButtons.forEach(button=>button.addEventListener("click",()=>{
    duration=Number(button.dataset.duration);
    durationButtons.forEach(item=>{const active=item===button;item.classList.toggle("is-active",active);item.setAttribute("aria-pressed",String(active));});
    reset();
  }));
  document.getElementById("restart").addEventListener("click",reset);
  document.getElementById("play-again").addEventListener("click",reset);
  window.addEventListener("resize",draw);
  reset();
})();