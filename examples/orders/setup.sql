CREATE ROLE shop_user NOLOGIN;
CREATE ROLE guest NOLOGIN;
CREATE TABLE orders (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  shop text NOT NULL,
  state text NOT NULL CHECK (state IN ('new', 'ready'))
);
INSERT INTO orders (shop, state) VALUES ('orchid', 'new'), ('cedar', 'ready');
GRANT USAGE ON SCHEMA public TO shop_user, guest;
GRANT SELECT, INSERT, UPDATE, DELETE ON orders TO shop_user;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY shop_scope ON orders FOR ALL TO shop_user
  USING (shop = (current_setting('request.jwt.claims', true)::jsonb ->> 'shop'))
  WITH CHECK (shop = (current_setting('request.jwt.claims', true)::jsonb ->> 'shop'));
