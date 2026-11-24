CREATE TABLE account_categories (
  id integer PRIMARY KEY,
  name text NOT NULL UNIQUE,
  sort_order integer NOT NULL UNIQUE
);
INSERT INTO account_categories(id,name,sort_order) VALUES
  (1,'Capital',1),
  (2,'Retained Earnings',2),
  (3,'Non-Current Asset',3),
  (4,'Other Assets',4),
  (5,'Current Asset',5),
  (6,'Current Liability',6),
  (7,'Sales',7),
  (8,'Sales Adjustment',8),
  (9,'Cost of Goods Sold',9),
  (10,'Other Income',10),
  (11,'Expenses',11),
  (12,'Tax',12);
ALTER TABLE accounts ADD COLUMN category_id integer REFERENCES account_categories(id);
