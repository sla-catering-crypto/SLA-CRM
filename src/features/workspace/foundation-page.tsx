import { PageContainer, PageHeader, ContentColumn, EmptyState } from "@/components/page-layout";

export function FoundationPage({ title, description, phase }: Readonly<{ title: string; description: string; phase: string }>) {
  return <PageContainer>
    <ContentColumn>
      <PageHeader title={title} current={title} description={description} />
      <EmptyState
        title={`${title} workspace foundation`}
        description={`This navigation destination is prepared for the ${phase} feature work. No business records are connected in this Phase 1 demonstration.`}
      />
    </ContentColumn>
  </PageContainer>;
}
