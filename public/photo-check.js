(function () {
  const form = document.getElementById('report-form');
  const photoInput = document.getElementById('photo');
  const select = document.getElementById('category_id');
  const status = document.getElementById('photo-status');
  if (!form || !photoInput || !select || !status) return;

  const SCRIPTS = [
    'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4',
    'https://cdn.jsdelivr.net/npm/@tensorflow-models/coco-ssd@2',
  ];
  const CHECKED = { Dog: 'dog', Cat: 'cat', Bird: 'bird' };
  const ANIMALS = [
    'bird', 'cat', 'dog', 'horse', 'sheep',
    'cow', 'elephant', 'bear', 'zebra', 'giraffe',
  ];
  const MIN_ANIMAL = 0.4;
  const MIN_PERSON = 0.6;
  const MAX_SIDE = 640;

  let modelPromise = null;
  let state = 'idle';
  let runId = 0;

  function article(word) {
    return (/^[aeiou]/.test(word) ? 'an ' : 'a ') + word;
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = function () { reject(new Error('Script failed to load')); };
      document.head.appendChild(s);
    });
  }

  function getModel() {
    if (!modelPromise) {
      modelPromise = SCRIPTS.reduce(function (chain, src) {
        return chain.then(function () { return loadScript(src); });
      }, Promise.resolve()).then(function () {
        return cocoSsd.load();
      });
    }
    return modelPromise;
  }

  function fileToCanvas(file) {
    return new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = function () {
        const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.naturalWidth * scale);
        canvas.height = Math.round(img.naturalHeight * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        resolve(canvas);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('Could not read image'));
      };
      img.src = url;
    });
  }

  function show(message, isError) {
    status.textContent = message;
    status.className = isError ? 'error' : 'hint';
  }

  function judge(predictions, category) {
    const best = {};
    predictions.forEach(function (p) {
      if (!best[p.class] || p.score > best[p.class]) best[p.class] = p.score;
    });
    const person = best.person || 0;
    const found = ANIMALS
      .filter(function (a) { return (best[a] || 0) >= MIN_ANIMAL; })
      .sort(function (a, b) { return best[b] - best[a]; });
    const wanted = CHECKED[category];

    if (wanted) {
      if ((best[wanted] || 0) >= MIN_ANIMAL) {
        return { ok: true, message: 'Looks like ' + article(wanted) + '. Nice photo!' };
      }
      if (found.length) {
        return {
          ok: false,
          message: 'This looks like ' + article(found[0]) + ', not ' + article(wanted) +
            '. Change the animal type or choose a different photo.',
        };
      }
      if (person >= MIN_PERSON) {
        return {
          ok: false,
          message: 'This photo seems to show a person, not ' + article(wanted) +
            '. Please upload a photo of the animal.',
        };
      }
      return {
        ok: false,
        message: "We couldn't find " + article(wanted) +
          ' in this photo. Try a clearer, closer shot.',
      };
    }

    if (person >= MIN_PERSON && found.length === 0) {
      return {
        ok: false,
        message: 'This photo seems to show a person. Please upload a photo of the animal only.',
      };
    }
    return { ok: true, message: 'Photo accepted.' };
  }

  async function check() {
    const file = photoInput.files && photoInput.files[0];
    const myRun = ++runId;
    if (!file) {
      state = 'idle';
      show('', false);
      return;
    }
    state = 'checking';
    show('Checking your photo...', false);
    const category = select.options[select.selectedIndex].text.trim();
    try {
      const results = await Promise.all([getModel(), fileToCanvas(file)]);
      const predictions = await results[0].detect(results[1], 20, 0.3);
      if (myRun !== runId) return;
      const verdict = judge(predictions, category);
      state = verdict.ok ? 'ok' : 'blocked';
      show(verdict.message, !verdict.ok);
    } catch (err) {
      if (myRun !== runId) return;
      modelPromise = null;
      state = 'skipped';
      show("We couldn't check this photo automatically, so it will be accepted as is.", false);
    }
  }

  photoInput.addEventListener('change', check);
  select.addEventListener('change', function () {
    if (photoInput.files && photoInput.files.length) check();
  });

  form.addEventListener('submit', function (e) {
    if (state === 'blocked') {
      e.preventDefault();
      status.focus();
    } else if (state === 'checking') {
      e.preventDefault();
      show('Still checking your photo. Try again in a moment.', false);
      status.focus();
    }
  });
})();