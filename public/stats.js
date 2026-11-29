(function () {
  const COLORS = {
    Dog: '#f47321',
    Cat: '#005030',
    Squirrel: '#8d5524',
    Bird: '#1e88e5',
    Other: '#8e24aa',
    Unknown: '#757575',
  };

  const story = document.getElementById('stats-story');
  const list = document.getElementById('stats-list');
  if (!story) return;

  function hourLabel(h) {
    return (h % 12 || 12) + ' ' + (h < 12 ? 'AM' : 'PM');
  }

  function shortHour(h) {
    return (h % 12 || 12) + (h < 12 ? 'a' : 'p');
  }

  fetch('/api/stats')
    .then(function (r) {
      if (!r.ok) throw new Error('Bad response');
      return r.json();
    })
    .then(function (data) {
      if (!data.total) {
        story.textContent =
          'No sightings yet. Be the first to report an animal on campus.';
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

      data.byCategory.forEach(function (c) {
        const li = document.createElement('li');
        li.textContent = c.category + ': ' + c.total;
        list.appendChild(li);
      });

      new Chart(document.getElementById('category-chart'), {
        type: 'bar',
        data: {
          labels: data.byCategory.map(function (c) { return c.category; }),
          datasets: [{
            data: data.byCategory.map(function (c) { return c.total; }),
            backgroundColor: data.byCategory.map(function (c) {
              return COLORS[c.category] || '#757575';
            }),
          }],
        },
        options: {
          aspectRatio: 1.4,
          plugins: { legend: { display: false } },
          scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
        },
      });

      new Chart(document.getElementById('hour-chart'), {
        type: 'bar',
        data: {
          labels: data.byHour.map(function (_, h) { return shortHour(h); }),
          datasets: [{
            data: data.byHour,
            backgroundColor: '#f47321',
          }],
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
    })
    .catch(function () {
      story.textContent = 'Could not load the wildlife report.';
    });
})();