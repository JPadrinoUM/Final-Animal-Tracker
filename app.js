require('dotenv').config();
const express = require('express');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { Pool } = require('pg');
const { createClient } = require('@supabase/supabase-js');

const app = express();
const PORT = process.env.PORT || 3000;
const BUCKET = 'sighting-photos';

const CAMPUS_BOUNDS = { south: 25.7, north: 25.74, west: -80.3, east: -80.26 };

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY
);

const ALLOWED = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 6 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    cb(null, Boolean(ALLOWED[file.mimetype]));
  },
});

const recentComments = new Map();
function commentingTooFast(ip) {
  const now = Date.now();
  const times = (recentComments.get(ip) || []).filter((t) => now - t < 60000);
  if (times.length >= 5) {
    recentComments.set(ip, times);
    return true;
  }
  times.push(now);
  recentComments.set(ip, times);
  return false;
}

function parseLocation(body) {
  const lat = Number.parseFloat(body.latitude);
  const lng = Number.parseFloat(body.longitude);
  const acc = Number.parseFloat(body.accuracy);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (
    lat < CAMPUS_BOUNDS.south ||
    lat > CAMPUS_BOUNDS.north ||
    lng < CAMPUS_BOUNDS.west ||
    lng > CAMPUS_BOUNDS.east
  ) {
    return null;
  }
  return { lat, lng, acc: Number.isFinite(acc) ? Math.round(acc) : null };
}

function formatWhen(value) {
  return new Date(value).toLocaleString('en-US', {
    timeZone: 'America/New_York',
  });
}

const hourFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  hour: 'numeric',
  hourCycle: 'h23',
});

app.set('trust proxy', 1);
app.set('view engine', 'hbs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: true }));
app.use(express.json({ limit: '10kb' }));

app.get('/', async (req, res) => {
  try {
    const categories = await pool.query(
      'select id, name from animal_categories order by id'
    );
    res.render('index', { categories: categories.rows });
  } catch (err) {
    console.error(err);
    res.status(500).send('Database error. Check the server log.');
  }
});

app.get('/api/sightings', async (req, res) => {
  try {
    const result = await pool.query(
      `select s.id, c.name as category, s.notes, s.observed_at, s.photo_url,
              s.latitude, s.longitude,
              (select count(*)::int from comments cm where cm.sighting_id = s.id)
                as comment_count
       from sightings s
       join animal_categories c on c.id = s.category_id
       where s.latitude is not null and s.longitude is not null
       order by s.observed_at desc
       limit 300`
    );
    res.json(
      result.rows.map((s) => ({ ...s, when: formatWhen(s.observed_at) }))
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load sightings.' });
  }
});

app.get('/api/sightings/:id/comments', async (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(id)) {
    return res.status(400).json({ error: 'Invalid sighting.' });
  }
  try {
    const result = await pool.query(
      `select id, author_name, body, created_at
       from comments
       where sighting_id = $1
       order by created_at asc
       limit 200`,
      [id]
    );
    res.json(
      result.rows.map((c) => ({
        id: c.id,
        name: c.author_name || 'Anonymous',
        body: c.body,
        when: formatWhen(c.created_at),
      }))
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load comments.' });
  }
});

app.post('/api/sightings/:id/comments', async (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(id)) {
    return res.status(400).json({ error: 'Invalid sighting.' });
  }
  const body = String((req.body && req.body.body) || '').trim();
  const name = String((req.body && req.body.name) || '').trim().slice(0, 40);
  if (!body || body.length > 300) {
    return res
      .status(400)
      .json({ error: 'Comments must be between 1 and 300 characters.' });
  }
  if (commentingTooFast(req.ip)) {
    return res
      .status(429)
      .json({ error: 'Slow down a little and try again in a minute.' });
  }
  try {
    const inserted = await pool.query(
      `insert into comments (sighting_id, author_name, body)
       values ($1, $2, $3)
       returning id`,
      [id, name || null, body]
    );
    res.status(201).json({ ok: true, id: inserted.rows[0].id });
  } catch (err) {
    if (err.code === '23503') {
      return res.status(404).json({ error: 'That sighting no longer exists.' });
    }
    console.error(err);
    res.status(500).json({ error: 'Could not post your comment.' });
  }
});

app.get('/api/stats', async (req, res) => {
  try {
    const cats = await pool.query(
      `select c.name as category, count(s.id)::int as total
       from animal_categories c
       left join sightings s on s.category_id = c.id
       group by c.id, c.name
       order by c.id`
    );
    const times = await pool.query('select observed_at from sightings');

    const byHour = new Array(24).fill(0);
    times.rows.forEach((row) => {
      const hour = Number.parseInt(
        hourFormatter.format(new Date(row.observed_at)),
        10
      );
      if (hour >= 0 && hour < 24) byHour[hour] += 1;
    });

    const total = cats.rows.reduce((sum, c) => sum + c.total, 0);
    res.json({ total, byCategory: cats.rows, byHour });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load stats.' });
  }
});

app.post('/sightings', (req, res) => {
  upload.single('photo')(req, res, async (uploadErr) => {
    if (uploadErr) {
      console.error(uploadErr);
      return res
        .status(400)
        .json({ error: 'Photo must be a JPEG, PNG, or WebP under 6 MB.' });
    }
    try {
      const categoryId = Number.parseInt(req.body.category_id, 10);
      const cleanNotes = (req.body.notes || '').trim().slice(0, 500) || null;

      if (!req.file) {
        return res.status(400).json({ error: 'Please add a photo.' });
      }

      const location = parseLocation(req.body);
      if (!location) {
        return res
          .status(400)
          .json({ error: 'Please set a location on the campus map.' });
      }

      if (!Number.isInteger(categoryId)) {
        return res.status(400).json({ error: 'Please choose an animal type.' });
      }
      const cat = await pool.query(
        'select id from animal_categories where id = $1',
        [categoryId]
      );
      if (!cat.rowCount) {
        return res.status(400).json({ error: 'Please choose an animal type.' });
      }

      const ext = ALLOWED[req.file.mimetype];
      const filePath = `${new Date().getFullYear()}/${crypto.randomUUID()}.${ext}`;

      const { error } = await supabase.storage
        .from(BUCKET)
        .upload(filePath, req.file.buffer, {
          contentType: req.file.mimetype,
          upsert: false,
        });
      if (error) throw error;

      const photoUrl = supabase.storage.from(BUCKET).getPublicUrl(filePath)
        .data.publicUrl;

      const inserted = await pool.query(
        `insert into sightings
           (category_id, observed_at, notes, photo_url,
            latitude, longitude, location_accuracy)
         values ($1, now(), $2, $3, $4, $5, $6)
         returning id`,
        [categoryId, cleanNotes, photoUrl, location.lat, location.lng, location.acc]
      );
      res.status(201).json({ ok: true, id: inserted.rows[0].id });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Could not save the sighting.' });
    }
  });
});

app.listen(PORT, () => console.log(`Server running on port ${PORT}`));