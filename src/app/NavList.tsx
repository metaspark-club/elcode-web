import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router';
import { Icon } from '../components/Icon/Icon';
import { brandPath, dashboardPath, screenGroups, screens } from './routes';
import { useCurrentBrand } from './CurrentBrand';
import styles from './NavList.module.css';
import sidebarStyles from './Sidebar.module.css';

interface NavListProps {
  activePath: string | undefined;
  collapsed: boolean;
}

interface TooltipPosition {
  path: string;
  locationKey: string;
  top: number;
}

export function NavList({ activePath, collapsed }: NavListProps) {
  const brand = useCurrentBrand();
  const { key: locationKey } = useLocation();
  const nav = useRef<HTMLElement>(null);
  const marker = useRef<HTMLSpanElement>(null);
  const tooltipId = useId();
  const [tooltip, setTooltip] = useState<TooltipPosition | null>(null);
  if (tooltip && (!collapsed || tooltip.locationKey !== locationKey)) setTooltip(null);

  const markerPlaced = useRef(false);

  useLayoutEffect(() => {
    const element = marker.current;
    const active = nav.current?.querySelector<HTMLAnchorElement>('a[aria-current="page"]');
    if (!activePath || !element || !active) {
      markerPlaced.current = false;
      return;
    }
    const transform = `translateY(${String(active.offsetTop)}px)`;
    if (markerPlaced.current) {
      element.style.transform = transform;
      return;
    }
    // The first placement (initial load, or leaving the not-found page) jumps
    // into place; only moves between items animate.
    element.style.transition = 'none';
    element.style.transform = transform;
    element.getBoundingClientRect(); // Commit the jump before restoring the transition.
    element.style.transition = '';
    markerPlaced.current = true;
  }, [activePath]);

  useEffect(() => {
    if (!collapsed) return;
    const dismiss = () => {
      setTooltip(null);
    };
    window.addEventListener('scroll', dismiss, { passive: true });
    window.addEventListener('resize', dismiss);
    return () => {
      window.removeEventListener('scroll', dismiss);
      window.removeEventListener('resize', dismiss);
    };
  }, [collapsed]);

  function positionTooltip(link: HTMLAnchorElement, path: string) {
    if (!collapsed) return;
    // Only the vertical position is measured; the horizontal one comes from the
    // collapsed rail width in CSS, so it is right even while the rail is still
    // animating to 80 px.
    const { top, height } = link.getBoundingClientRect();
    setTooltip({ path, locationKey, top: top + height / 2 });
  }

  return (
    <nav
      className={styles.nav}
      aria-label="Primary"
      ref={nav}
      tabIndex={-1}
      onScroll={() => {
        setTooltip(null);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setTooltip(null);
      }}
    >
      <div className={styles.items}>
        <span ref={marker} className={styles.marker} aria-hidden="true" hidden={!activePath} />
        {screenGroups.map((group) => (
          <div key={group} className={styles.group}>
            <span className={[styles.groupLabel, sidebarStyles.label].join(' ')}>{group}</span>
            {screens
              .filter((screen) => screen.group === group)
              .map(({ path, title, icon }) => {
                const id = `${tooltipId}-${icon}`;
                const position = tooltip?.path === path ? tooltip : null;
                return (
                  <div key={path}>
                    <NavLink
                      to={brandPath(brand.slug, path)}
                      end={path === dashboardPath}
                      className={styles.item}
                      aria-describedby={collapsed ? id : undefined}
                      onFocus={(event) => {
                        positionTooltip(event.currentTarget, path);
                      }}
                      onPointerEnter={(event) => {
                        if (event.pointerType !== 'touch')
                          positionTooltip(event.currentTarget, path);
                      }}
                    >
                      <Icon name={icon} />
                      <span className={[styles.itemLabel, sidebarStyles.label].join(' ')}>
                        {title}
                      </span>
                    </NavLink>
                    {collapsed ? (
                      <span
                        id={id}
                        role="tooltip"
                        className={styles.tooltip}
                        hidden={!position}
                        style={position ? { top: position.top } : undefined}
                      >
                        {title}
                      </span>
                    ) : null}
                  </div>
                );
              })}
          </div>
        ))}
      </div>
    </nav>
  );
}
