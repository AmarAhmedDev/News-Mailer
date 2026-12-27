# My News Mailer

1. Install Python 3.10+, then: `pip install -r requirements.txt`
2. Copy `.env.example` to `.env`. Turn on 2-Step Verification in your Google account,
   create an App Password, and put it in `.env` (not your normal password). Never share `.env`.
3. Terminal 1: `streamlit run app.py` (add your topic, sources and times, then try "Send now")
4. Terminal 2: `python worker.py` (sends at your times; the computer must stay on and online)

Without ANTHROPIC_API_KEY the email has headlines and links. With it, Claude also writes a summary.
A website name is searched through Google News; a full RSS link is read directly.
