-- 0012_delete_unused_user.sql — an administrator can delete a user who never did anything (KER-REQ-104).
-- Only these two tables need the right: the rest of what belongs to a user (role links) is already deletable, and the
-- service refuses any user who has history anywhere.

GRANT DELETE ON kernel.app_user, kernel.notification TO qms_app_role;
