-- Alert outcomes used to start one candle too early and counted the fall that triggered the alert.
-- Remove them so the worker measures every alert again. Baseline rows sit on exact minutes and are not affected.
DELETE FROM "price_outcomes" WHERE "kind" = 'alert';
