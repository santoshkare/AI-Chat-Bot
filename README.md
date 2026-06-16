# SupportAI — Intelligent Customer Support Platform v2.0

A production-grade, full-stack AI chatbot for customer support, built with MERN + configurable LLM providers.

## ✨ What's New in v2.0

- **Stunning dark UI** — Professional sidebar layout with smooth animations
- **Real-time typing indicators** — Visual feedback while AI generates responses
- **Confidence scoring** — Color-coded High/Medium/Low confidence badges on every response
- **Response time tracking** — Latency displayed per message
- **Escalation detection** — Auto-detects low-confidence responses needing human escalation
- **Quick prompts** — Clickable prompt chips to get started fast
- **Star ratings** — Per-message 1–5 star feedback with visual state
- **Session search** — Filter sessions by name or ID
- **Category analytics** — Visual breakdown of chats by category
- **Delete training samples** — Remove outdated knowledge entries
- **Usage tracking** — See how often each training sample is used
- **Socket.IO** — Real-time event infrastructure ready for multi-agent
- **Image upload** — Attach images to questions (vision model fallback)

## Tech Stack

- **Frontend**: React 19 + Vite 7 + custom CSS (no frameworks)
- **Backend**: Node.js + Express 5
- **Database**: MongoDB via Mongoose
- **AI**: OpenRouter, OpenAI, or Hugging Face chat completions with vision fallback
- **Real-time**: Socket.IO

## Project Structure

```
SupportAI/
├── client/                 # React frontend
│   ├── src/
│   │   ├── App.jsx         # Main application
│   │   ├── index.css       # Complete design system
│   │   └── main.jsx        # Entry point
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
└── server/                 # Express backend
    ├── models/
    │   ├── Chat.js
    │   ├── Session.js
    │   └── TrainingSample.js
    ├── index.js            # All routes + Socket.IO
    ├── .env.example
    └── package.json
```

## Setup

### 1. Prerequisites
- Node.js 18+
- MongoDB running locally (`mongod`)

### 2. Backend Setup
```bash
cd server
cp .env.example .env
# Edit .env and add your LLM API key
npm install
npm run dev
```

### 3. Frontend Setup
```bash
cd client
cp .env.example .env
npm install
npm run dev
```

### 4. Open in browser
```
http://localhost:5173
```

## Environment Variables

### server/.env
```
PORT=5001
MONGODB_URI=mongodb://localhost:27017/supportai
AUTH_SECRET=replace_with_a_long_random_secret
AUTH_TOKEN_TTL_MS=86400000
ADMIN_USERNAME=admin
ADMIN_PASSWORD=admin12345
ADMIN_DISPLAY_NAME=Administrator
LLM_PROVIDER=openrouter                     # openrouter, openai, or huggingface

# OpenRouter
OPENROUTER_API_KEY=your_openrouter_api_key_here
OPENROUTER_MODEL=openai/gpt-4o-mini
OPENROUTER_VISION_MODEL=openai/gpt-4o

# OpenAI alternative
OPENAI_API_KEY=your_openai_api_key_here
OPENAI_MODEL=gpt-4o-mini
OPENAI_VISION_MODEL=gpt-4o

# Hugging Face alternative
HF_TOKEN=your_huggingface_token_here
HUGGINGFACE_MODEL=openai/gpt-oss-120b:cerebras
HUGGINGFACE_VISION_MODEL=CohereLabs/command-a-vision-07-2025:cohere
```

### client/.env
```
VITE_API_BASE_URL=http://localhost:5001/api
```

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /api/health | Health check |
| POST | /api/sessions | Create session |
| GET | /api/sessions | List sessions |
| GET | /api/sessions/:id/messages | Session messages |
| PATCH | /api/sessions/:id | Update session status/priority |
| POST | /api/chat | Send message to AI |
| POST | /api/upload-image | Upload image for vision |
| POST | /api/messages/:id/feedback | Rate a response |
| GET | /api/training/samples | List training samples |
| POST | /api/training/samples | Add training sample |
| DELETE | /api/training/samples/:id | Delete sample |
| POST | /api/training/seed-common | Seed with FAQs |
| GET | /api/training/stats | Training statistics |
| GET | /api/analytics/overview | Key metrics |
| GET | /api/analytics/trend?days=14 | Message trend |
| GET | /api/analytics/categories | Category breakdown |

## Notes

- Works offline (fallback answers) when no LLM key is set
- Seeding adds 10 common customer support Q&A pairs
- Images are stored in `server/uploads/` (up to 8MB)
- Socket.IO room is the sessionId — ready for multi-tab or agent view
