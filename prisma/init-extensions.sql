-- Enable extensions needed across NEXUS phases (pgvector used in Phase B4)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";
