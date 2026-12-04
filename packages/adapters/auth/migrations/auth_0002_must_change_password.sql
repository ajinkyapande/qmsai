-- auth_0002_must_change_password.sql — a user with a temporary password must choose their own at first sign-in
-- (AUTH-REQ-011). The flag sits on the login record in qms_auth; Better Auth ignores the extra column.

ALTER TABLE qms_auth."user" ADD COLUMN "mustChangePassword" boolean NOT NULL DEFAULT false;
