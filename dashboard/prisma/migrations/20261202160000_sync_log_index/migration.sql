-- Ensure Log composite index exists on PostgreSQL
CREATE INDEX IF NOT EXISTS "Log_serverId_type_prcTimestamp_idx" ON "Log"("serverId", "type", "prcTimestamp");
