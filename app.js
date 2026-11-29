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
      when: new Date(s.observed_at).toLocaleString('en-US', {
        timeZone: 'America/New_York',
      }),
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
        `insert into sightings (category_id, observed_at, notes, photo_url)
         values ($1, now(), $2, $3)`,
        [category_id, cleanNotes, photoUrl]
      );
      res.redirect('/');
    } catch (err) {
      console.error(err);
      res.redirect('/?error=Could%20not%20save%20the%20sighting.');
    }
  });
});

app.listen(PORT, () => console.log(`Server running on port ${PORT}`));