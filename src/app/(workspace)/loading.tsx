import { PageContainer, ContentColumn, LoadingState } from "@/components/page-layout";

export default function WorkspaceLoading() {
  return <PageContainer><ContentColumn><LoadingState label="Loading workspace" /></ContentColumn></PageContainer>;
}
