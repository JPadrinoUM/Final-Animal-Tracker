require('dotenv').config();
const express = require('express');
const path = require('path');
const { Pool } = require('pg');

const app = express();
const PORT = process.env.PORT || 3000;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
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
      `select s.id, c.name as category, s.notes, s.observed_at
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
    res.render('index', { categories: categories.rows, sightings: recent });
  } catch (err) {
    console.error(err);
    res.status(500).send('Database error. Check the server log.');
  }
});

app.post('/sightings', async (req, res) => {
  try {
    const { category_id, notes } = req.body;
    await pool.query(
      'insert into sightings (category_id, observed_at, notes) values ($1, now(), $2)',
      [category_id, notes || null]
    );
    res.redirect('/');
  } catch (err) {
    console.error(err);
    res.status(500).send('Could not save the sighting.');
  }
});

app.listen(PORT, () => console.log(`Server running on port ${PORT}`));