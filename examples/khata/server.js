// A small expense tracker to practise on. Some things in it are broken on purpose.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";

const page = readFileSync(new URL("index.html", import.meta.url));
let expenses = [
  ["Chai", 40, "Food"],
  ["Metro card", 200, "Travel"],
  ["Rice 5kg", 420, "Groceries"],
  ["Movie", 300, "Fun"],
  ["Auto to station", 120, "Travel"],
  ["Lunch", 180, "Food"],
  ["Electricity", 1450, "Bills"],
  ["Notebook", 60, "Study"],
  ["Dinner with Asha", 640, "Food"],
  ["Bus pass", 500, "Travel"],
  ["Milk", 66, "Groceries"],
  ["Phone recharge", 299, "Bills"],
].map(([title, amount, tag], i) => ({ id: i + 1, title, amount, tag }));
let next = expenses.length + 1;

const server = createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  const send = (status, value) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(value));
  };
  const [, api, , id] = req.url.split("/");
  if (api !== "api") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    return res.end(page);
  }
  if (req.method === "GET") return send(200, expenses);
  if (req.method === "POST") {
    const { title, amount, tag } = JSON.parse(body);
    if (!title) return send(500, { error: "title is empty" });
    const row = { id: next++, title, amount: parseFloat(amount) || 0, tag };
    expenses.push(row);
    return send(201, row);
  }
  if (req.method === "DELETE")
    expenses = expenses.filter((e) => e.id !== Number(id));
  send(200, { ok: true });
});
server.listen(Number(process.argv[2]) || 4173, "127.0.0.1", () =>
  console.log("Khata is on http://localhost:" + server.address().port),
);
