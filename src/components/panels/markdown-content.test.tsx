import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { MarkdownContent } from "./markdown-content";

it("draws chat links in the editor accent, which stays readable in dark themes", () => {
	render(<MarkdownContent content="[OWASP](https://owasp.org)" />);
	expect(screen.getByRole("link", { name: "OWASP" })).toHaveClass("text-editor-accent");
});
