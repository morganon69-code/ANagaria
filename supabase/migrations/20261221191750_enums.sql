-- Enums for הנגריה. Values mirror the strings backend/app uses today.
-- user_role: T12 (staff roles) is still open; customer/admin is the current placeholder.

create type public.user_role        as enum ('customer', 'admin');
create type public.catalog_category as enum ('wardrobe', 'walkin');
create type public.rule_kind        as enum ('constraints', 'pricing');
create type public.version_source   as enum ('create', 'manual', 'agent', 'admin');
-- Order lifecycle used by workflow.py. Reject/cancel/refund states wait for T15.
create type public.order_status     as enum ('SUBMITTED', 'REVISION_PENDING_CUSTOMER', 'PAYMENT_PENDING', 'PAID');
create type public.review_outcome   as enum ('approved', 'revised');
create type public.payment_status   as enum ('pending', 'paid', 'failed', 'superseded');
