import Link from "next/link";
import { Breadcrumb, BreadcrumbItem, Column, Grid, InlineNotification, SkeletonText, Tag, Tile, Toggletip, ToggletipButton, ToggletipContent } from "@carbon/react";
import { Information } from "@carbon/icons-react";
import type { ReactNode } from "react";

export interface PageHeaderProps {
  title: string;
  description?: string;
  current?: string;
  actions?: ReactNode;
}

export function PageHeader({ title, description, current = title, actions }: PageHeaderProps) {
  return (
    <div className="page-header">
      <Breadcrumb noTrailingSlash>
        <BreadcrumbItem>
          <Link href="/">Dashboard</Link>
        </BreadcrumbItem>
        {current !== "Dashboard" ? <BreadcrumbItem isCurrentPage>{current}</BreadcrumbItem> : null}
      </Breadcrumb>
      <div className="page-header__row">
        <div>
          <h1 className="page-header__title">{title}</h1>
          {description ? <p className="page-header__description">{description}</p> : null}
        </div>
        {actions ? <div className="page-header__actions">{actions}</div> : null}
      </div>
    </div>
  );
}

export function PageContainer({ children, className = "" }: Readonly<{ children: ReactNode; className?: string }>) {
  return <Grid fullWidth className={`page-container ${className}`}>{children}</Grid>;
}

export function SummaryTile({ label, children, detail, icon, definition }: Readonly<{ label: string; children: ReactNode; detail?: string; icon?: ReactNode; definition?: string }>) {
  return (
    <Tile className="summary-tile">
      <div className="summary-tile__heading"><p className="summary-tile__label">{label}</p>{definition ? <Toggletip><ToggletipButton label={`${label} definition`}><Information size={16} /></ToggletipButton><ToggletipContent><p>{definition}</p></ToggletipContent></Toggletip> : icon ? <span className="summary-tile__icon" aria-hidden="true">{icon}</span> : null}</div>
      <div className="summary-tile__value">{children}</div>
      {detail ? <p className="summary-tile__detail">{detail}</p> : null}
    </Tile>
  );
}

export function StatusTag({ label, type = "cool-gray" }: Readonly<{ label: string; type?: "blue" | "cool-gray" | "green" | "red" | "warm-gray" }>) {
  return <Tag type={type}>{label}</Tag>;
}

export function EmptyState({ title, description, action, icon }: Readonly<{ title: string; description: string; action?: ReactNode; icon?: ReactNode }>) {
  return (
    <div className="empty-state">
      {icon ? <span className="empty-state__icon" aria-hidden="true">{icon}</span> : null}
      <h2>{title}</h2>
      <p>{description}</p>
      {action}
    </div>
  );
}

export function LoadingState({ label = "Loading" }: Readonly<{ label?: string }>) {
  return <div role="status" aria-label={label} className="loading-state"><SkeletonText heading width="40%" /><SkeletonText paragraph lineCount={3} /></div>;
}

export function ErrorState({ title, message }: Readonly<{ title: string; message: string }>) {
  return <InlineNotification kind="error" lowContrast hideCloseButton title={title} subtitle={message} />;
}

export function FormSection({ title, description, children }: Readonly<{ title: string; description?: string; children: ReactNode }>) {
  return <section className="form-section" aria-labelledby={`section-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}>
    <div className="form-section__heading"><h2 id={`section-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}>{title}</h2>{description ? <p>{description}</p> : null}</div>
    {children}
  </section>;
}

export function ContentColumn({ children, className = "" }: Readonly<{ children: ReactNode; className?: string }>) {
  return <Column sm={4} md={8} lg={16} className={`content-column ${className}`}>{children}</Column>;
}
