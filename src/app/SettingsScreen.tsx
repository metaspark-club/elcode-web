import { PageHeader } from '../components/PageHeader/PageHeader';
import { SettingsForm } from '../features/settings/SettingsForm';
import { SystemCheckPanel } from '../features/system-check/SystemCheckPanel';
export function SettingsScreen({ title }: { title: string }) {
  return (
    <>
      <PageHeader
        title={title}
        description="Defaults for the whole workspace. They apply to every brand."
      />
      <SettingsForm />
      <SystemCheckPanel />
    </>
  );
}
