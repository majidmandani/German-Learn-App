"use client";

import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn } from "@/lib/cn";
import { AppIdentity, NavGroup, SidebarNavItem, Tooltip } from "@/ui";
import { IconButton } from "@/ui/primitives/IconButton";
import { DASHBOARD_NAV, MODULE_NAV, SETTINGS_NAV, isNavActive } from "./navigation";
import type { NavItem } from "./navigation";

export interface SidebarProps {
  collapsed: boolean;
  pathname: string;
  onToggleCollapsed: () => void;
}

/**
 * Sidebar content: identity, destinations, and the collapse control.
 * Navigation configuration comes from `navigation.tsx` — this component only
 * renders it, so adding a destination never touches the shell.
 */
export function Sidebar({ collapsed, pathname, onToggleCollapsed }: SidebarProps) {
  const renderItem = (item: NavItem) => {
    const node = (
      <SidebarNavItem
        key={item.id}
        label={item.label}
        href={item.href}
        active={isNavActive(item, pathname)}
        collapsed={collapsed}
        icon={<item.icon className="size-[18px]" strokeWidth={1.8} />}
      />
    );

    // Collapsed rail is icon-only, so the label moves into a tooltip.
    return collapsed ? (
      <Tooltip key={item.id} content={item.label} side="right">
        {node}
      </Tooltip>
    ) : (
      node
    );
  };

  const toggleLabel = collapsed ? "Expand sidebar" : "Collapse sidebar";

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-[var(--header-h)] shrink-0 items-center border-b border-line px-3">
        <AppIdentity collapsed={collapsed} />
      </div>

      <nav
        aria-label="Learning sections"
        className="ds-scroll min-h-0 flex-1 overflow-y-auto px-2 pt-2 pb-2"
      >
        <NavGroup collapsed={collapsed}>{renderItem(DASHBOARD_NAV)}</NavGroup>
        <NavGroup label="Learning modules" collapsed={collapsed}>
          {MODULE_NAV.map(renderItem)}
        </NavGroup>
      </nav>

      <div className="flex shrink-0 flex-col gap-0.5 border-t border-line px-2 py-2">
        {renderItem(SETTINGS_NAV)}


        <span className={cn("mt-1 flex", collapsed && "justify-center")}>
          <IconButton
            icon={
              collapsed ? (
                <PanelLeftOpen className="size-4" strokeWidth={2} />
              ) : (
                <PanelLeftClose className="size-4" strokeWidth={2} />
              )
            }
            label={toggleLabel}
            onClick={onToggleCollapsed}
          />
        </span>
      </div>
    </div>
  );
}
