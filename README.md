# PlantWellness

PlantWellness is a plant-health web app that combines leaf-image diagnosis with an Agro-AI assistant, a dashboard and a community space.

**[Live app](https://plantwellness.onrender.com)** | Services may take a moment to wake after inactivity.

## Highlights
- Upload a leaf image to get insights into potential plant diseases.
- Ask the Agro-AI assistant agriculture-related questions.
- Sign in to use the dashboard, view diagnosis history and share with the community.
- Explore agriculture news and weather when their services are configured.
## How it is built
The Node.js/Express server handles accounts, dashboard routes and community data with MongoDB, and forwards AI requests to a Python/Flask service. The diagnosis pipeline uses TensorFlow/Keras and image processing; the assistant integrates with Gemini. HTML, CSS and JavaScript form the interface.

Key paths: `server.js`, `controllers/`, `routes/`, `models/` and `middleware/` for the web service; `app.py` and `plantwellness_pipeline.py` for AI; `templates/` and `static/` for the interface; `trained_model/` for model assets.

## Run locally
You will need Node.js, Python and MongoDB. These steps are based on the repository and have not been tested here.

1. Clone the repository and install Node dependencies with `npm install`.
2. Create and activate a Python virtual environment, then install Python dependencies with `pip install -r requirements.txt`.
3. Configure a local `.env` with `DATABASE_URI`, `JWT_SECRET` and `AI_BACKEND_URL=http://localhost:5000`. Keep secrets out of version control.
4. Run `python app.py` and, in another terminal, `npm start`. By default Flask uses port 5000 and Node uses 3000; open `http://localhost:3000`.

Optional integrations use `GOOGLE_API_KEY` or `GEMINI_API_KEY`, `WEATHER_API_KEY`, `GNEWS_API_KEY` and Imagga tokens. Review `app.py` and the Node service for the configuration needed by each feature. The Node AI URL otherwise defaults to a hosted service.

## Notes
Predictions are informational and can be wrong. Verify results with a plant-health professional before acting. Model and third-party service availability affect results.
