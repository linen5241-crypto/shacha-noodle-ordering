const base = process.env.BASE_URL || "http://localhost:3000";

async function main() {
  const health = await fetch(base + "/health");
  console.log("health:", health.status, await health.text());

  const store = await fetch(base + "/api/v1/store");
  console.log("store:", store.status, await store.text());
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
