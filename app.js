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

app.set('view engine', 'hbs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: true }));

app.get('/', async (req, res) => {
  try {
    const categories = await pool.query(
      'select id, name from animal_categories order by id'
    );
    const sightings = await pool.query(
      `select s.id, c.name as category, s.notes, s.observed_at, s.photo_url
       from sightings s
       join animal_categories c on c.id = s.category_id
       order by s.observed_at desc
       limit 10`
    );
    const recent = sightings.rows.map((s) => ({
      ...s,
      when: formatWhen(s.observed_at),
    }));
    res.render('index', {
      categories: categories.rows,
      sightings: recent,
      error: req.query.error,
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Database error. Check the server log.');
  }
});

app.get('/api/sightings', async (req, res) => {
  try {
    const result = await pool.query(
      `select s.id, c.name as category, s.notes, s.observed_at, s.photo_url,
              s.latitude, s.longitude
       from sightings s
       join animal_categories c on c.id = s.category_id
       where s.latitude is not null and s.longitude is not null
       order by s.observed_at desc
       limit 200`
    );
    res.json(
      result.rows.map((s) => ({ ...s, when: formatWhen(s.observed_at) }))
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load sightings.' });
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
      return res.redirect('/?error=Photo%20must%20be%20under%206%20MB.');
    }
    try {
      const { category_id, notes } = req.body;
      const cleanNotes = (notes || '').trim().slice(0, 500) || null;

      if (!req.file) {
        return res.redirect(
          '/?error=Please%20add%20a%20JPEG%2C%20PNG%2C%20or%20WebP%20photo.'
        );
      }

      const location = parseLocation(req.body);
      if (!location) {
        return res.redirect(
          '/?error=Please%20set%20a%20location%20on%20the%20campus%20map.'
        );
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

      await pool.query(
        `insert into sightings
           (category_id, observed_at, notes, photo_url,
            latitude, longitude, location_accuracy)
         values ($1, now(), $2, $3, $4, $5, $6)`,
        [category_id, cleanNotes, photoUrl, location.lat, location.lng, location.acc]
      );
      res.redirect('/');
    } catch (err) {
      console.error(err);
      res.redirect('/?error=Could%20not%20save%20the%20sighting.');
    }
  });
});

app.listen(PORT, () => console.log(`Server running on port ${PORT}`));