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
  const addBtn = $('tab-add');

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

  const isTouch =
    window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;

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

  if (isTouch) takeBtn.hidden = false;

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
      const model = await withTimeout(getModel(), 25000);
      const predictions = await model.detect(drawScaled(img, DETECT_SIDE), 20, 0.3);
      verdict = judge(predictions);
    } catch (err) {
      modelPromise = null;
    }
    if (myRun !== runId) return;

    if (verdict.kind === 'person') {
      showReject();
      return;
    }

    photoBlob = blob;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(blob);
    confirmPhoto.src = previewUrl;

    if (verdict.kind === 'animal') {
      confirmTitle.textContent = 'This looks like ' + article(verdict.label);
      confirmSub.textContent = 'Not right? Change the animal type below.';
      selectByName(verdict.category);
    } else {
      confirmTitle.textContent = "We couldn't tell what this is";
      confirmSub.textContent = verdict.failed
        ? "We couldn't check this photo automatically. Pick the animal type that fits best."
        : 'Pick the animal type that fits best.';
      selectByName('Unknown');
    }
    App.showView('confirm');
  }

  function setPoint(lat, lng, acc, fromGps) {
    if (!App.inCampus(lat, lng)) {
      pinStatus.textContent = fromGps
        ? "Your current location is outside the University of Miami Coral Gables campus, so it can't be logged. Tap the map inside the dashed boundary instead."
        : "That spot is outside the campus area, so it can't be logged. Move the pin inside the dashed boundary.";
      if (marker && point) marker.setLatLng(point);
      return false;
    }
    if (!marker) {
      marker = L.marker([lat, lng], { draggable: true }).addTo(pickerMap);
      marker.on('dragend', function () {
        const p = marker.getLatLng();
        setPoint(p.lat, p.lng, null, false);
      });
    } else {
      marker.setLatLng([lat, lng]);
    }
    point = [lat, lng];
    accuracy = acc == null ? null : Math.round(acc);
    pinStatus.textContent = 'Location set. Drag the pin or tap the map to adjust.';
    return true;
  }

  function locate() {
    if (!navigator.geolocation) {
      pinStatus.textContent = 'Location is not available. Tap the map to place the pin.';
      return;
    }
    pinStatus.textContent = 'Finding your location...';
    navigator.geolocation.getCurrentPosition(
      function (pos) {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        if (setPoint(lat, lng, pos.coords.accuracy, true)) {
          pickerMap.setView([lat, lng], 18);
        }
      },
      function () {
        pinStatus.textContent =
          'Could not get your location. Tap the map to place the pin instead.';
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }

  async function submit() {
    submitError.hidden = true;
    if (!photoBlob) {
      App.showView('home');
      return;
    }
    if (!point) {
      submitError.textContent = 'Please set the location first: use the button or tap the map.';
      submitError.hidden = false;
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Submitting...';

    const form = new FormData();
    form.append('photo', photoBlob, 'photo.jpg');
    form.append('category_id', typeSelect.value);
    form.append('notes', notes.value);
    form.append('latitude', point[0]);
    form.append('longitude', point[1]);
    if (accuracy != null) form.append('accuracy', accuracy);

    try {
      const res = await fetch('/sightings', {
        method: 'POST',
        body: form,
        headers: { Accept: 'application/json' },
      });
      const data = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(data.error || 'Could not save the sighting.');

      const newId = data.id;
      resetFlow();
      await App.loadSightings().catch(function () {});
      App.showView('explore');
      document.dispatchEvent(new CustomEvent('sighting:added', { detail: { id: newId } }));
      App.toast('Sighting submitted. Thank you!');
    } catch (err) {
      submitError.textContent = err.message;
      submitError.hidden = false;
      submitBtn.disabled = false;
      submitBtn.textContent = 'Submit';
    }
  }

  function onPick(input) {
    return function () {
      const file = input.files && input.files[0];
      if (file) handleFile(file);
    };
  }

  takeBtn.addEventListener('click', function () { cameraInput.click(); });
  uploadBtn.addEventListener('click', function () { uploadInput.click(); });
  cameraInput.addEventListener('change', onPick(cameraInput));
  uploadInput.addEventListener('change', onPick(uploadInput));

  addBtn.addEventListener('click', function () {
    if (isTouch) cameraInput.click();
  });

  rejectBtn.addEventListener('click', function () {
    resetFlow();
    App.showView('home');
  });
  backBtn.addEventListener('click', function () {
    resetFlow();
    App.showView('home');
  });
  proceedBtn.addEventListener('click', function () { App.showView('pin'); });
  locateBtn.addEventListener('click', locate);
  submitBtn.addEventListener('click', submit);

  document.addEventListener('flow:reset', resetFlow);

  document.addEventListener('view:show', function (e) {
    if (e.detail !== 'pin') return;
    if (!pickerMap) {
      pickerMap = App.baseMap('picker-map');
      pickerMap.on('click', function (ev) {
        setPoint(ev.latlng.lat, ev.latlng.lng, null, false);
      });
    }
    pickerMap.invalidateSize();
    if (!point && !autoLocated) {
      autoLocated = true;
      locate();
    }
  });
})();