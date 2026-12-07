"use client";
import { useRef } from "react";

export interface PickableRole {
  key: string;
  name: string;
  permissions?: string[];
}

/**
 * Roles grouped by area, with "select all" for the whole list and for each area. The tick boxes keep the name
 * "roleKeys", so any form can use it. Hovering a role shows the permissions it holds.
 */
export function RolePicker({ groups, selected = [] }: { groups: { area: string; roles: PickableRole[] }[]; selected?: string[] }) {
  const root = useRef<HTMLFieldSetElement>(null);
  const setAll = (scope: ParentNode | null, checked: boolean) => {
    for (const box of scope?.querySelectorAll<HTMLInputElement>('input[name="roleKeys"]') ?? []) box.checked = checked;
  };
  return (
    <fieldset className="roles role-picker" ref={root}>
      <legend>Roles</legend>
      <div className="role-picker-tools">
        <button type="button" className="ghost small" onClick={() => setAll(root.current, true)}>Select all roles</button>
        <button type="button" className="ghost small" onClick={() => setAll(root.current, false)}>Clear all</button>
      </div>
      {groups.map((g) => (
        <fieldset key={g.area} className="role-group" data-area={g.area}>
          <legend>
            {g.area}{" "}
            <button type="button" className="link small" onClick={(e) => setAll(e.currentTarget.closest("fieldset"), true)}>select all</button>
            {" · "}
            <button type="button" className="link small" onClick={(e) => setAll(e.currentTarget.closest("fieldset"), false)}>clear</button>
          </legend>
          {g.roles.map((r) => (
            <label key={r.key} className="check" title={r.permissions && r.permissions.length > 0 ? `Permissions: ${r.permissions.join(", ")}` : "No permissions of its own"}>
              <input type="checkbox" name="roleKeys" value={r.key} defaultChecked={selected.includes(r.key)} /> {r.name}
            </label>
          ))}
        </fieldset>
      ))}
    </fieldset>
  );
}
