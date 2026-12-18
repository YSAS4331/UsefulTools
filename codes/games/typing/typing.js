(() => {
  const bank = ("about after again against almost along already also always among another answer around ask away back because become before begin being below between both bring build business change children city close come company consider continue could country course create different early earth enough even every example eye family feel few find first follow form found friend general get give great group hand happen hard have head help high home house important increase interest keep kind know large last learn leave life light little live long look made make make many might mind money month more morning most move much music name near need never next night number often once only open order other over own part people place point possible power problem program public question quick quite rather reach read real reason right room same school science second seem sentence service set should since small something sound start state still story study such system take tell than their them then there these thing think though three through time together too turn under understand until use usually value very want water way well where while whole why will word work world write year").split(" ");

  const input = document.getElementById("typing-input");
  const display = document.getElementById("word-display");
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

  let duration = 30;
  let remaining = duration;
  let words = [];
  let index = 0;
  let correctChars = 0;
  let totalChars = 0;
  let completedWords = 0;
  let startedAt = 0;
  let timer = null;
  let running = false;
  let finished = false;

  const shuffleWord = () => bank[Math.floor(Math.random() * bank.length)];
  const makeWords = (count = 48) => Array.from({ length: count }, shuffleWord);

  function renderWords() {
    display.replaceChildren();
    words.slice(index, index + 18).forEach((word, offset) => {
      const span = document.createElement("span");
      span.className = "word" + (offset === 0 ? " current" : "");
      span.textContent = word;
      display.append(span);
    });
  }

  function stats() {
    const elapsed = running ? Math.max(1, (Date.now() - startedAt) / 60000) : Math.max(1 / 60, (duration - remaining) / 60);
    const wpm = Math.round(completedWords / elapsed);
    const accuracy = totalChars ? Math.round(correctChars / totalChars * 100) : 100;
    wpmEl.textContent = String(wpm);
    accuracyEl.innerHTML = accuracy + '<span class="unit">%</span>';
    wordsEl.textContent = String(completedWords);
  }

  function reset() {
    clearInterval(timer);
    running = false;
    finished = false;
    remaining = duration;
    words = makeWords();
    index = 0;
    correctChars = 0;
    totalChars = 0;
    completedWords = 0;
    startedAt = 0;
    input.disabled = false;
    input.value = "";
    timeEl.textContent = String(duration);
    progress.style.width = "0%";
    status.textContent = "READY";
    hint.textContent = "入力欄をクリックしてスタート";
    result.hidden = true;
    panel.hidden = false;
    stats();
    renderWords();
  }

  function finish() {
    clearInterval(timer);
    running = false;
    finished = true;
    input.disabled = true;
    status.textContent = "FINISHED";
    hint.textContent = "おつかれさま！";
    stats();
    document.getElementById("result-wpm").textContent = wpmEl.textContent;
    document.getElementById("result-accuracy").textContent = accuracyEl.textContent.replace("%", "") + "%";
    document.getElementById("result-words").textContent = String(completedWords);
    panel.hidden = true;
    result.hidden = false;
  }

  function start() {
    if (running || finished) return;
    running = true;
    startedAt = Date.now();
    status.textContent = "PLAYING";
    hint.textContent = "スペースキーで次の単語へ";
    timer = setInterval(() => {
      remaining = Math.max(0, duration - Math.floor((Date.now() - startedAt) / 1000));
      timeEl.textContent = String(remaining);
      progress.style.width = ((duration - remaining) / duration * 100) + "%";
      stats();
      if (remaining <= 0) finish();
    }, 100);
  }

  input.addEventListener("input", () => {
    if (finished) return;
    if (!running && input.value.length) start();
    const target = words[index] || "";
    const typed = input.value;
    const matched = [...typed].filter((char, i) => char === target[i]).length;
    totalChars = words.slice(0, index).reduce((sum, word) => sum + word.length, 0) + typed.length;
    correctChars = words.slice(0, index).reduce((sum, word) => sum + word.length, 0) + matched;
    stats();
    if (typed === target) {
      completedWords++;
      index++;
      if (index >= words.length - 8) words.push(...makeWords(24));
      input.value = "";
      renderWords();
      stats();
    }
  });

  input.addEventListener("keydown", event => {
    if (event.key === " " && input.value.trim()) {
      event.preventDefault();
      const target = words[index] || "";
      const typed = input.value.trim();
      totalChars += Math.max(0, target.length - input.value.length);
      if (typed === target) {
        completedWords++;
        correctChars += target.length;
      }
      index++;
      if (index >= words.length - 8) words.push(...makeWords(24));
      input.value = "";
      renderWords();
      stats();
    }
  });

  durationButtons.forEach(button => button.addEventListener("click", () => {
    duration = Number(button.dataset.duration);
    durationButtons.forEach(item => {
      const active = item === button;
      item.classList.toggle("is-active", active);
      item.setAttribute("aria-pressed", String(active));
    });
    reset();
  }));

  document.getElementById("restart").addEventListener("click", reset);
  document.getElementById("play-again").addEventListener("click", () => {
    reset();
    input.focus();
  });
  panel.addEventListener("click", event => {
    if (!finished && event.target !== input) input.focus();
  });

  reset();
})();