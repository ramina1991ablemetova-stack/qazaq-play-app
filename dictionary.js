(() => {
  const get = (id) => document.getElementById(id);
  const status = get("game-status");
  const page = status.closest("main");
  const storageKey = "qazaq-play.word-game";

  if (page.hidden) {
    return;
  }

  function normalize(text) {
    return text.normalize("NFC").toLowerCase().replace(/\p{P}/gu, "").trim().replace(/\s+/gu, " ");
  }

  function validId(value) {
    return Number.isSafeInteger(value) && value > 0;
  }

  async function loadDictionary() {
    const response = await fetch("data/dictionary.json", { cache: "no-store" });
    if (!response.ok) {
      throw new Error("Dictionary request failed");
    }
    const entries = await response.json();
    if (!Array.isArray(entries) || entries.length === 0 || !entries.every((entry) =>
      validId(entry?.id) &&
      typeof entry.kazakh === "string" && normalize(entry.kazakh) &&
      (entry.explanation === undefined || typeof entry.explanation === "string") &&
      Array.isArray(entry.translationsRu) && entry.translationsRu.length > 0 &&
      entry.translationsRu.every((translation) => typeof translation === "string" && normalize(translation))
    ) || new Set(entries.map((entry) => entry.id)).size !== entries.length) {
      throw new Error("Unexpected dictionary format");
    }
    return entries;
  }

  function readProgress() {
    const initial = { version: 1, currentId: null, completedIds: [], errors: [], hints: 0 };
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw === null) {
        return { raw, state: initial, writable: true };
      }
      const state = JSON.parse(raw);
      if (state?.version === 1 &&
          (state.currentId === null || validId(state.currentId)) &&
          Array.isArray(state.completedIds) && state.completedIds.every(validId) &&
          Array.isArray(state.errors) && state.errors.every((attempt) =>
            typeof attempt?.word === "string" && typeof attempt.answer === "string"
          ) &&
          Number.isSafeInteger(state.hints) && state.hints >= 0) {
        return { raw, state, writable: true };
      }
    } catch {
      // Keep the stored data intact if it cannot be read.
    }
    return { state: initial, writable: false };
  }

  function startGame(entries) {
    const choices = new Map();
    const entriesByAnswer = new Map();
    for (const entry of entries) {
      const normalizedAnswer = normalize(entry.kazakh);
      entriesByAnswer.set(normalizedAnswer, entry);
      for (const prompt of entry.translationsRu) {
        const key = normalize(prompt);
        if (!choices.has(key)) {
          choices.set(key, new Map());
        }
        choices.get(key).set(normalizedAnswer, entry);
      }
    }

    const saved = readProgress();
    const { state } = saved;
    const completed = new Set(state.completedIds);
    const answer = get("game-answer");
    const letters = get("game-letters");
    const check = get("game-check");
    const next = get("game-next");
    const prefix = get("game-prefix");
    const reveal = get("game-reveal");
    const hint = get("game-hint");
    const prompt = get("game-prompt");
    const feedback = get("game-feedback");
    const history = get("game-history-list");
    const storageStatus = get("game-storage-status");
    let revealTimer = null;
    let task = entries.find((entry) => entry.id === state.currentId);
    const firstUnfinished = () => entries.find((entry) => !completed.has(entry.id));
    task ??= firstUnfinished();

    function showSessionNotice(text) {
      saved.writable = false;
      storageStatus.textContent = text;
      storageStatus.hidden = false;
    }

    if (!saved.writable) {
      showSessionNotice("Сохранённые данные недоступны. Результаты этой игры останутся до перезагрузки страницы.");
    }

    function persist() {
      if (!saved.writable) {
        return;
      }
      try {
        if (localStorage.getItem(storageKey) !== saved.raw) {
          showSessionNotice("Данные игры изменились в другой вкладке. Обнови страницу, чтобы продолжить с сохранённого места.");
          return;
        }
        const raw = JSON.stringify(state);
        localStorage.setItem(storageKey, raw);
        saved.raw = raw;
      } catch {
        showSessionNotice("Сохранение недоступно. Результаты этой игры останутся до перезагрузки страницы.");
      }
    }

    function updateCounters() {
      const count = entries.filter((entry) => completed.has(entry.id)).length;
      get("game-total").textContent = entries.length;
      get("game-completed").textContent = count;
      get("game-remaining").textContent = entries.length - count;
      get("game-errors").textContent = state.errors.length;
      get("game-percent").textContent = `${Math.floor(count * 100 / entries.length)}%`;
      get("game-hints").textContent = state.hints;
      const progress = get("game-progress");
      progress.max = entries.length;
      progress.value = count;
    }

    function renderHistory() {
      const groups = new Map();
      for (const { word, answer: attempt } of state.errors) {
        if (!groups.has(word)) {
          groups.set(word, []);
        }
        groups.get(word).push(attempt);
      }

      const rows = document.createDocumentFragment();
      for (const [word, attempts] of groups) {
        const row = document.createElement("li");
        const heading = document.createElement("strong");
        heading.lang = "kk";
        heading.textContent = word;
        const count = document.createElement("span");
        count.textContent = ` · Ошибок: ${attempts.length}`;
        const list = document.createElement("ul");
        for (const attempt of attempts) {
          const item = document.createElement("li");
          item.textContent = attempt;
          list.append(item);
        }
        row.append(heading, count, list);
        rows.append(row);
      }
      history.replaceChildren(rows);
      get("game-history-empty").hidden = groups.size > 0;
    }

    function showFeedback(text, kind) {
      feedback.textContent = text;
      feedback.dataset.state = kind;
      feedback.hidden = !text;
    }

    function setControls() {
      const solved = task && completed.has(task.id);
      const locked = !task || solved || revealTimer !== null;
      answer.disabled = locked;
      check.disabled = locked;
      prefix.disabled = locked;
      reveal.disabled = locked;
      for (const button of letters.children) {
        button.disabled = locked;
      }
      next.disabled = !solved || !firstUnfinished();
      next.hidden = next.disabled;
    }

    function renderTurn() {
      const finished = !firstUnfinished();
      get("game-form").hidden = finished;
      get("game-direction").hidden = finished;
      get("game-hint-controls").hidden = finished;
      hint.hidden = true;
      answer.value = "";
      prompt.textContent = finished ? "Все задания выполнены!" : task.translationsRu[0];
      if (finished) {
        showFeedback("Барыс: Молодец! Ты справился со всеми заданиями.", "success");
      } else if (completed.has(task.id)) {
        showFeedback("Барыс: Верно! Можно перейти к следующему вопросу.", "success");
      } else {
        showFeedback("", "");
      }
      setControls();
    }

    for (const letter of "әғқңөұүһі") {
      const button = document.createElement("button");
      button.type = "button";
      button.lang = "kk";
      button.textContent = letter;
      button.addEventListener("click", () => {
        if (!answer.disabled) {
          answer.setRangeText(letter, answer.selectionStart, answer.selectionEnd, "end");
          answer.focus();
        }
      });
      letters.append(button);
    }

    get("game-form").addEventListener("submit", (event) => {
      event.preventDefault();
      if (check.disabled) {
        return;
      }
      const written = answer.value;
      const normalized = normalize(written);
      if (!normalized) {
        showFeedback("Введи перевод, чтобы проверить ответ.", "warning");
        answer.focus();
        return;
      }

      state.currentId = task.id;
      const accepted = choices.get(normalize(task.translationsRu[0])).get(normalized);
      if (accepted) {
        completed.add(task.id);
        state.completedIds = [...completed];
        hint.hidden = true;
        const note = accepted.explanation ? ` ${accepted.explanation}` : "";
        if (firstUnfinished()) {
          showFeedback(`Барыс: Верно!${note}`, "success");
          setControls();
          next.focus();
        } else {
          renderTurn();
          showFeedback(`Барыс: Все задания выполнены!${note}`, "success");
          prompt.focus();
        }
      } else {
        state.errors.push({ word: task.kazakh, answer: written });
        const known = entriesByAnswer.get(normalized);
        const reason = known
          ? `У «${known.kazakh}» в словаре игры другой перевод: «${known.translationsRu[0]}».`
          : "Такого варианта нет в словаре этого задания. Проверь написание или возьми подсказку.";
        showFeedback(`Барыс: ${reason} Попробуй ещё раз!`, "error");
        renderHistory();
        answer.focus();
      }
      updateCounters();
      persist();
    });

    next.addEventListener("click", () => {
      if (next.disabled) {
        return;
      }
      task = firstUnfinished();
      state.currentId = task.id;
      persist();
      renderTurn();
      answer.focus();
    });

    function showHint(label, text) {
      state.currentId = task.id;
      state.hints += 1;
      get("game-hint-label").textContent = label;
      get("game-hint-word").textContent = text;
      hint.hidden = false;
      updateCounters();
      persist();
    }

    prefix.addEventListener("click", () => {
      if (!prefix.disabled) {
        const firstLetters = task.kazakh.match(/\p{L}/gu)?.slice(0, 2).join("") ?? "";
        showHint("Первые буквы:", firstLetters);
      }
    });

    reveal.addEventListener("click", () => {
      if (reveal.disabled) {
        return;
      }
      answer.value = "";
      showHint("Посмотри на ответ и запомни:", task.kazakh);
      revealTimer = setTimeout(() => {
        revealTimer = null;
        hint.hidden = true;
        get("game-hint-word").textContent = "";
        setControls();
        if (document.activeElement === document.body || document.activeElement === reveal) {
          answer.focus({ preventScroll: true });
        }
      }, 5000);
      setControls();
    });

    updateCounters();
    renderHistory();
    renderTurn();
    status.hidden = true;
    get("word-game").hidden = false;
  }

  loadDictionary().then(startGame).catch(() => {
    status.textContent = "Не удалось загрузить задания. Обнови страницу и попробуй снова.";
    status.classList.replace("game-status", "study-notice");
  });
})();
