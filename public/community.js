(function () {
  const $ = function (id) { return document.getElementById(id); };
  const feedEl = $('feed');
  if (!feedEl) return;

  const viewEl = $('view-community');
  const watchRadius = $('watch-radius');
  const watchSet = $('watch-set');
  const watchStatus = $('watch-status');
  const badge = $('community-badge');
  const d = {
    back: $('detail-back'),
    photo: $('detail-photo'),
    tag: $('detail-tag'),
    time: $('detail-time'),
    notes: $('detail-notes'),
    map: $('detail-map'),
    list: $('comment-list'),
    name: $('comment-name'),
    body: $('comment-body'),
    error: $('comment-error'),
    submit: $('comment-submit'),
  };

  const WATCH_KEY = 'catchntrack-watch';
  const NAME_KEY = 'catchntrack-name';

  let watch = loadWatch();
  let previousSeen = null;
  let currentId = null;

  function loadWatch() {
    try {
      const saved = JSON.parse(localStorage.getItem(WATCH_KEY));
      if (saved && typeof saved === 'object') return saved;
    } catch (err) {}
    return { lat: null, lng: null, radius: 0, seen: new Date().toISOString() };
  }

  function saveWatch() {
    try { localStorage.setItem(WATCH_KEY, JSON.stringify(watch)); } catch (err) {}
  }

  function formatRadius(m) {
    return m >= 1000 ? (m / 1000) + ' km' : m + ' m';
  }

  function isNear(s) {
    return watch.radius > 0 && watch.lat != null &&
      App.distance([watch.lat, watch.lng], [s.latitude, s.longitude]) <= watch.radius;
  }

  function isNewSince(s, since) {
    return new Date(s.observed_at) > new Date(since);
  }

  function newCount(since) {
    return App.state.sightings.filter(function (s) {
      return isNear(s) && isNewSince(s, since);
    }).length;
  }

  function updateBadge() {
    const count = newCount(watch.seen);
    badge.hidden = count === 0;
    badge.textContent = count > 9 ? '9+' : String(count);
  }

  function renderWatch() {
    watchRadius.value = String(watch.radius || 0);
    if (!watch.radius) {
      watchStatus.textContent = 'Alerts are off.';
    } else if (watch.lat == null) {
      watchStatus.textContent = 'Tap "Use my current location" to set the center of your watch area.';
    } else {
      const n = newCount(previousSeen || watch.seen);
      watchStatus.textContent = 'Watching ' + formatRadius(watch.radius) + ' around your saved spot. ' +
        (n > 0
          ? n + (n === 1 ? ' new sighting' : ' new sightings') + ' since your last visit.'
          : 'Nothing new since your last visit.');
    }
  }

  function card(s) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'feed-card';

    if (s.photo_url) {
      const img = document.createElement('img');
      img.src = s.photo_url;
      img.alt = s.category + ' sighting';
      img.className = 'feed-photo';
      img.loading = 'lazy';
      btn.appendChild(img);
    }

    const meta = document.createElement('div');
    meta.className = 'feed-meta';
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = s.category;
    meta.appendChild(tag);
    if (isNear(s)) {
      const near = document.createElement('span');
      near.className = 'tag tag-near';
      near.textContent = isNewSince(s, previousSeen || watch.seen)
        ? 'New in your area'
        : 'In your area';
      meta.appendChild(near);
    }
    const time = document.createElement('span');
    time.className = 'fine';
    time.textContent = App.timeAgo(s.observed_at);
    meta.appendChild(time);
    btn.appendChild(meta);

    if (s.notes) {
      const notes = document.createElement('p');
      notes.className = 'feed-notes';
      notes.textContent = s.notes;
      btn.appendChild(notes);
    }

    const count = s.comment_count || 0;
    const comments = document.createElement('span');
    comments.className = 'feed-comments';
    comments.textContent = '💬 ' + count + (count === 1 ? ' comment' : ' comments');
    btn.appendChild(comments);

    btn.addEventListener('click', function () { openDetail(s.id); });
    li.appendChild(btn);
    return li;
  }

  function renderFeed() {
    feedEl.textContent = '';
    const rows = App.state.sightings.slice(0, 30);
    if (!rows.length) {
      const li = document.createElement('li');
      li.className = 'fine';
      li.textContent = 'No sightings yet. Be the first to post one.';
      feedEl.appendChild(li);
      return;
    }
    rows.forEach(function (s) { feedEl.appendChild(card(s)); });
  }

  function findSighting(id) {
    return App.state.sightings.find(function (s) { return String(s.id) === String(id); });
  }

  function addCommentRow(text, className) {
    const li = document.createElement('li');
    if (className) li.className = className;
    li.textContent = text;
    d.list.appendChild(li);
  }

  function renderComments(rows) {
    d.list.textContent = '';
    if (!rows.length) {
      addCommentRow('No comments yet. Be the first to say something.', 'empty');
      return;
    }
    rows.forEach(function (c) {
      const li = document.createElement('li');
      const who = document.createElement('span');
      who.className = 'who';
      who.textContent = c.name;
      const when = document.createElement('span');
      when.className = 'when';
      when.textContent = c.when;
      const body = document.createElement('p');
      body.textContent = c.body;
      li.appendChild(who);
      li.appendChild(when);
      li.appendChild(body);
      d.list.appendChild(li);
    });
    const s = findSighting(currentId);
    if (s) s.comment_count = rows.length;
  }

  function loadComments() {
    d.list.textContent = '';
    addCommentRow('Loading comments...', 'empty');
    fetch('/api/sightings/' + currentId + '/comments')
      .then(function (res) {
        if (!res.ok) throw new Error('Bad response');
        return res.json();
      })
      .then(renderComments)
      .catch(function () {
        d.list.textContent = '';
        addCommentRow('Could not load comments.', 'empty');
      });
  }

  function openDetail(id) {
    const s = findSighting(id);
    if (!s) return;
    currentId = s.id;
    d.photo.hidden = !s.photo_url;
    d.photo.src = s.photo_url || '';
    d.photo.alt = s.category + ' sighting';
    d.tag.textContent = s.category;
    d.time.textContent = s.when;
    d.notes.textContent = s.notes || '';
    d.notes.hidden = !s.notes;
    d.error.hidden = true;
    d.body.value = '';
    try { d.name.value = localStorage.getItem(NAME_KEY) || ''; } catch (err) {}
    App.showView('detail');
    loadComments();
  }

  d.back.addEventListener('click', function () { App.showView('community'); });

  d.map.addEventListener('click', function () {
    App.showView('explore');
    document.dispatchEvent(new CustomEvent('sighting:added', { detail: { id: currentId } }));
  });

  d.submit.addEventListener('click', function () {
    const body = d.body.value.trim();
    const name = d.name.value.trim();
    if (!body) {
      d.error.textContent = 'Please write a comment first.';
      d.error.hidden = false;
      return;
    }
    try { localStorage.setItem(NAME_KEY, name); } catch (err) {}
    d.error.hidden = true;
    d.submit.disabled = true;
    d.submit.textContent = 'Posting...';

    fetch('/api/sightings/' + currentId + '/comments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: name, body: body }),
    })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok) throw new Error(data.error || 'Could not post your comment.');
        });
      })
      .then(function () {
        d.body.value = '';
        loadComments();
      })
      .catch(function (err) {
        d.error.textContent = err.message;
        d.error.hidden = false;
      })
      .then(function () {
        d.submit.disabled = false;
        d.submit.textContent = 'Post comment';
      });
  });

  watchRadius.addEventListener('change', function () {
    watch.radius = Number(watchRadius.value) || 0;
    watch.seen = new Date().toISOString();
    previousSeen = watch.seen;
    saveWatch();
    renderWatch();
    renderFeed();
    updateBadge();
  });

  watchSet.addEventListener('click', function () {
    if (!navigator.geolocation) {
      watchStatus.textContent = 'Location is not available on this device.';
      return;
    }
    watchStatus.textContent = 'Finding your location...';
    navigator.geolocation.getCurrentPosition(
      function (pos) {
        watch.lat = pos.coords.latitude;
        watch.lng = pos.coords.longitude;
        if (!watch.radius) watch.radius = 250;
        watch.seen = new Date().toISOString();
        previousSeen = watch.seen;
        saveWatch();
        renderWatch();
        renderFeed();
        updateBadge();
      },
      function () {
        watchStatus.textContent = 'Could not get your location. Allow location access and try again.';
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  });

  document.addEventListener('view:show', function (e) {
    if (e.detail !== 'community') return;
    previousSeen = watch.seen;
    watch.seen = new Date().toISOString();
    saveWatch();
    renderWatch();
    renderFeed();
    updateBadge();
  });

  document.addEventListener('sightings:updated', function () {
    if (!viewEl.hidden) {
      renderWatch();
      renderFeed();
    } else {
      updateBadge();
    }
  });

  document.addEventListener('sighting:added', function () {
    watch.seen = new Date().toISOString();
    saveWatch();
    updateBadge();
  });

  setInterval(function () {
    if (!document.hidden) App.loadSightings().catch(function () {});
  }, 60000);

  renderWatch();
})();