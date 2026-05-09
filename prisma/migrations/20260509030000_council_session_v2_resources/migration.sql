-- V2 Atlas Conductor — adds resources column to study_plan_recommendations.
--
-- Surgical migration: a single additive column on the V1 table. No other
-- schema objects are touched. New rows default to '[]'::jsonb, so existing
-- rows backfill cleanly without a separate UPDATE step.
--
-- Drift note: same as V1's migration — the live DB has untracked
-- migrations applied outside source control. This V2 migration intentionally
-- does NOT attempt to reconcile that drift; it only touches the V1 table
-- the previous migration just created.

-- AlterTable
ALTER TABLE "study_plan_recommendations" ADD COLUMN "resources" JSONB NOT NULL DEFAULT '[]';
