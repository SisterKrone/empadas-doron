export const initialMigration: string = `
  CREATE TABLE products (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL,
    active boolean NOT NULL DEFAULT true,
    physical integer NOT NULL DEFAULT 0 CHECK (physical >= 0),
    reserved integer NOT NULL DEFAULT 0 CHECK (reserved BETWEEN 0 AND physical)
  );

  CREATE TABLE price_tables (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY
  );
  INSERT INTO price_tables DEFAULT VALUES;

  CREATE TABLE product_prices (
    price_table_id integer NOT NULL REFERENCES price_tables(id),
    product_id integer NOT NULL REFERENCES products(id),
    price_in_cents integer NOT NULL CHECK (price_in_cents >= 0),
    PRIMARY KEY (price_table_id, product_id)
  );

  CREATE TABLE orders (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    price_table_id integer NOT NULL REFERENCES price_tables(id),
    customer_name text,
    created_at timestamptz NOT NULL DEFAULT now(),
    scheduled_at timestamptz,
    confirmed_at timestamptz
  );

  CREATE TABLE order_items (
    order_id integer NOT NULL REFERENCES orders(id),
    line_number integer NOT NULL,
    product_id integer NOT NULL REFERENCES products(id),
    product_name text NOT NULL,
    preparation text NOT NULL CHECK (preparation IN ('fried', 'frozen')),
    quantity integer NOT NULL CHECK (quantity > 0),
    unit_price_in_cents integer NOT NULL CHECK (unit_price_in_cents >= 0),
    PRIMARY KEY (order_id, line_number)
  );

  CREATE TABLE stock_movements (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    product_id integer NOT NULL REFERENCES products(id),
    order_id integer REFERENCES orders(id),
    kind text NOT NULL CHECK (kind IN ('production', 'pickup')),
    quantity integer NOT NULL,
    occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CHECK ((kind = 'production' AND quantity > 0 AND order_id IS NULL)
        OR (kind = 'pickup' AND quantity < 0 AND order_id IS NOT NULL)),
    UNIQUE (order_id, product_id)
  );
`;
