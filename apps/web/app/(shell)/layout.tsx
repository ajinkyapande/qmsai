import type { ReactNode } from "react";
import { FormMemory } from "../../components/form-memory";
import { HelpLink } from "../../components/help-link";
import { NavLink } from "../../components/nav-link";
import { ThemeToggle } from "../../components/theme-toggle";
import { initials } from "../../components/ui";
import { USER_ADMIN_PERMISSION } from "@qms/auth";
import { countUnread, hasPermission } from "@qms/kernel";
import Link from "next/link";
import { asUser, currentUser } from "../../lib/server";
import { signOut } from "../actions";

export default async function ShellLayout({ children }: { children: ReactNode }) {
  const user = await currentUser();
  const { unread, isAdmin, isDocAdmin } = await asUser(user, async (c) => ({
    unread: await countUnread(c, user.userId),
    isAdmin: await hasPermission(c, user.userId, USER_ADMIN_PERMISSION),
    isDocAdmin: await hasPermission(c, user.userId, "doc.admin"),
  }));
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">Q</span>
          <span>
            QMS<small>ISO 13485 quality management</small>
          </span>
        </div>
        <nav className="nav" aria-label="Main">
          <span className="nav-label">Workspace</span>
          <NavLink href="/">⌂ Dashboard</NavLink>
          <NavLink href="/documents">▤ Documents</NavLink>
          <NavLink href="/training">✎ Training</NavLink>
          <NavLink href="/changes">⇄ Changes</NavLink>
          <NavLink href="/quality">⚠ NCR &amp; CAPA</NavLink>
          <NavLink href="/quality/audits">☑ Internal audits</NavLink>
          <NavLink href="/complaints">☎ Complaints</NavLink>
          <NavLink href="/notices">⚑ Notices &amp; recall</NavLink>
          <NavLink href="/suppliers">⛟ Suppliers</NavLink>
          <NavLink href="/equipment">⚙ Equipment</NavLink>
          <NavLink href="/environment">❄ Environment</NavLink>
          <NavLink href="/validation">✔ Validation</NavLink>
          <NavLink href="/production">▣ Production</NavLink>
          <NavLink href="/design">✎ Design</NavLink>
          <NavLink href="/objectives">◔ Objectives</NavLink>
          <NavLink href="/policy">❖ Quality policy</NavLink>
          <NavLink href="/organisation">⌘ Organisation</NavLink>
          <NavLink href="/communications">✉ Communication</NavLink>
          <NavLink href="/reviews">◈ Management review</NavLink>
          {isAdmin || isDocAdmin ? <span className="nav-label">Administration</span> : null}
          {isAdmin ? <NavLink href="/admin/users">☺ Users</NavLink> : null}
          {isDocAdmin ? <NavLink href="/admin/document-access">⚿ Document access</NavLink> : null}
          {isDocAdmin ? <NavLink href="/admin/retention">⌛ Retention</NavLink> : null}
          {isDocAdmin ? <NavLink href="/admin/import">⇪ Import</NavLink> : null}
          {isDocAdmin ? <NavLink href="/admin/scope">◎ QMS scope</NavLink> : null}
        </nav>
        <div className="sidebar-footer">
          <Link href="/profile" className="who" style={{ textDecoration: "none", color: "inherit" }} aria-label="My profile">
            <span className="avatar" aria-hidden>{initials(user.displayName)}</span>
            <span>
              <span className="who-name">{user.displayName}</span>
              <br />
              <span className="who-mail">{user.email} · profile</span>
            </span>
          </Link>
          <div className="sidebar-actions">
            <ThemeToggle />
            <form action={signOut}>
              <button type="submit" className="ghost">Sign out</button>
            </form>
          </div>
        </div>
      </aside>
      <div className="content">
        <div className="topbar">
          <span className="demo-note">Prototype · demo data only · not for regulated use</span>
          <div className="topbar-actions">
          <HelpLink />
          <Link href="/notifications" className="bell" aria-label={unread === 0 ? "Notifications" : `Notifications, ${unread} unread`}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
            {unread > 0 ? <span className="bell-badge">{unread > 99 ? "99+" : unread}</span> : null}
          </Link>
          </div>
        </div>
        <div className="page">{children}</div>
        <FormMemory />
      </div>
    </div>
  );
}
