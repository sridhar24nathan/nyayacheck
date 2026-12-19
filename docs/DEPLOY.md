# Deploying NyayaCheck

Two parts: the API on Render (free plan) and the web app on Vercel (free plan). Nothing here costs money on the free plans. Both sites become public once deployed.

## 1. API on Render

1. Sign in at render.com with GitHub and choose **New → Blueprint**, pointing at this repository. Render reads `render.yaml`.
2. When asked, fill in:
   - `GROQ_API_KEY`: your Groq key (stays in Render, never in the repo)
   - `CORS_ORIGIN`: the Vercel URL from step 2 (you can add it after step 2 and redeploy)
3. The build downloads the public dataset metadata (77 small parquet files) and builds `data/corpus.db`; tested locally, the index itself builds in under a second. Judgments are fetched from the public bucket the first time they are needed. Then `npm run corpus:warm` pre-reads the 14 judgments the test sets cite and grades the sample draft (about 6 minutes and a few cents of Groq), because a free instance is slow and loses anything it reads on restart; without this, the first check of a new judgment can take several minutes. Render's HTTP health check is off for the same reason: reading a new judgment can keep the instance busy past its 5-second timeout.
4. Check `https://<your-service>.onrender.com/api/health` returns `{"ok":true,...}`.

Free-plan notes: the service sleeps after about 15 minutes idle, so the first request after a pause takes up to a minute. Its disk is wiped on every restart, so fetched judgments and cached answers are rebuilt as needed. Only one check runs at a time. With 3 grader samples, a 10-citation draft uses about 30 grader calls, so a Groq paid tier with a spend limit is recommended for a public demo.

## 2. Web app on Vercel

1. In Vercel choose **Add New → Project**, import this repository, and set **Root Directory** to `web`. The framework (Vite) is detected.
2. Add the environment variable `VITE_API_URL` = `https://<your-service>.onrender.com` (no trailing slash).
3. Deploy, then put the resulting `https://….vercel.app` URL into Render's `CORS_ORIGIN`.

## Checks after deploying

- Open the Vercel URL, paste `eval/demo-draft.txt`, press Check: three cards should appear.
- Upload a PDF: the upload is held in memory only and dropped after the report is made.
