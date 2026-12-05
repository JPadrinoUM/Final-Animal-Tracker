(function () {
  const story = document.getElementById('stats-story');
  const list = document.getElementById('stats-list');
  const recentList = document.getElementById('recent-list');
  const donutCanvas = document.getElementById('category-chart');
  const barCanvas = document.getElementById('hour-chart');
  if (!story) return;

  function hourLabel(h) {
    return (h % 12 || 12) + ' ' + (h < 12 ? 'AM' : 'PM');
  }

  function shortHour(h) {
    return (h % 12 || 12) + (h < 12 ? 'a' : 'p');
  }

  function replaceChart(canvas, config) {
    const existing = Chart.getChart(canvas);
    if (existing) existing.destroy();
    return new Chart(canvas, config);
  }

  function clearCharts() {
    [donutCanvas, barCanvas].forEach(function (canvas) {
      const existing = Chart.getChart(canvas);
      if (existing) existing.destroy();
    });
  }

  function renderRecent() {
    recentList.textContent = '';
    const rows = App.state.sightings.slice(0, 5);
    if (!rows.length) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = 'No sightings yet.';
      recentList.appendChild(li);
      return;
    }
    rows.forEach(function (s) {
      recentList.appendChild(App.makeRow({
        photo: s.photo_url,
        title: s.category,
        subtitle: s.when,
      }));
    });
  }

  function build(data) {
    list.textContent = '';
    if (!data.total) {
      story.textContent = 'No sightings yet. Be the first to report an animal on campus.';
      clearCharts();
      return;
    }

    const top = data.byCategory
      .slice()
      .sort(function (a, b) { return b.total - a.total; })[0];
    const peak = data.byHour.indexOf(Math.max.apply(null, data.byHour));

    story.textContent =
      'Students have logged ' + data.total +
      (data.total === 1 ? ' sighting' : ' sightings') +
      ' on campus so far. ' + top.category + ' sightings lead with ' +
      top.total + ', and ' + hourLabel(peak) +
      ' is the busiest hour for spotting animals.';

    const present = data.byCategory.filter(function (c) { return c.total > 0; });
    present.forEach(function (c) {
      const li = document.createElement('li');
      li.textContent = c.category + ': ' + c.total;
      list.appendChild(li);
    });

    replaceChart(donutCanvas, {
      type: 'doughnut',
      data: {
        labels: present.map(function (c) { return c.category; }),
        datasets: [{
          data: present.map(function (c) { return c.total; }),
          backgroundColor: present.map(function (c) {
            return App.COLORS[c.category] || '#8A8A8A';
          }),
          borderColor: '#ffffff',
          borderWidth: 2,
        }],
      },
      options: {
        aspectRatio: 1.1,
        cutout: '55%',
        plugins: { legend: { position: 'bottom' } },
      },
    });

    replaceChart(barCanvas, {
      type: 'bar',
      data: {
        labels: data.byHour.map(function (_, h) { return shortHour(h); }),
        datasets: [{ data: data.byHour, backgroundColor: '#4C5C2D' }],
      },
      options: {
        aspectRatio: 1.4,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 8 } },
          y: { beginAtZero: true, ticks: { precision: 0 } },
        },
      },
    });
  }

  function refresh() {
    fetch('/api/stats')
      .then(function (res) {
        if (!res.ok) throw new Error('Bad response');
        return res.json();
      })
      .then(build)
      .catch(function () {
        story.textContent = 'Could not load the wildlife report.';
      });
    renderRecent();
  }

  document.addEventListener('view:show', function (e) {
    if (e.detail === 'stats') refresh();
  });
})();