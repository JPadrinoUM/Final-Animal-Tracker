# Final-Animal-Tracker

# Catch n Track

A mobile-first web app for logging animal sightings on the University of Miami Coral Gables campus. Take or upload a photo, let the app suggest what animal it is, pin where you saw it, and explore what the campus community has spotted. No account needed.

**Live app:** https://final-animal-tracker.onrender.com
**GitHub:** https://github.com/JPadrinoUM/Final-Animal-Tracker

> The app runs on Render's free tier, so the first visit after a quiet period can take up to a minute to load.

## Features

- **Guided report flow:** Take photo or Upload photo, identify the animal, confirm and add notes, pin the location, submit.
- **Animal identification:** TensorFlow.js (COCO-SSD) runs in the browser and suggests Dog, Cat, Bird, or Other. If it can't tell, the user picks the type. Photos of people are rejected.
- **Campus-only map:** Leaflet and OpenStreetMap with a dashed campus boundary. Locations outside the boundary are rejected by both the browser and the server.
- **Explore:** Map pins colored by animal, filter chips, and Nearby, Top animals, and Recent lists.
- **Community:** A feed of sightings with photos, anonymous comments, and a watch area that flags new sightings within 100 m to 1 km of the user.
- **Stats:** A generated wildlife summary, a donut chart of sightings by animal, a bar chart of sightings by hour, and recent sightings.
- **Privacy by design:** No sign-in. Photos are resized and re-encoded in the browser before upload, which also removes hidden photo metadata such as GPS tags.

## Tech stack

| Layer | Tools |
|---|---|
| Server | Node.js, Express, Handlebars |
| Database | Supabase Postgres (`pg`) |
| Photo storage | Supabase Storage |
| Maps | Leaflet, OpenStreetMap tiles |
| Charts | Chart.js |
| Image recognition | TensorFlow.js, COCO-SSD |
| Hosting | Render (auto-deploys from `main`) |

## Design

The interface follows a Figma wireframe flow (see `docs/`). Navigation borrows from two apps: a floating bottom tab bar with a large center action button and Explore tabs (Nearby, Top, Recent) from IveGot1, and the linked feed, filters, and watch-area idea from Neighbors by Ring. The palette is olive green, dark green, and yellow on a cream background.

Accessibility choices: semantic HTML and labeled form fields, alt text on photos, text alternatives for both charts, visible focus outlines, high-contrast buttons, live-region status messages, and reduced-motion support for the loading spinner.

## Run it locally

1. `npm install`
2. Create a `.env` file (never commit it) with these names:
   - `DATABASE_URL`
   - `SUPABASE_URL`
   - `SUPABASE_SECRET_KEY`
3. `npm start`, then open http://localhost:3000

The database has three tables: `animal_categories`, `sightings`, and `comments`. Photos go in a public Supabase Storage bucket named `sighting-photos`.

## Known limits and future work

- Identification covers only the animals COCO-SSD knows (dog, cat, bird, and a few others). Squirrels and many campus species would need a different model.
- Checks run in the browser, so a determined user could bypass them. A production version would verify photos on the server.
- Watch-area alerts show while the app is open. Real push notifications would need an installed web app and a push service.
- A "discovered areas" map that reveals campus squares as sightings are logged.
- An offline report queue for poor signal.

## Credits

Map data (c) OpenStreetMap contributors. Built with Leaflet, Chart.js, and TensorFlow.js.