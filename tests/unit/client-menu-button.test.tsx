import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MenuItem } from "@carbon/react";
import { ClientMenuButton } from "@/components/client-menu-button";

describe("ClientMenuButton server markup", () => {
  it("renders only a stable disabled Carbon trigger before hydration", () => {
    const markup = renderToStaticMarkup(<ClientMenuButton label="Create" aria-label="Create a record"><MenuItem label="New customer" /></ClientMenuButton>);

    expect(markup).toContain("Create");
    expect(markup).toContain("disabled");
    expect(markup).not.toContain('role="menu"');
    expect(markup).not.toContain("<script");
  });
});
