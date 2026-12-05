window.App = (function () {
  const COLORS = {
    Dog: '#E6B800',
    Cat: '#4C5C2D',
    Bird: '#2F7F9E',
    Other: '#8C4F2B',
    Unknown: '#8A8A8A',
  };
  const CENTER = [25.72, -80.2785];
  const BOUNDS = L.latLngBounds([25.71, -80.2885], [25.73, -80.2685]);
  const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const ATTRIBUTION =
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

  const categories = Array.prototype.map.call(
    document.querySelectorAll('#type-select option'),
    function (o) { return { id: o.value, name: o.textContent.trim() }; }
  );
  const state = { sightings: [], userPos: null };
  const views = document.querySelectorAll('.view');
  const tabs = document.querySelectorAll('.tab');
  let toastTimer = null;

  function showView(name) {
    views.forEach(function (v) { v.hidden = v.id !== 'view-' + name; });
    tabs.forEach(function (t) {
      if (t.dataset.view === name) t.setAttribute('aria-current', 'page');
      else t.removeAttribute('aria-current');
    });
    window.scrollTo(0, 0);
    document.dispatchEvent(new CustomEvent('view:show', { detail: name }));
  }

  function goHome() {
    document.dispatchEvent(new Event('flow:reset'));
    showView('home');
  }

  function inCampus(lat, lng) {
    return BOUNDS.contains([lat, lng]);
  }

  function baseMap(id) {
    const map = L.map(id, {
      minZoom: 14,
      maxBounds: BOUNDS.pad(0.3),
      maxBoundsViscosity: 1.0,
    }).setView(CENTER, 16);
    L.tileLayer(TILE_URL, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(map);
    L.rectangle(BOUNDS, {
      color: '#4C5C2D',
      weight: 2,
      dashArray: '6 6',
      fill: false,
      interactive: false,
    }).addTo(map);
    return map;
  }

  function timeAgo(value) {
    const seconds = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 1000));
    if (seconds < 60) return 'just now';
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return minutes + ' min ago';
    const hours = Math.round(minutes / 60);
    if (hours < 24) return hours + (hours === 1 ? ' hour ago' : ' hours ago');
    const days = Math.round(hours / 24);
    if (days < 30) return days + (days === 1 ? ' day ago' : ' days ago');
    return new Date(value).toLocaleDateString('en-US', { timeZone: 'America/New_York' });
  }

  function distance(a, b) {
    const R = 6371000;
    const rad = Math.PI / 180;
    const dLat = (b[0] - a[0]) * rad;
    const dLng = (b[1] - a[1]) * rad;
    const h =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  function formatDistance(meters) {
    if (meters < 1000) return Math.round(meters / 10) * 10 + ' m';
    return (meters / 1000).toFixed(1) + ' km';
  }

  function loadSightings() {
    return fetch('/api/sightings')
      .then(function (res) {
        if (!res.ok) throw new Error('Could not load sightings');
        return res.json();
      })
      .then(function (rows) {
        state.sightings = rows;
        document.dispatchEvent(new CustomEvent('sightings:updated'));
        return rows;
      });
  }

  function toast(message) {
    const el = document.getElementById('toast');
    el.textContent = message;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 4000);
  }

  function makeRow(opts) {
    const li = document.createElement('li');
    const row = document.createElement(opts.onClick ? 'button' : 'div');
    row.className = 'row';
    if (opts.onClick) {
      row.type = 'button';
      row.addEventListener('click', opts.onClick);
    }

    let photo;
    if (opts.photo) {
      photo = document.createElement('img');
      photo.src = opts.photo;
      photo.alt = '';
      photo.loading = 'lazy';
      photo.className = 'row-photo';
    } else {
      photo = document.createElement('span');
      photo.className = 'row-photo placeholder';
      photo.textContent = '🐾';
    }

    const text = document.createElement('span');
    text.className = 'row-text';
    const title = document.createElement('strong');
    title.textContent = opts.title;
    const sub = document.createElement('span');
    sub.textContent = opts.subtitle || '';
    text.appendChild(title);
    text.appendChild(sub);

    row.appendChild(photo);
    row.appendChild(text);
    if (opts.trailing) {
      const trailing = document.createElement('span');
      trailing.className = 'row-trailing';
      trailing.textContent = opts.trailing;
      row.appendChild(trailing);
    }
    li.appendChild(row);
    return li;
  }

  tabs.forEach(function (t) {
    t.addEventListener('click', function () { showView(t.dataset.view); });
  });
  document.getElementById('tab-add').addEventListener('click', goHome);
  document.getElementById('logo-btn').addEventListener('click', goHome);

  document.addEventListener('DOMContentLoaded', function () {
    showView('home');
    loadSightings().catch(function () {});
  });

  return {
    COLORS: COLORS,
    CENTER: CENTER,
    categories: categories,
    state: state,
    showView: showView,
    inCampus: inCampus,
    baseMap: baseMap,
    timeAgo: timeAgo,
    distance: distance,
    formatDistance: formatDistance,
    loadSightings: loadSightings,
    toast: toast,
    makeRow: makeRow,
  };
})();