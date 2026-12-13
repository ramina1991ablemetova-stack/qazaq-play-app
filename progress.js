(() => {
  const storageKey = "qazaq-play.progress";
  const schemaVersion = 1;

  function readProgress() {
    try {
      const saved = window.localStorage.getItem(storageKey);
      const progress = JSON.parse(saved);

      if (progress?.version === schemaVersion) {
        return progress;
      }
    } catch {
      // Keep the HTML defaults if storage is blocked or the JSON is invalid.
    }

    return null;
  }

  const progress = readProgress();
  if (progress === null) {
    return;
  }

  for (const element of document.querySelectorAll("[data-progress]")) {
    const value = progress[element.dataset.progress];
    if (Number.isSafeInteger(value) && value >= 0) {
      element.textContent = String(value);
    }
  }
})();
