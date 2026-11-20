import { useState, type ReactNode } from 'react';
import { Icon } from '../components/Icon/Icon';
import { NavList } from './NavList';
import styles from './Sidebar.module.css';

const preferenceKey = 'launchpad-sidebar-collapsed';
const sidebarId = 'desktop-navigation';

function readCollapsedPreference() {
  try {
    return window.localStorage.getItem(preferenceKey) === 'true';
  } catch {
    return false;
  }
}

interface SidebarContentProps {
  activePath: string | undefined;
  collapsed?: boolean;
  children: ReactNode;
}

export function SidebarContent({ activePath, collapsed = false, children }: SidebarContentProps) {
  return (
    <div className={styles.content}>
      <div className={styles.brand}>
        <span className={styles.brandSymbol} aria-hidden="true">
          b
        </span>
        <div className={[styles.label, styles.brandCopy].join(' ')}>
          <span translate="no">Brandloom</span>
          <small className={styles.brandSubtitle}>Marketing Intelligence</small>
        </div>
      </div>
      <NavList activePath={activePath} collapsed={collapsed} />
      <div className={styles.workspace}>
        <span className={styles.avatar} aria-hidden="true">
          EL
        </span>
        <div className={[styles.label, styles.workspaceCopy].join(' ')}>
          <strong translate="no">EL-OS</strong>
          <small className={styles.workspaceSubtitle}>Brand workspace</small>
        </div>
      </div>
      {children}
    </div>
  );
}

interface SidebarControlProps {
  label: string;
  icon: 'chevron' | 'close';
  onClick: () => void;
  disclosure?: { controls: string; expanded: boolean };
}

export function SidebarControl({ label, icon, onClick, disclosure }: SidebarControlProps) {
  return (
    <button
      className={styles.control}
      type="button"
      aria-expanded={disclosure?.expanded}
      aria-controls={disclosure?.controls}
      onClick={onClick}
    >
      <span className={icon === 'chevron' ? styles.chevron : styles.controlIcon}>
        <Icon name={icon} />
      </span>
      <span className={[styles.label, styles.controlLabel].join(' ')}>{label}</span>
    </button>
  );
}

export function Sidebar({ activePath }: { activePath: string | undefined }) {
  const [collapsed, setCollapsed] = useState(readCollapsedPreference);

  function toggleSidebar() {
    const next = !collapsed;
    setCollapsed(next);
    try {
      window.localStorage.setItem(preferenceKey, String(next));
    } catch {
      // The in-memory preference still applies if storage is unavailable.
    }
  }

  return (
    <aside
      id={sidebarId}
      aria-label="Product navigation"
      className={styles.rail}
      data-collapsed={collapsed}
    >
      <SidebarContent activePath={activePath} collapsed={collapsed}>
        <SidebarControl
          label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          icon="chevron"
          disclosure={{ controls: sidebarId, expanded: !collapsed }}
          onClick={toggleSidebar}
        />
      </SidebarContent>
    </aside>
  );
}
