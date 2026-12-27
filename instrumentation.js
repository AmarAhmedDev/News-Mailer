// On your own computer, `npm run dev` also runs the timer. Vercel uses /api/cron instead.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && !process.env.VERCEL && !globalThis.__timer) {
    const { tick } = await import("./lib/run.js");
    globalThis.__timer = setInterval(() => tick().catch(console.error), 15000);
  }
}
