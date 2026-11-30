(function () {
  const cameraBtn = document.getElementById('camera-btn');
  const cameraInput = document.getElementById('camera-input');
  const photoInput = document.getElementById('photo');
  const status = document.getElementById('photo-status');
  const locateBtn = document.getElementById('locate-btn');
  const latInput = document.getElementById('latitude');
  if (!cameraBtn || !cameraInput || !photoInput) return;

  const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];

  if (!window.matchMedia('(pointer: coarse)').matches) return;

  cameraBtn.hidden = false;

  function showError(message) {
    if (!status) return;
    status.textContent = message;
    status.className = 'error';
  }

  cameraBtn.addEventListener('click', function () {
    cameraInput.click();
  });

  cameraInput.addEventListener('change', function () {
    const file = cameraInput.files && cameraInput.files[0];
    if (!file) return;

    if (ALLOWED.indexOf(file.type) === -1) {
      showError("That photo format isn't supported. Choose the photo from your library instead.");
      cameraInput.value = '';
      return;
    }

    try {
      const transfer = new DataTransfer();
      transfer.items.add(file);
      photoInput.files = transfer.files;
    } catch (err) {
      showError("Your browser couldn't attach the photo. Use Choose File instead.");
      cameraInput.value = '';
      return;
    }

    photoInput.dispatchEvent(new Event('change', { bubbles: true }));
    cameraInput.value = '';

    if (locateBtn && latInput && !latInput.value) {
      locateBtn.click();
    }
  });
})();