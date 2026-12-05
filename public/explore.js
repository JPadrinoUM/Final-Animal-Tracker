(function () {
  const mapEl = document.getElementById('sightings-map');
  const chipsEl = document.getElementById('filter-chips');
  const listEl = document.getElementById('explore-list');
  const statusEl = document.getElementById('explore-status');
  const segButtons = document.querySelectorAll('[data-list]');
  if (!mapEl) return;

  const markers = {};
  let map = null;
  let layer = null;
  let firstFit = true;
  let filter = 'All';
  let mode = 'recent';

  function ensureMap() {
    if (map) return;
    map = App.baseMap('sightings-map');
    layer = L.layerGroup().addTo(map);
  }

  function visible() {
    return App.state.sightings.filter(function (s) {
      return filter === 'All' || s.category === filter;
    });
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
      const note = document.createElement('div');
      note.textContent = s.notes;
      wrap.appendChild(note);
    }
    return wrap;
  }

  function buildChips() {
    chipsEl.textContent = '';
    ['All'].concat(App.categories.map(function (c) { return c.name; })).forEach(function (name) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.textContent = name;
      chip.setAttribute('aria-pressed', String(name === filter));
      chip.addEventListener('click', function () {
        filter = name;
        buildChips();
        render(true);
      });
      chipsEl.appendChild(chip);
    });
  }

  function addEmpty(text) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = text;
    listEl.appendChild(li);
  }

  function renderTop() {
    const groups = {};
    App.state.sightings.forEach(function (s) {
      if (!groups[s.category]) groups[s.category] = { count: 0, latest: s };
      groups[s.category].count += 1;
    });
    const names = Object.keys(groups).sort(function (a, b) {
      return groups[b].count - groups[a].count;
    });
    if (!names.length) {
      addEmpty('No sightings yet.');
      return;
    }
    names.forEach(function (name) {
      const g = groups[name];
      listEl.appendChild(App.makeRow({
        photo: g.latest.photo_url,
        title: name,
        subtitle: 'Latest ' + App.timeAgo(g.latest.observed_at),
        trailing: g.count + (g.count === 1 ? ' sighting' : ' sightings'),
        onClick: function () {
          filter = name;
          buildChips();
          render(true);
        },
      }));
    });
  }

  function renderList(items) {
    listEl.textContent = '';
    if (mode === 'top') {
      renderTop();
      return;
    }
    const origin = App.state.userPos || App.CENTER;
    const rows = items.slice();
    if (mode === 'nearby') {
      rows.sort(function (a, b) {
        return App.distance(origin, [a.latitude, a.longitude]) -
          App.distance(origin, [b.latitude, b.longitude]);
      });
    } else {
      rows.sort(function (a, b) {
        return new Date(b.observed_at) - new Date(a.observed_at);
      });
    }
    if (!rows.length) {
      addEmpty('No sightings to show yet.');
      return;
    }
    rows.slice(0, 20).forEach(function (s) {
      listEl.appendChild(App.makeRow({
        photo: s.photo_url,
        title: s.category,
        subtitle: App.timeAgo(s.observed_at),
        trailing: mode === 'nearby'
          ? App.formatDistance(App.distance(origin, [s.latitude, s.longitude]))
          : '',
        onClick: function () { focusSighting(s.id); },
      }));
    });
  }

  function updateStatus(count) {
    if (mode === 'top') {
      statusEl.textContent = 'Tap an animal to filter the map.';
    } else if (mode === 'nearby') {
      statusEl.textContent = App.state.userPos
        ? 'Sorted by distance from you.'
        : 'Using the campus center. Allow location to sort by distance from you.';
    } else {
      statusEl.textContent = count + (count === 1 ? ' sighting shown.' : ' sightings shown.');
    }
  }

  function render(fit) {
    if (!map) return;
    layer.clearLayers();
    Object.keys(markers).forEach(function (k) { delete markers[k]; });

    const items = visible();
    const points = [];
    items.forEach(function (s) {
      const latlng = [s.latitude, s.longitude];
      markers[s.id] = L.circleMarker(latlng, {
        radius: 10,
        weight: 2,
        color: '#ffffff',
        fillColor: App.COLORS[s.category] || '#8A8A8A',
        fillOpacity: 0.95,
      }).bindPopup(popupContent(s)).addTo(layer);
      points.push(latlng);
    });

    if (fit && points.length > 1) {
      map.fitBounds(points, { padding: [30, 30], maxZoom: 18 });
    }
    updateStatus(items.length);
    renderList(items);
  }

  function focusSighting(id) {
    if (!markers[id]) {
      filter = 'All';
      buildChips();
      render(false);
    }
    const marker = markers[id];
    if (!marker) return;
    map.flyTo(marker.getLatLng(), 18, { duration: 0.6 });
    setTimeout(function () { marker.openPopup(); }, 700);
    mapEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function requestPosition() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      function (pos) {
        App.state.userPos = [pos.coords.latitude, pos.coords.longitude];
        if (mode === 'nearby') render(false);
      },
      function () {},
      { timeout: 10000 }
    );
  }

  segButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      mode = btn.dataset.list;
      segButtons.forEach(function (b) {
        b.setAttribute('aria-pressed', String(b === btn));
      });
      if (mode === 'nearby' && !App.state.userPos) requestPosition();
      render(false);
    });
  });

  document.addEventListener('view:show', function (e) {
    if (e.detail !== 'explore') return;
    ensureMap();
    map.invalidateSize();
    buildChips();
    render(firstFit);
    firstFit = false;
  });

  document.addEventListener('sightings:updated', function () {
    if (map) render(false);
  });

  document.addEventListener('sighting:added', function (e) {
    setTimeout(function () { focusSighting(e.detail.id); }, 400);
  });
})();