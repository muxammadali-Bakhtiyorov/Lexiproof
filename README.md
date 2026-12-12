# Essay Field Notes & Telegram Mini App (TMA)

Production-ready full-stack Telegram Bot and Mini App for schools, tutors, and educational institutions where essays are evaluated by AI, powered by Express/Node.js, Supabase, `grammy`, and Gemini AI (`@google/genai`).

---

## 1. Environment Variables Required (.env)
- `BOT_TOKEN`: Your Telegram Bot API token from [@BotFather](https://t.me/BotFather).
- `TELEGRAM_WEBHOOK_SECRET`: A secret string for validating webhook requests.
- `GEMINI_API_KEY`: Your Gemini API key from Google AI Studio.
- `NEXT_PUBLIC_SUPABASE_URL`: Your Supabase project URL.
- `SUPABASE_SERVICE_ROLE_KEY`: Your Supabase service role API key.
- `APP_URL`: Your public production URL (e.g., `https://your-domain.vercel.app`).

---

## 2. BotFather Setup Instructions
1. Message [@BotFather](https://t.me/BotFather) and send `/newbot` to create your bot.
2. Send `/newapp` to create the Telegram Mini App:
   - Choose your bot.
   - Enter App Title: `Essay Field Notes`
   - Enter Web App URL: Your Vercel / production deployment URL (`https://your-domain.vercel.app`).
   - Upload app icon (512x512).
3. Set the Bot Menu Button to open the Mini App automatically via BotFather `/setmenubutton`.

---

## 3. Database Migration
Run the SQL migration script located in `supabase/schema.sql` in your Supabase SQL Editor to provision the required tables (`users`, `tutor_students`, `assignments`, `submissions`, `flashcards`).

---

## 4. Registering Webhook
After deploying, visit your webhook setup route once in your browser to register the Telegram webhook:
`https://your-domain.vercel.app/api/setup-webhook`
