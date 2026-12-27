from datetime import datetime
import streamlit as st
from core import TZ, db, latest_slot, parse_times, run_job

st.title("My News Mailer")

with st.form("new"):
    email = st.text_input("Send to (email)")
    topic = st.text_input("Topic", placeholder="artificial intelligence")
    notes = st.text_area("What information do you want?", placeholder="Short summary, focus on Africa")
    sources = st.text_area("Trusted sources (one per line: website or RSS link)", "bbc.com\nreuters.com")
    times = st.text_input("Send times, 24-hour Ethiopia time (comma separated)", "07:00, 18:00")
    if st.form_submit_button("Save"):
        try:
            t = parse_times(times)
            if not (email.strip() and topic.strip() and sources.strip() and t):
                raise ValueError
        except ValueError:
            st.error("Fill in email, topic and sources, and write times like 07:00 (international clock).")
        else:
            with db() as con:
                con.execute("INSERT INTO jobs(email,topic,notes,sources,times,last_slot) VALUES(?,?,?,?,?,?)",
                            (email.strip(), topic.strip(), notes.strip(), sources.strip(), ",".join(t),
                             latest_slot(t, datetime.now(TZ))))
            st.success("Saved.")

st.subheader("Saved schedules")
with db() as con:
    jobs = con.execute("SELECT * FROM jobs").fetchall()
for j in jobs:
    st.write(f"**{j['topic']}** to {j['email']} at {j['times']}")
    a, b = st.columns(2)
    if a.button("Send now", key=f"s{j['id']}"):
        try:
            st.info(run_job(j["id"]))
        except Exception as e:
            st.error(f"Failed: {e}")
    if b.button("Delete", key=f"d{j['id']}"):
        with db() as con:
            con.execute("DELETE FROM jobs WHERE id=?", (j["id"],))
        st.rerun()
