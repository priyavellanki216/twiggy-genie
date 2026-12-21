-- Twiggy Genie application database permissions

BEGIN;

-- Read-only catalogue access
GRANT SELECT ON TABLE
    public.restaurants,
    public.dishes
TO twiggy_app;

-- User account and profile management
GRANT SELECT, INSERT, UPDATE ON TABLE
    public.users,
    public.profiles,
    public.access_tokens
TO twiggy_app;

-- Address management
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
    public.addresses
TO twiggy_app;

-- Cart management
GRANT SELECT, INSERT, UPDATE ON TABLE
    public.carts
TO twiggy_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
    public.cart_items
TO twiggy_app;

-- Order confirmation management
GRANT SELECT, INSERT, UPDATE ON TABLE
    public.order_confirmations
TO twiggy_app;

-- Order lifecycle management
GRANT SELECT, INSERT, UPDATE ON TABLE
    public.orders
TO twiggy_app;

-- Preserve purchased items and event history
GRANT SELECT, INSERT ON TABLE
    public.order_items,
    public.order_events
TO twiggy_app;

-- AI conversation management
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
    public.conversations,
    public.messages
TO twiggy_app;

COMMIT;