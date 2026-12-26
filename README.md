# SmartDrobe 👗✨

**AI-powered smart wardrobe — detect, tag, organize, and style your clothes with machine learning.**

![Dataset: Fashionpedia](https://img.shields.io/badge/dataset-Fashionpedia%20CC%20BY%204.0-green.svg)
![Dataset: Open Images V7](https://img.shields.io/badge/dataset-Open%20Images%20V7%20CC%20BY%204.0-green.svg)
![Mobile: Expo React Native](https://img.shields.io/badge/mobile-Expo%20SDK%2056%20%7C%20React%20Native-7C5CBF.svg)
![Backend: FastAPI](https://img.shields.io/badge/backend-FastAPI%20%7C%20ONNX%20Runtime-009688.svg)
![Database: Supabase](https://img.shields.io/badge/database-Supabase-3ECF8E.svg)

---

## Features

| Feature | Description |
|---------|-------------|
| 📸 **AI Garment Detection** | YOLOv8n ONNX model (with automatic mock fallback) detects clothing categories & bounding boxes |
| 🎨 **Color Extraction** | K-Means clustering extracts dominant fashion colors with hex codes and names |
| 🔍 **Attribute Classification** | Predicts pattern, material, formality (1–5), and season (EfficientNet-B0 ONNX + mock fallback) |
| 🗑️ **Background Removal** | U2-Net via `rembg` (lazy-loaded) removes backgrounds and uploads clean PNGs to Supabase Storage |
| 👗 **Digital Wardrobe** | Grid view with search, category filters, sorting, favorites, wear counts, and offline AsyncStorage cache |
| 🌦️ **Weather-Aware Outfits** | OpenWeatherMap integration generates occasion-based outfit suggestions with item swapping |
| 🤝 **Outfit Compatibility** | Scores outfit harmony using a MobileNetV3 Siamese ONNX model (with mock fallback) |
| 🧩 **Outfit Builder** | Manually pair 2–5 items from your wardrobe, score compatibility, and save named outfits |
| 📅 **Wear History & Streaks** | Calendar tracking for daily logged outfits and consecutive-day wear streaks |
| 📊 **Style DNA & Gap Analysis** | Color palette, formality balance, season coverage, cost-per-wear insights, and shopping suggestions |
| 👔 **Virtual Try-On** | IDM-VTON via HuggingFace Spaces with one-tap **Save to Photos** |
| 📈 **Fashion Trends** | Google Trends data via PyTrends across 6 categories (6-hour caching + mock fallback) |
| 🔔 **Daily Reminders** | Local 8:00 AM daily outfit reminder notifications via `expo-notifications` |
| 📤 **Share Outfit Cards** | Captures and shares styled outfit cards via `react-native-view-shot` & `expo-sharing` |
| 🔐 **Auth & Preferences** | Supabase Auth, onboarding flow, and synced style/color/fit/body-type preferences |

---

## Architecture

```text
User (Expo / React Native App)
    │
    ├─► Supabase Auth (JWT + session persistence)
    ├─► Supabase Storage (wardrobe-images bucket)
    ├─► Supabase Postgres (profiles, wardrobe_items, outfits, preferences, wear history)
    │
    └─► FastAPI Backend (Docker-ready)
            │
            ├─► rembg / U2-Net (background removal, lazy-loaded)
            ├─► YOLOv8n ONNX (garment detection)
            ├─► EfficientNet-B0 ONNX (attribute classification)
            ├─► K-Means (dominant color extraction)
            ├─► MobileNetV3 ONNX (outfit compatibility scoring)
            ├─► OpenWeatherMap API (weather + clothing advice)
            ├─► PyTrends (fashion trends, lazy-loaded)
            └─► IDM-VTON / HuggingFace Spaces (virtual try-on)
```

---

## Project Structure

```text
smartdrobe/
├── backend/                     # Python FastAPI ML server
│   ├── app/
│   │   ├── main.py              # FastAPI app, CORS, lifespan ML loading
│   │   ├── config.py            # Environment settings (Pydantic)
│   │   ├── models/              # Request/response schemas
│   │   ├── routers/             # API routes (analyze, outfits, tryon, trends, weather, wardrobe)
│   │   ├── services/            # ML, weather, trend, try-on & gap analysis services
│   │   └── ml/
│   │       ├── mock/            # Fallback mock inference implementations
│   │       └── weights/         # Place trained .onnx models here (gitignored)
│   ├── Dockerfile               # Production container image
│   ├── .dockerignore
│   ├── requirements.txt         # Lean runtime dependencies (no PyTorch CUDA)
│   └── .env.example
├── mobile/                      # Expo Router (React Native + TypeScript) app
│   ├── app/
│   │   ├── _layout.tsx          # Root layout, fonts, auth gate & notification listener
│   │   ├── (auth)/              # Onboarding, Login, Register
│   │   ├── (tabs)/              # Wardrobe, Outfits, Try On, Trends, Profile
│   │   ├── item/[id].tsx        # Item detail, edit, favorite, delete
│   │   ├── builder.tsx          # Manual outfit builder & scorer
│   │   ├── history.tsx          # Outfit wear calendar & streak tracker
│   │   └── preferences.tsx      # Style, color, fit & body-type editor
│   ├── components/              # ShareOutfitCard & loading skeletons
│   ├── lib/                     # API client, Supabase helpers, notifications, constants
│   ├── stores/                  # Zustand stores (auth, wardrobe, outfits, preferences)
│   ├── types/                   # Core TypeScript types
│   ├── assets/                  # App icons & splash images
│   ├── app.json                 # Expo config & native permissions
│   ├── eas.json                 # EAS Build profiles (development, preview, production)
│   └── .env.example
├── supabase/
│   └── migrations/              # SQL schema & RLS policies (001–005)
└── training/                    # ML training scripts & notebooks (excluded from runtime)
    ├── configs/
    ├── data_prep/
    ├── kaggle_01_detector.ipynb
    ├── kaggle_02_attributes.ipynb
    ├── kaggle_03_compatibility.ipynb
    ├── smartdrobe_training.ipynb
    ├── train_*.py
    └── requirements.txt
```

---

## Quick Start

### 1. Set Up Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. Run the SQL migrations in order via the Supabase **SQL Editor**:
   - `supabase/migrations/001_create_users_profile.sql`
   - `supabase/migrations/002_create_wardrobe_items.sql`
   - `supabase/migrations/003_create_outfits.sql`
   - `supabase/migrations/004_create_user_preferences.sql`
   - `supabase/migrations/005_create_outfit_history.sql`
3. Create a Storage bucket named **`wardrobe-images`** with public read access.

---

### 2. Start the Backend

```bash
cd backend
python -m venv venv
venv\Scripts\activate            # Windows
# source venv/bin/activate       # macOS / Linux

pip install -r requirements.txt
cp .env.example .env             # Fill in your API keys

uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Interactive API docs: `http://localhost:8000/docs`

> **Default mode**: `USE_MOCK_MODELS=true` works immediately without trained weights or GPU. When `USE_MOCK_MODELS=false`, any missing or incomplete ONNX model automatically falls back to mock mode instead of crashing.

**Or run with Docker:**

```bash
cd backend
docker build -t smartdrobe-api .
docker run --env-file .env -p 8000:8000 smartdrobe-api
```

---

### 3. Start the Mobile App

```bash
cd mobile
cp .env.example .env             # Fill in Supabase URL, anon key, and backend URL

npm install
npx expo start
```

- Press `a` / `i` for an emulator, or scan the QR code with **Expo Go**.
- For physical devices on the same Wi-Fi, set `EXPO_PUBLIC_API_URL=http://<YOUR_LAN_IP>:8000`.
- If your router isolates Wi-Fi clients, run `npx expo start --tunnel`.
- Note: This project targets **Expo SDK 56**. Ensure your Expo Go version matches SDK 56, or build a dev client with EAS.

---

## API Reference

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/` | Health check & active `mock_mode` status |
| `POST` | `/analyze` | Upload a garment photo → background removal, detection, attributes, dominant colors |
| `POST` | `/outfits/suggest` | Generate weather- and occasion-aware outfit suggestions for a user |
| `POST` | `/outfits/score` | Score compatibility (0.0–1.0) for 2–5 garment image URLs |
| `POST` | `/tryon` | Virtual try-on via IDM-VTON (requires `HUGGINGFACE_TOKEN`) |
| `GET` | `/trends?category=styles&region=US` | Trending fashion keywords from Google Trends |
| `GET` | `/trends/categories` | List supported trend categories |
| `GET` | `/weather?lat=<lat>&lon=<lon>` | Current weather & clothing advice via OpenWeatherMap |
| `POST` | `/wardrobe/analysis` | Wardrobe gap analysis, completeness score, and recommendations |

---

## ML Training & ONNX Weights

Model weights and datasets are excluded from Git. To train the models yourself, use the notebooks in `training/` on Kaggle (free P100 GPU) or Google Colab:

| Step | Notebook | Output |
|------|----------|--------|
| 1 | `training/kaggle_01_detector.ipynb` | `garment_detector.onnx` |
| 2 | `training/kaggle_02_attributes.ipynb` | `attribute_classifier.onnx` |
| 3 | `training/kaggle_03_compatibility.ipynb` | `compatibility_model.onnx` |

1. Place the exported `.onnx` files in `backend/app/ml/weights/`.
   - **Important**: If PyTorch 2.x exports external tensor data (`.onnx.data`), copy the companion `.onnx.data` file alongside the `.onnx` file — or export with `save_as_external_data=False` so each model is self-contained in a single file.
2. Set `USE_MOCK_MODELS=false` in `backend/.env`.

---

## Environment Variables

### Backend (`backend/.env`)

| Variable | Required | Description |
|----------|----------|-------------|
| `USE_MOCK_MODELS` | No (`true`) | Toggle mock inference vs. real ONNX models |
| `SUPABASE_URL` | Yes | Your Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Supabase service role key (keep secret!) |
| `SUPABASE_STORAGE_BUCKET` | No (`wardrobe-images`) | Storage bucket name |
| `OPENWEATHER_API_KEY` | For weather | API key from openweathermap.org |
| `HUGGINGFACE_TOKEN` | For try-on | HuggingFace access token for IDM-VTON |
| `TRYON_SPACE_URL` | No | Custom HuggingFace Space URL |
| `CORS_ORIGINS` | No | JSON list of allowed origins (use `["*"]` for open mobile clients) |

### Mobile (`mobile/.env`)

| Variable | Required | Description |
|----------|----------|-------------|
| `EXPO_PUBLIC_SUPABASE_URL` | Yes | Your Supabase project URL |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Yes | Supabase public anon key |
| `EXPO_PUBLIC_API_URL` | Yes | FastAPI backend URL |

---

## Deployment

### Backend (Railway / Render / Fly.io)
- Deploy using `backend/Dockerfile` with **Root Directory** set to `backend`.
- Set the backend environment variables above (use `CORS_ORIGINS=["*"]` for mobile app requests).
- The container automatically binds to `$PORT`.

### Mobile (EAS Build)
```bash
npm install -g eas-cli
eas login
cd mobile
eas init
eas build -p android --profile preview      # Standalone APK
eas build -p android --profile production   # Play Store AAB
```

Update `EXPO_PUBLIC_API_URL` in `mobile/.env` to your deployed backend URL before building.

---

## Dataset Attribution

- **[Fashionpedia](https://fashionpedia.github.io/)** — CC BY 4.0. Jia et al., ECCV 2020.
- **[Open Images Dataset V7](https://storage.googleapis.com/openimages/web/index.html)** — CC BY 4.0. Google.
- **[Polyvore Outfits](https://github.com/xthan/polyvore-dataset)** — Research use (Han et al., 2017). Used for training compatibility model only.

---

## License

MIT © 2026 SmartDrobe.
