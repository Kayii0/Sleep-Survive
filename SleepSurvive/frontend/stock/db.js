import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DB_PATH = path.join(__dirname, "stock.db");
const db = new DatabaseSync(DB_PATH);

db.exec(`
  CREATE TABLE IF NOT EXISTS stocks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'Plats',
    price INTEGER NOT NULL DEFAULT 0,
    quantity INTEGER NOT NULL DEFAULT 0,
    image_key TEXT NOT NULL DEFAULT 'plate',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

const INITIAL_ITEMS = [
  {
    name: "Pizza de la nuit",
    description: "Salami, poivrons, mozzarella",
    category: "Plats",
    price: 350,
    quantity: 12,
    image_key: "pizza"
  },
  {
    name: "Burger de minuit",
    description: "Bœuf, cheddar, oignons caramélisés",
    category: "Plats",
    price: 300,
    quantity: 8,
    image_key: "burger"
  },
  {
    name: "Shawarma poulet",
    description: "Poulet mariné, crudités, sauce blanche",
    category: "Plats",
    price: 200,
    quantity: 15,
    image_key: "shawarma"
  },
  {
    name: "Frites maison",
    description: "Croustillantes, sel de mer",
    category: "Plats",
    price: 100,
    quantity: 24,
    image_key: "fries"
  },
  {
    name: "Salade fraîcheur",
    description: "Tofu, tomates cerises, crudités",
    category: "Plats",
    price: 180,
    quantity: 6,
    image_key: "salad"
  },
  {
    name: "Bissap glacé",
    description: "Fleurs d'hibiscus, menthe fraîche",
    category: "Boissons",
    price: 80,
    quantity: 18,
    image_key: "drink"
  },
  {
    name: "Café de la nuit",
    description: "Expresso double, torréfaction intense",
    category: "Boissons",
    price: 90,
    quantity: 3,
    image_key: "coffee"
  },
  {
    name: "Fondant chocolat",
    description: "Cœur coulant noir 70%, vanille",
    category: "Desserts",
    price: 150,
    quantity: 5,
    image_key: "dessert"
  }
];

const countRow = db.prepare("SELECT COUNT(*) AS count FROM stocks").get();
if (countRow.count === 0) {
  const insertStmt = db.prepare(`
    INSERT INTO stocks (name, description, category, price, quantity, image_key)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  for (const item of INITIAL_ITEMS) {
    insertStmt.run(
      item.name,
      item.description,
      item.category,
      item.price,
      item.quantity,
      item.image_key
    );
  }
}

function getSummary() {
  return db
    .prepare(`
      SELECT
        COUNT(*) AS totalProducts,
        COALESCE(SUM(quantity), 0) AS totalUnits,
        COALESCE(SUM(quantity * price), 0) AS totalValue,
        COALESCE(SUM(CASE WHEN quantity <= 3 THEN 1 ELSE 0 END), 0) AS lowStockCount
      FROM stocks
    `)
    .get();
}

export function listStocks({ category, search } = {}) {
  const conditions = [];
  const params = [];

  if (category && category !== "Tout") {
    conditions.push("category = ?");
    params.push(category);
  }

  if (search && search.trim() !== "") {
    conditions.push("(LOWER(name) LIKE ? OR LOWER(description) LIKE ?)");
    const term = `%${search.trim().toLowerCase()}%`;
    params.push(term, term);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const items = db
    .prepare(`SELECT * FROM stocks ${whereClause} ORDER BY id ASC`)
    .all(...params);

  return {
    items,
    summary: getSummary()
  };
}

export function getStockById(id) {
  return db.prepare("SELECT * FROM stocks WHERE id = ?").get(id);
}

export function createStock({ name, description = "", category = "Plats", price = 0, quantity = 0, image_key = "plate" }) {
  const cleanName = String(name || "").trim();
  if (!cleanName) {
    throw new Error("Le nom du produit est requis.");
  }

  const cleanQty = Math.max(0, Math.floor(Number(quantity) || 0));
  const cleanPrice = Math.max(0, Math.floor(Number(price) || 0));
  const cleanCategory = String(category || "Plats").trim() || "Plats";

  const info = db
    .prepare(`
      INSERT INTO stocks (name, description, category, price, quantity, image_key, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
    `)
    .run(cleanName, String(description || "").trim(), cleanCategory, cleanPrice, cleanQty, String(image_key || "plate"));

  return {
    item: getStockById(Number(info.lastInsertRowid)),
    summary: getSummary()
  };
}

export function updateStock(id, { quantity, delta, name, description, category, price }) {
  const existing = getStockById(id);
  if (!existing) {
    return null;
  }

  let nextQuantity = existing.quantity;
  if (typeof delta === "number" && Number.isFinite(delta)) {
    nextQuantity = Math.max(0, existing.quantity + Math.trunc(delta));
  } else if (quantity !== undefined && quantity !== null && Number.isFinite(Number(quantity))) {
    nextQuantity = Math.max(0, Math.floor(Number(quantity)));
  }

  const nextName = name !== undefined ? String(name).trim() || existing.name : existing.name;
  const nextDesc = description !== undefined ? String(description).trim() : existing.description;
  const nextCategory = category !== undefined ? String(category).trim() || existing.category : existing.category;
  const nextPrice =
    price !== undefined && Number.isFinite(Number(price))
      ? Math.max(0, Math.floor(Number(price)))
      : existing.price;

  db.prepare(`
    UPDATE stocks
    SET name = ?, description = ?, category = ?, price = ?, quantity = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(nextName, nextDesc, nextCategory, nextPrice, nextQuantity, id);

  return {
    item: getStockById(id),
    summary: getSummary()
  };
}

export function deleteStock(id) {
  const info = db.prepare("DELETE FROM stocks WHERE id = ?").run(id);
  return {
    deleted: info.changes > 0,
    summary: getSummary()
  };
}
