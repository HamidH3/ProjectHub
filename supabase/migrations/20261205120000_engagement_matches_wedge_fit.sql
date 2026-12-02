-- Delivery "Engagement type" now uses the same options as a deal's "Wedge Fit":
--   Core - Assess/Managed IT, Hardware-Bundled, Stretch - SOC/Protect,
--   Software Solution, Public Sector RFP.
--
-- Existing delivery records are converted:
--   Assess                              -> Core - Assess/Managed IT
--   Managed IT / Protect / D&R Retainer -> Core - Assess/Managed IT
--   Recover & Evolve                    -> Core - Assess/Managed IT
--   Hardware-Attached Lane A / Lane B   -> Hardware-Bundled
-- Nothing is lost: each converted record's notes say what its engagement type was before,
-- so anyone can change it to a better fit.
--
-- The type keeps its name (public.crm_engagement) so everything that uses it carries on working.

-- 1. Write the old value into the notes. Triggers are paused for this so the change doesn't
--    count as an update (which would reset the "stale" clock) or notify anyone.
alter table public.crm_deliveries disable trigger user;

update public.crm_deliveries
   set notes = concat_ws(E'\n\n', nullif(notes, ''),
         format('Engagement type before 1 Dec 2026: %s (changed to the Wedge Fit options).', engagement_type::text))
 where engagement_type is not null;

-- 2. Swap the type's options.
create type public.crm_engagement_new as enum (
  'Core - Assess/Managed IT', 'Hardware-Bundled', 'Stretch - SOC/Protect', 'Software Solution', 'Public Sector RFP'
);

alter table public.crm_deliveries
  alter column engagement_type type public.crm_engagement_new
  using (case engagement_type::text
           when 'Assess' then 'Core - Assess/Managed IT'
           when 'Managed IT / Protect / D&R Retainer' then 'Core - Assess/Managed IT'
           when 'Recover & Evolve' then 'Core - Assess/Managed IT'
           when 'Hardware-Attached Lane A' then 'Hardware-Bundled'
           when 'Hardware-Attached Lane B' then 'Hardware-Bundled'
         end)::public.crm_engagement_new;

drop type public.crm_engagement;
alter type public.crm_engagement_new rename to crm_engagement;

alter table public.crm_deliveries enable trigger user;

-- 3. Hardware details (distributor, order, installer, warranty) now belong to Hardware-Bundled
--    engagements. Nothing to move: the old hardware lanes became Hardware-Bundled above.
