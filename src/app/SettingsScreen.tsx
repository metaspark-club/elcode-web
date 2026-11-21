import { ScreenPlaceholder } from './ScreenPlaceholder';
import { SystemCheckPanel } from '../features/system-check/SystemCheckPanel';

export function SettingsScreen(props: { title: string; emptyTitle: string; description: string }) {
  return (
    <>
      <ScreenPlaceholder {...props} />
      <SystemCheckPanel />
    </>
  );
}
