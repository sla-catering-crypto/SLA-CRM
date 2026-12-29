import Link from "next/link";
import { Accordion, AccordionItem, InlineNotification, Tab, TabList, TabPanel, TabPanels, Tabs, Tag } from "@carbon/react";
import { PageContainer, PageHeader } from "@/components/page-layout";
import { ResponsiveDataTable, type ResponsiveTableRow } from "@/components/responsive-data-table";
import { permissionDefinitions, rolePermissionDefaults, type AppRole } from "@/lib/auth/permissions";
import { getManagedProfiles } from "@/features/users/queries";
import { requireOwner } from "@/lib/auth/owner";

const roles: AppRole[] = ["super_admin", "admin", "accountant", "staff"];

export default async function RolesPage() {
  await requireOwner();
  const profiles = await getManagedProfiles();
  const modules = [...new Set(permissionDefinitions.map(([, module]) => module))];
  return <PageContainer className="user-management-page"><div className="content-column">
    <PageHeader title="Roles and permissions" current="Roles" description="Role templates provide defaults. Individual grants or denials are versioned and audited per profile." />
    <InlineNotification kind="info" lowContrast hideCloseButton title="Owner-only permissions are protected" subtitle="An individual override cannot grant role administration, business policy, owner transaction, audit or backup permissions." />
    <Tabs>
      <TabList aria-label="Permission modules">{modules.map((module) => <Tab key={module}>{module.replaceAll("_", " ")}</Tab>)}</TabList>
      <TabPanels>{modules.map((module) => {
        const rows: ResponsiveTableRow[] = permissionDefinitions.filter((definition) => definition[1] === module).map(([code, , label, ownerOnly]) => ({
          id: code,
          searchText: `${code} ${label} ${module}`,
          cells: [label, code, ownerOnly ? <Tag key={`${code}-owner`} type="red">Super Admin only</Tag> : "Role or individual", ...roles.map((role) => role === "super_admin" || rolePermissionDefaults[role].includes(code) ? <Tag key={`${code}-${role}`} type="green">Allowed</Tag> : <Tag key={`${code}-${role}`} type="cool-gray">Default denied</Tag>)],
        }));
        return <TabPanel key={module}><ResponsiveDataTable headers={["Permission", "Identifier", "Scope", "Super Admin", "Admin", "Accountant", "Staff"]} rows={rows} label={`${module} permission defaults`} searchable /></TabPanel>;
      })}</TabPanels>
    </Tabs>
    <section className="form-section"><div className="form-section__heading"><h2>Individual access</h2><p>Select a profile to compare and update its effective permissions.</p></div>
      <Accordion>{profiles.filter((profile) => profile.role_code !== "super_admin").map((profile) => <AccordionItem key={profile.id} title={`${profile.display_name} · ${profile.role_code}`}>
        <p>{profile.email} · {profile.active ? "Active" : "Inactive"}</p><Link className="cds--btn cds--btn--tertiary" href={`/settings/users/${profile.id}/edit`}>Preview and edit effective permissions</Link>
      </AccordionItem>)}</Accordion>
    </section>
  </div></PageContainer>;
}
