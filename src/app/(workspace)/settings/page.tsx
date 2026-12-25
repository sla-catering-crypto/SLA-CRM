import { PageContainer, PageHeader, ContentColumn, FormSection } from "@/components/page-layout";
import { ThemePreferenceControl } from "@/features/theme/theme-preference-control";

export default function SettingsPage() {
  return <PageContainer><ContentColumn>
    <PageHeader title="Settings" current="Settings" description="Display preferences for this synthetic Phase 1 workspace." />
    <FormSection title="Appearance" description="The system option follows your device preference. Your choice is stored in this browser only.">
      <ThemePreferenceControl />
    </FormSection>
    <p className="demo-only-note">Profile, account access, reminders, audit and recovery settings require later phases.</p>
  </ContentColumn></PageContainer>;
}
