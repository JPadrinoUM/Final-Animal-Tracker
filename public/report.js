(function () {
  const $ = function (id) { return document.getElementById(id); };
  const takeBtn = $('take-photo-btn');
  const uploadBtn = $('upload-photo-btn');
  const cameraInput = $('camera-input');
  const uploadInput = $('upload-input');
  const homeError = $('home-error');
  const rejectBtn = $('reject-btn');
  const confirmPhoto = $('confirm-photo');
  const confirmTitle = $('confirm-title');
  const confirmSub = $('confirm-sub');
  const typeSelect = $('type-select');
  const notes = $('notes');
  const proceedBtn = $('proceed-btn');
  const backBtn = $('back-btn');
  const locateBtn = $('locate-btn');
  const pinStatus = $('pin-status');
  const submitBtn = $('submit-btn');
  const submitError = $('submit-error');

  const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];
  const SCRIPTS = [
    'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4',
    'https://cdn.jsdelivr.net/npm/@tensorflow-models/coco-ssd@2',
  ];
  const ANIMALS = [
    'bird', 'cat', 'dog', 'horse', 'sheep',
    'cow', 'elephant', 'bear', 'zebra', 'giraffe',
  ];
  const ANIMAL_CATEGORY = { dog: 'Dog', cat: 'Cat', bird: 'Bird' };
  const MIN_ANIMAL = 0.4;
  const MIN_PERSON = 0.6;
  const DETECT_SIDE = 640;
  const UPLOAD_SIDE = 1600;

  let modelPromise = null;
  let photoBlob = null;
  let previewUrl = null;
  let point = null;
  let accuracy = null;
  let runId = 0;
  let rejectTimer = null;
  let pickerMap = null;
  let marker = null;
  let autoLocated = false;

  if (window.matchMedia('(pointer: coarse)').matches) takeBtn.hidden = false;

  function article(word) {
    return (/^[aeiou]/.test(word) ? 'an ' : 'a ') + word;
  }

  function showHomeError(message) {
    homeError.textContent = message;
    homeError.hidden = !message;
  }

  function selectByName(name) {
    for (let i = 0; i < typeSelect.options.length; i += 1) {
      if (typeSelect.options[i].textContent.trim() === name) {
        typeSelect.selectedIndex = i;
        return;
      }
    }
  }

  function resetFlow() {
    runId += 1;
    clearTimeout(rejectTimer);
    photoBlob = null;
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      previewUrl = null;
    }
    point = null;
    accuracy = null;
    autoLocated = false;
    notes.value = '';
    selectByName('Unknown');
    submitError.hidden = true;
    showHomeError('');
    if (marker && pickerMap) {
      pickerMap.removeLayer(marker);
      marker = null;
    }
    cameraInput.value = '';
    uploadInput.value = '';
    pinStatus.textContent = 'Set a location to continue.';
    submitBtn.disabled = false;
    submitBtn.textContent = 'Submit';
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

  function withTimeout(promise, ms) {
    return Promise.race([
      promise,
      new Promise(function (_, reject) {
        setTimeout(function () { reject(new Error('Timed out')); }, ms);
      }),
    ]);
  }

  function decode(file) {
    return new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('Could not read image'));
      };
      img.src = url;
    });
  }

  function drawScaled(img, maxSide) {
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  function toBlob(canvas) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (blob) resolve(blob);
        else reject(new Error('Could not process image'));
      }, 'image/jpeg', 0.85);
    });
  }

  function judge(predictions) {
    const best = {};
    predictions.forEach(function (p) {
      if (!best[p.class] || p.score > best[p.class]) best[p.class] = p.score;
    });
    const found = ANIMALS
      .filter(function (a) { return (best[a] || 0) >= MIN_ANIMAL; })
      .sort(function (a, b) { return best[b] - best[a]; });
    if (found.length) {
      return {
        kind: 'animal',
        label: found[0],
        category: ANIMAL_CATEGORY[found[0]] || 'Other',
      };
    }
    if ((best.person || 0) >= MIN_PERSON) return { kind: 'person' };
    return { kind: 'none' };
  }

  function showReject() {
    App.showView('reject');
    clearTimeout(rejectTimer);
    rejectTimer = setTimeout(function () {
      resetFlow();
      App.showView('home');
    }, 4000);
  }

  async function handleFile(file) {
    if (!file) return;
    clearTimeout(rejectTimer);
    showHomeError('');
    if (ALLOWED.indexOf(file.type) === -1) {
      showHomeError('That photo format is not supported. Please use a JPEG, PNG, or WebP image.');
      return;
    }

    runId += 1;
    const myRun = runId;
    App.showView('identify');

    let img;
    let blob;
    try {
      img = await decode(file);
      blob = await toBlob(drawScaled(img, UPLOAD_SIDE));
    } catch (err) {
      if (myRun !== runId) return;
      App.showView('home');
      showHomeError("We couldn't read that photo. Please try another one.");
      return;
    }
    if (myRun !== runId) return;

    let verdict = { kind: 'none', failed: true };
    try {