(function () {
  const CAMPUS = [25.72, -80.2785];
  const CAMPUS_BOUNDS = L.latLngBounds([25.71, -80.2885], [25.73, -80.2685]);
  const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const ATTRIBUTION =
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
  const INTRO =
    'Campus sightings only. Tap the map or use your location to place the pin inside the dashed boundary.';
  const COLORS = {
    Dog: '#f47321',
    Cat: '#005030',
    Squirrel: '#8d5524',
    Bird: '#1e88e5',
    Other: '#8e24aa',
    Unknown: '#757575',
  };

  function inCampus(lat, lng) {
    return CAMPUS_BOUNDS.contains([lat, lng]);
  }

  function baseMap(id) {
    const map = L.map(id, {
      minZoom: 14,
      maxBounds: CAMPUS_BOUNDS.pad(0.3),
      maxBoundsViscosity: 1.0,
    }).setView(CAMPUS, 16);
    L.tileLayer(TILE_URL, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(map);
    L.rectangle(CAMPUS_BOUNDS, {
      color: '#005030',
      weight: 2,
      dashArray: '6 6',
      fill: false,
      interactive: false,
    }).addTo(map);
    return map;
  }

  function popupContent(s) {
    const wrap = document.createElement('div');
    if (s.photo_url) {
      const img = document.createElement('img');
      img.src = s.photo_url;
      img.alt = s.category + ' sighting';
      img.className = 'popup-img';
      wrap.appendChild(img);
    }
    const title = document.createElement('strong');
    title.textContent = s.category;
    wrap.appendChild(title);
    const when = document.createElement('div');
    when.textContent = s.when;
    wrap.appendChild(when);
    if (s.notes) {
      const notes = document.createElement('div');
      notes.textContent = s.notes;
      wrap.appendChild(notes);
    }
    return wrap;
  }

  // Sightings map
  const listEl = document.getElementById('sightings-map');
  if (listEl) {
    const status = document.getElementById('map-status');
    const map = baseMap('sightings-map');
    fetch('/api/sightings')
      .then(function (r) {
        if (!r.ok) throw new Error('Bad response');
        return r.json();
      })
      .then(function (rows) {
        const points = [];
        rows.forEach(function (s) {
          const latlng = [s.latitude, s.longitude];
          L.circleMarker(latlng, {
            radius: 9,
            weight: 2,
            color: '#ffffff',
            fillColor: COLORS[s.category] || '#757575',
            fillOpacity: 0.95,
          })
            .bindPopup(popupContent(s))
            .addTo(map);
          points.push(latlng);
        });
        status.textContent = rows.length
          ? rows.length + (rows.length === 1 ? ' sighting' : ' sightings') + ' on the map.'
          : 'No sightings with a location yet.';
        if (points.length > 1) {
          map.fitBounds(points, { padding: [30, 30], maxZoom: 18 });
        }
      })
      .catch(function () {
        status.textContent = 'Could not load the map data.';
      });
  }

  // Location picker
  const pickerEl = document.getElementById('picker-map');
  if (pickerEl) {
    const latInput = document.getElementById('latitude');
    const lngInput = document.getElementById('longitude');
    const accInput = document.getElementById('accuracy');
    const status = document.getElementById('location-status');
    const locateBtn = document.getElementById('locate-btn');
    const form = document.getElementById('report-form');
    const map = baseMap('picker-map');
    let marker = null;
    let lastGood = null;

    status.textContent = INTRO;

    function setPoint(lat, lng, accuracy, fromGps) {
      if (!inCampus(lat, lng)) {
        status.textContent = fromGps
          ? 'Your current location is outside the University of Miami Coral Gables campus, so it can\'t be logged. This tracker only accepts campus sightings.'
          : 'That spot is outside the campus area, so it can\'t be logged. Move the pin inside the dashed boundary.';
        if (marker && lastGood) marker.setLatLng(lastGood);
        return false;
      }
      if (!marker) {
        marker = L.marker([lat, lng], { draggable: true }).addTo(map);
        marker.on('dragend', function () {
          const p = marker.getLatLng();
          setPoint(p.lat, p.lng, null, false);
        });
      } else {
        marker.setLatLng([lat, lng]);
      }
      lastGood = [lat, lng];
      latInput.value = lat.toFixed(6);
      lngInput.value = lng.toFixed(6);
      accInput.value = accuracy == null ? '' : Math.round(accuracy);
      status.textContent = 'Location set. Drag the pin or tap the map to adjust.';
      return true;
    }

    map.on('click', function (e) {
      setPoint(e.latlng.lat, e.latlng.lng, null, false);
    });

    locateBtn.addEventListener('click', function () {
      if (!navigator.geolocation) {
        status.textContent = 'Location is not available. Tap the map to place the pin.';
        return;
      }
      status.textContent = 'Finding your location...';
      navigator.geolocation.getCurrentPosition(
        function (pos) {
          const ok = setPoint(
            pos.coords.latitude,
            pos.coords.longitude,
            pos.coords.accuracy,
            true
          );
          if (ok) map.setView([pos.coords.latitude, pos.coords.longitude], 18);
        },
        function () {
          status.textContent =
            'Could not get your location. Tap the map to place the pin instead.';
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
      );
    });

    form.addEventListener('submit', function (e) {
      if (!latInput.value || !lngInput.value) {
        e.preventDefault();
        status.textContent =
          'Please set the location first: use the button or tap the map.';
        pickerEl.scrollIntoView({ block: 'center' });
        status.focus();
      }
    });
  }
})();