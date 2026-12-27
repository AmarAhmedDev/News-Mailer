"""Keep this running. It sends each email when its time arrives."""
import time
from datetime import datetime
from core import TZ, db, latest_slot, run_job

def tick():
    with db() as con:
        jobs = con.execute("SELECT * FROM jobs").fetchall()
    for j in jobs:
        slot = latest_slot(j["times"].split(","), datetime.now(TZ))
        if slot and slot != j["last_slot"]:
            try:
                print(slot, run_job(j["id"]))
            except Exception as e:
                print(slot, "failed, will retry:", e)
                continue
            with db() as con:
                con.execute("UPDATE jobs SET last_slot=? WHERE id=?", (slot, j["id"]))

if __name__ == "__main__":
    print("Worker running. Press Ctrl+C to stop.")
    while True:
        tick()
        time.sleep(60)
