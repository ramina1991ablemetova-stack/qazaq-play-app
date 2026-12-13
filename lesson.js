(() => {
  const page = document.querySelector("[data-lesson-bank]");
  if (!page || page.hidden) {
    return;
  }

  const get = (id) => document.getElementById(`quiz-${id}`);
  const loading = get("loading");
  const form = get("form");
  const fieldset = get("fieldset");
  const optionsList = get("options");
  const check = get("check");
  const feedback = get("feedback");
  const result = get("result");
  const retry = get("retry");
  const next = get("next");
  const storageStatus = get("storage-status");
  const storagePrefix = `qazaq-play.lesson.v1.${page.dataset.learningPage}.`;
  const sourceHosts = new Set([
    "www.akorda.kz",
    "www.gov.kz",
    "adilet.zan.kz",
    "old.adilet.zan.kz",
    "e-history.kz",
    "www.iranicaonline.org",
    "academic.oup.com",
    "docs.historyrussia.org",
    "archive.president.kz",
  ]);
  const isText = (value) => typeof value === "string" && Boolean(value.trim());

  function validSource(source) {
    if (!isText(source?.label) || !isText(source.url) || !/^\d{4}-\d{2}-\d{2}$/.test(source.checkedAt)) {
      return false;
    }
    try {
      const url = new URL(source.url);
      return url.protocol === "https:" && !url.username && !url.password && sourceHosts.has(url.host);
    } catch {
      return false;
    }
  }

  function validQuestion(question) {
    if (!isText(question?.id) || !isText(question.topic) || !isText(question.prompt) ||
        (question.quietFeedback !== undefined && typeof question.quietFeedback !== "boolean") ||
        !isText(question.association) || !validSource(question.source) ||
        !Array.isArray(question.explanation) || !question.explanation.length || !question.explanation.every(isText) ||
        !Array.isArray(question.options) || question.options.length < 2) {
      return false;
    }
    const options = question.options;
    return options.every((option) => isText(option?.id) && isText(option.label) && isText(option.feedback)) &&
      new Set(options.map((option) => option.id)).size === options.length &&
      options.some((option) => option.id === question.correctOptionId);
  }

  async function loadQuestions() {
    const response = await fetch(page.dataset.lessonBank);
    if (!response.ok) {
      throw new Error("Lesson data request failed");
    }
    const { questions } = await response.json();
    if (!Array.isArray(questions) || !questions.length || !questions.every(validQuestion) ||
        new Set(questions.map((question) => question.id)).size !== questions.length) {
      throw new Error("Unexpected lesson data format");
    }
    return questions;
  }

  function shuffle(options) {
    const shuffled = [...options];
    for (let index = shuffled.length - 1; index > 0; index -= 1) {
      const nextIndex = Math.floor(Math.random() * (index + 1));
      [shuffled[index], shuffled[nextIndex]] = [shuffled[nextIndex], shuffled[index]];
    }
    return shuffled;
  }

  function showStorageNotice(message) {
    storageStatus.textContent = message;
    storageStatus.hidden = false;
  }

  function readAttempts() {
    const attempts = [];
    try {
      const storage = window.localStorage;
      for (let index = 0; index < storage.length; index += 1) {
        const key = storage.key(index);
        if (!key?.startsWith(storagePrefix)) {
          continue;
        }
        try {
          const attempt = JSON.parse(storage.getItem(key));
          if (isText(attempt?.questionId) && isText(attempt.prompt) && isText(attempt.answer) &&
              typeof attempt.correct === "boolean") {
            attempts.push(attempt);
            continue;
          }
        } catch {
          // An unreadable record stays available for recovery.
        }
        showStorageNotice("Часть сохранённых попыток не удалось прочитать. Эти записи оставлены в браузере.");
      }
    } catch {
      showStorageNotice("Хранилище браузера недоступно. Можно заниматься в открытой вкладке.");
    }
    return attempts;
  }

  function saveAttempt(attempt) {
    try {
      // Separate records allow two tabs to save answers without overwriting each other.
      const id = crypto.getRandomValues(new Uint32Array(4)).join("-");
      window.localStorage.setItem(storagePrefix + id, JSON.stringify(attempt));
    } catch {
      showStorageNotice("Эту попытку не удалось сохранить. Она доступна до перезагрузки страницы.");
    }
  }

  function startLesson(questions) {
    if (page.hidden) {
      return;
    }

    const questionById = new Map(questions.map((question) => [question.id, question]));
    const attempts = readAttempts();
    const completed = new Set(attempts.filter((attempt) => attempt.correct).map((attempt) => attempt.questionId));
    const mistakes = attempts.filter((attempt) => !attempt.correct);
    const firstUnfinished = () => questions.find((question) => !completed.has(question.id));
    let currentQuestion;

    function resetFeedback() {
      feedback.hidden = true;
      retry.hidden = true;
      next.hidden = true;
      delete feedback.dataset.result;
    }

    function showQuestion(question) {
      currentQuestion = question;
      feedback.toggleAttribute("data-quiet-feedback", question.quietFeedback === true);
      get("topic").textContent = question.topic;
      get("question").textContent = question.prompt;
      const source = get("source");
      source.href = question.source.url;
      source.textContent = question.source.label;
      get("source-date").textContent = `Проверено ${question.source.checkedAt.split("-").reverse().join(".")}`;
      optionsList.replaceChildren(...shuffle(question.options).map((option) => {
        const label = document.createElement("label");
        const input = document.createElement("input");
        input.type = "radio";
        input.name = "answer";
        input.value = option.id;
        const caption = document.createElement("span");
        caption.textContent = option.label;
        label.append(input, caption);
        return label;
      }));
      fieldset.disabled = false;
      check.disabled = true;
      resetFeedback();
    }

    function renderProgress() {
      const completedCount = questions.filter((question) => completed.has(question.id)).length;
      get("total").textContent = questions.length;
      get("completed").textContent = completedCount;
      get("remaining").textContent = questions.length - completedCount;
      get("errors").textContent = mistakes.length;
      get("percent").textContent = `${Math.floor(completedCount * 100 / questions.length)}%`;
      const progress = get("progress");
      progress.max = questions.length;
      progress.value = completedCount;
      get("history-title").textContent = `Мои ошибки (${mistakes.length})`;
      get("history-empty").hidden = mistakes.length > 0;
      get("history").replaceChildren(...mistakes.map((attempt) => {
        const row = document.createElement("li");
        const answer = document.createElement("p");
        answer.textContent = `${attempt.prompt} Твой ответ: ${attempt.answer}`;
        row.append(answer);
        const question = questionById.get(attempt.questionId);
        if (question) {
          const review = document.createElement("button");
          review.type = "button";
          review.className = "lesson-review";
          review.textContent = "Повторить вопрос";
          review.addEventListener("click", () => {
            showQuestion(question);
            optionsList.querySelector("input").focus();
          });
          row.append(review);
        }
        return row;
      }));
    }

    form.addEventListener("change", () => {
      check.disabled = !form.querySelector("input:checked");
    });

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const choice = form.querySelector("input:checked");
      if (!choice || check.disabled || fieldset.disabled) {
        return;
      }

      const option = currentQuestion.options.find((item) => item.id === choice.value);
      if (!option) {
        return;
      }
      const correct = option.id === currentQuestion.correctOptionId;
      const attempt = { questionId: currentQuestion.id, prompt: currentQuestion.prompt, answer: option.label, correct };
      check.disabled = true;
      saveAttempt(attempt);
      if (correct) {
        completed.add(currentQuestion.id);
        fieldset.disabled = true;
      } else {
        mistakes.push(attempt);
      }

      const correctHeading = currentQuestion.quietFeedback ? "Ответ верный" : "Отлично, правильный ответ!";
      result.textContent = correct ? correctHeading : "Давай разберёмся вместе";
      get("reason").textContent = option.feedback;
      get("explanation").replaceChildren(...currentQuestion.explanation.map((text) => {
        const item = document.createElement("li");
        item.textContent = text;
        return item;
      }));
      get("association").textContent = currentQuestion.association;
      retry.hidden = correct;
      next.hidden = !correct || !firstUnfinished();
      feedback.dataset.result = correct ? "correct" : "incorrect";
      feedback.hidden = false;
      renderProgress();
      result.focus();
    });

    retry.addEventListener("click", () => {
      form.reset();
      check.disabled = true;
      resetFeedback();
      optionsList.querySelector("input").focus();
    });

    next.addEventListener("click", () => {
      const question = firstUnfinished();
      if (question) {
        showQuestion(question);
        optionsList.querySelector("input").focus();
      }
    });

    showQuestion(firstUnfinished() ?? questions[0]);
    renderProgress();
    get("content").hidden = false;
    loading.hidden = true;
  }

  loadQuestions().then(startLesson).catch(() => {
    loading.textContent = "Не удалось загрузить урок. Обнови страницу и попробуй снова.";
    loading.classList.add("study-notice");
  });
})();
