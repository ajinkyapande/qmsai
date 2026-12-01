import type { ReactNode } from "react";
import { NavLink } from "../../components/nav-link";
import { ThemeToggle } from "../../components/theme-toggle";
import { initials } from "../../components/ui";
import { currentUser } from "../../lib/server";
import { signOut } from "../actions";

export default async function ShellLayout({ children }: { children: ReactNode }) {
  const user = await currentUser();
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">Q</span>
          <span>
            QMS<small>ISO 13485 · documents &amp; training</small>
          </span>
        </div>
        <nav className="nav" aria-label="Main">
          <span className="nav-label">Workspace</span>
          <NavLink href="/">⌂ Dashboard</NavLink>
          <NavLink href="/documents">▤ Documents</NavLink>
          <NavLink href="/training">✎ Training</NavLink>
        </nav>
        <div className="sidebar-footer">
          <div className="who">
            <span className="avatar" aria-hidden>{initials(user.displayName)}</span>
            <span>
              <span className="who-name">{user.displayName}</span>
              <br />
              <span className="who-mail">{user.email}</span>
            </span>
          </div>
          <div className="sidebar-actions">
            <ThemeToggle />
            <form action={signOut}>
              <button type="submit" className="ghost">Sign out</button>
            </form>
          </div>
        </div>
      </aside>
      <div className="content">
        <div className="demo-banner">Local prototype · demo data only · not for regulated use</div>
        <div className="page">{children}</div>
      </div>
    </div>
  );
}
