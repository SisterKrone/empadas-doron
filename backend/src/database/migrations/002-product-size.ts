export const productSizeMigration: string = `
  ALTER TABLE products ADD COLUMN size text;
  UPDATE products SET size = 'snack';
  ALTER TABLE products
    ALTER COLUMN size SET NOT NULL,
    ADD CONSTRAINT products_size_check CHECK (size IN ('party', 'snack'));

  DO $$
  DECLARE duplicate_name text;
  BEGIN
    SELECT lower(btrim(name)) INTO duplicate_name
    FROM products
    GROUP BY lower(btrim(name)), size
    HAVING count(*) > 1
    LIMIT 1;

    IF FOUND THEN
      RAISE EXCEPTION 'Produtos existentes com nome e tamanho duplicados: % (Lanche). Resolva o cadastro antes da migração.', duplicate_name;
    END IF;
  END $$;

  CREATE UNIQUE INDEX products_name_size_unique ON products (lower(btrim(name)), size);

  ALTER TABLE order_items ADD COLUMN product_size text;
  UPDATE order_items AS item SET product_size = product.size
  FROM products AS product WHERE product.id = item.product_id;
  ALTER TABLE order_items
    ALTER COLUMN product_size SET NOT NULL,
    ADD CONSTRAINT order_items_product_size_check CHECK (product_size IN ('party', 'snack'));
`;
