-- qev_0003_lot_hold.sql — an NCR for a registered lot puts the lot on hold (QEV-REQ-016).

ALTER TABLE qev.nc ADD COLUMN lot_hold_id uuid;
