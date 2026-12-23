import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GuideOverlay } from "./guide-overlay";

describe("GuideOverlay", () => {
	const onClickOutside = vi.fn();

	beforeEach(() => {
		onClickOutside.mockClear();
	});

	afterEach(() => {
		cleanup();
	});

	const target = new DOMRect(100, 100, 200, 50);

	it("positions the highlight around the measured target", () => {
		render(<GuideOverlay target={target} onClickOutside={onClickOutside} />);
		expect(screen.getByTestId("guide-highlight")).toHaveStyle({
			top: "92px",
			left: "92px",
			width: "216px",
			height: "66px",
		});
	});

	it("keeps the backdrop dismissible when the target is not found", () => {
		render(<GuideOverlay target={null} onClickOutside={onClickOutside} />);
		const overlay = screen.getByTestId("guide-overlay");
		expect(overlay.querySelector("svg")).toBeNull();
		fireEvent.click(overlay);
		expect(onClickOutside).toHaveBeenCalledOnce();
	});

	it("calls onClickOutside when clicking overlay", () => {
		render(<GuideOverlay target={target} onClickOutside={onClickOutside} />);
		fireEvent.click(screen.getByTestId("guide-overlay"));
		expect(onClickOutside).toHaveBeenCalledOnce();
	});

	it("calls onClickOutside when pressing Escape", () => {
		render(<GuideOverlay target={target} onClickOutside={onClickOutside} />);
		fireEvent.keyDown(screen.getByTestId("guide-overlay"), { key: "Escape" });
		expect(onClickOutside).toHaveBeenCalledOnce();
	});

	it("masks the same padded rectangle as the highlight", () => {
		render(<GuideOverlay target={target} onClickOutside={onClickOutside} />);
		const cutout = screen.getByTestId("guide-overlay").querySelector("mask rect[fill=black]");
		expect(cutout).toHaveAttribute("x", "92");
		expect(cutout).toHaveAttribute("y", "92");
		expect(cutout).toHaveAttribute("width", "216");
		expect(cutout).toHaveAttribute("height", "66");
	});
});
