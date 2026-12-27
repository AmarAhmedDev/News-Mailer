# My News AI

## Run on your computer (Node.js 20.9 or newer)
    npm install
    cp .env.example .env.local     # then fill it in
    npm run dev                    # open http://localhost:3000
The timer runs inside `npm run dev`, so keep it open.

## Brevo setup
1. Create a free account at brevo.com.
2. Add and verify your sender (Senders, Domains & Dedicated IPs).
3. Create an API key (SMTP & API > API Keys) and put it in BREVO_API_KEY.

## Publish on Vercel
1. Push this folder to a private GitHub repository and import it at vercel.com/new.
2. Add Upstash Redis from the Vercel Marketplace (schedules are stored there).
3. Add the variables from .env.example under Settings > Environment Variables, then redeploy.
4. At cron-job.org call https://YOUR-SITE.vercel.app/api/cron every 5 minutes
   with the header  Authorization: Bearer YOUR_CRON_SECRET
