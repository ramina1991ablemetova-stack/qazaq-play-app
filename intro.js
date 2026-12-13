(() => {
  const form = document.getElementById("intro-form");
  const nameField = document.getElementById("learner-name");
  const error = document.getElementById("intro-error");
  const greeting = document.getElementById("welcome-title");
  const profileKey = "qazaq-play.profile";
  const profileVersion = 1;
  const lessonPages = new Map([
    ["kazakh", "kazakh.html#worlds"],
    ["words", "dictionary.html"],
    ["constitution", "constitution.html"],
    ["history", "history.html"],
  ]);

  const letter = String.raw`(?=\p{L})[\p{Script=Latin}\p{Script=Cyrillic}]\p{M}*`;
  const word = `(?:${letter})+`;
  const namePattern = new RegExp(String.raw`^${word}(?:(?: +|[-\u2010\u2011])${word})*$`, "u");
  const invisibleCharacters = /[\p{C}\p{Default_Ignorable_Code_Point}]/u;
  const firstLetter = /^ *\p{L}/u;
  const invalidCharacters = [
    "Қазақ, орыс немесе латын әліпбиінің әріптерін қолдан. Бос орын мен дефисті есім бөліктерінің арасына қой.",
    "Используй казахские, русские или латинские буквы. Пробелы и дефисы ставь между частями имени.",
  ];
  const storageError = [
    "Есімді сақтау мүмкін болмады. Браузердің осы сайтқа дерек сақтауға рұқсат бергенін тексер.",
    "Не удалось сохранить имя. Проверь, разрешено ли браузеру хранить данные этого сайта.",
  ];
  const unreadableProfile = [
    "Сақталған профильді оқу мүмкін болмады. Бұрынғы деректер өзгерген жоқ.",
    "Не удалось прочитать сохранённый профиль. Прежние данные не изменены.",
  ];

  function showError([kazakh, russian]) {
    nameField.setAttribute("aria-invalid", "true");
    error.hidden = false;
    error.querySelector('[lang="kk"]').textContent = kazakh;
    error.querySelector('[lang="ru"]').textContent = russian;
    nameField.focus();
  }

  function clearError() {
    nameField.removeAttribute("aria-invalid");
    error.hidden = true;
  }

  function capitalizeName(value) {
    return value.replace(firstLetter, (match) => match.toUpperCase());
  }

  function normalizeName(value) {
    return capitalizeName(value.replace(/^ +| +$/g, "")).normalize("NFC");
  }

  function getNameError(name) {
    if (name === "") {
      return ["Есіміңді немесе лақап атыңды жаз.", "Укажи имя или псевдоним."];
    }
    if ([...name].length > 50) {
      return ["Есім 50 таңбадан аспауы керек.", "Имя должно быть не длиннее 50 символов."];
    }
    if (invisibleCharacters.test(name) || !namePattern.test(name)) {
      return invalidCharacters;
    }
    return null;
  }

  function parseProfile(raw) {
    try {
      const profile = JSON.parse(raw);
      return profile?.version === profileVersion ? profile : null;
    } catch {
      return null;
    }
  }

  function validProfileName(profile) {
    if (typeof profile?.displayName !== "string") {
      return null;
    }
    const name = normalizeName(profile.displayName);
    return getNameError(name) ? null : name;
  }

  function readProfileName() {
    try {
      return validProfileName(parseProfile(window.localStorage.getItem(profileKey)));
    } catch {
      return null;
    }
  }

  function saveProfile(displayName) {
    try {
      const storage = window.localStorage;
      const raw = storage.getItem(profileKey);
      if (raw !== null) {
        const profile = parseProfile(raw);
        const name = validProfileName(profile);
        if (name) {
          return { name };
        }
        if (profile?.displayName !== null) {
          return { error: unreadableProfile };
        }
      }
      storage.setItem(profileKey, JSON.stringify({ version: profileVersion, displayName }));
      return { name: displayName };
    } catch {
      return { error: storageError };
    }
  }

  function updateNameField(event) {
    if (event.isComposing) {
      return;
    }

    clearError();
    const value = nameField.value;
    const capitalized = capitalizeName(value);
    if (capitalized !== value) {
      const { selectionStart, selectionEnd, selectionDirection } = nameField;
      const letterEnd = value.match(firstLetter)[0].length;
      const change = capitalized.length - value.length;
      const adjust = (position) => position >= letterEnd ? position + change : position;
      nameField.value = capitalized;
      nameField.setSelectionRange(adjust(selectionStart), adjust(selectionEnd), selectionDirection);
    }
  }

  function closeIntroduction() {
    nameField.value = "";
    form.hidden = true;
  }

  function showPersonalGreeting(name) {
    greeting.querySelector('[lang="kk"]').textContent = `Сәлем, ${name}!`;
    greeting.querySelector('[lang="ru"]').textContent = `Привет, ${name}!`;
    greeting.classList.add("intro-title-personal");
    closeIntroduction();
  }

  const learningPage = document.querySelector("[data-learning-page]");
  if (learningPage) {
    const lesson = learningPage.dataset.learningPage;
    const status = document.getElementById("lesson-status");
    if (location.protocol === "file:") {
      status.querySelector("p").textContent = "Открой Qazaq Play через локальный сервер, чтобы перейти к занятиям.";
      return;
    }

    function checkLessonProfile() {
      const name = readProfileName();
      learningPage.hidden = !name;
      status.hidden = Boolean(name);
      if (!name) {
        location.replace(`index.html?lesson=${lesson}#intro-form`);
      }
    }

    checkLessonProfile();
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) {
        checkLessonProfile();
      }
    });
    window.addEventListener("storage", (event) => {
      if (event.storageArea === localStorage && (event.key === profileKey || event.key === null)) {
        checkLessonProfile();
      }
    });
    if (lesson === "kazakh" && !learningPage.hidden && location.hash === "#worlds") {
      document.getElementById("worlds").scrollIntoView();
    }
    return;
  }

  function requestedLesson() {
    if (location.hash === "#worlds") {
      return lessonPages.get("kazakh");
    }
    return lessonPages.get(new URLSearchParams(location.search).get("lesson"));
  }

  const savedName = readProfileName();
  if (savedName) {
    const destination = requestedLesson();
    if (destination) {
      location.replace(destination);
      return;
    }
    showPersonalGreeting(savedName);
    window.addEventListener("hashchange", () => {
      if (location.hash === "#worlds") {
        location.replace(lessonPages.get("kazakh"));
      }
    });
    return;
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();

    const name = normalizeName(nameField.value);
    const nameError = getNameError(name);
    if (nameError) {
      showError(nameError);
      return;
    }

    const saved = saveProfile(name);
    if (saved.error) {
      showError(saved.error);
      return;
    }

    const destination = requestedLesson();
    if (destination) {
      location.replace(destination);
      return;
    }

    clearError();
    showPersonalGreeting(saved.name);
    greeting.focus();
  });

  nameField.addEventListener("input", updateNameField);
  nameField.addEventListener("compositionend", updateNameField);
  // A single-line input would otherwise strip line breaks before validation.
  for (const type of ["paste", "drop"]) {
    nameField.addEventListener(type, (event) => {
      const inputData = event.clipboardData ?? event.dataTransfer;
      if (inputData && /[\r\n]/.test(inputData.getData("text"))) {
        event.preventDefault();
        showError(invalidCharacters);
      }
    });
  }
})();
