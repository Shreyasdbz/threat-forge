import type { OnboardingGuide } from "@/types/onboarding";

export const WELCOME_GUIDE: OnboardingGuide = {
	id: "welcome",
	name: "Welcome to Threat Forge",
	showOnce: true,
	steps: [
		{
			targetSelector: "[data-testid='btn-new']",
			title: "Start a model",
			content:
				"Start with a blank canvas, open a .thf file, or choose a starter to see a model in action.",
			placement: "bottom",
		},
		{
			targetSelector: "[data-testid='component-palette']",
			title: "The library",
			content:
				"Choose a generic shape or a named service to add it to the canvas. Drag it from the library to place it exactly where you want it.",
			placement: "right",
		},
		{
			targetSelector: "[data-testid='right-panel']",
			title: "The inspector",
			content:
				"Everything about the selected element, plus the threats tab and the AI. Most of your time gets spent here.",
			placement: "left",
		},
		{
			targetSelector: "[data-testid='btn-save']",
			title: "Saving",
			content:
				"Writes one .thf file. It is YAML, so you can commit it, diff it, and read it years from now without this app.",
			placement: "bottom",
		},
	],
};

export const DFD_BASICS_GUIDE: OnboardingGuide = {
	id: "dfd-basics",
	name: "DFD Basics",
	showOnce: true,
	steps: [
		{
			targetSelector: "[data-testid='palette-item-generic']",
			title: "Add something",
			ariaLabel: "Add a component",
			content:
				"Drag this out for a plain process or service. You can rename it and set its type afterwards.",
			placement: "right",
		},
		{
			targetSelector: "[data-testid='palette-item-trust-boundary']",
			title: "Trust boundaries",
			content:
				"Draw the lines where trust stops. Anything you drop inside a boundary belongs to it, and STRIDE cares a great deal about which side things are on.",
			placement: "right",
		},
		{
			targetSelector: "[data-testid='tab-threats']",
			title: "Then find the threats",
			ariaLabel: "Analyze threats",
			content:
				"Open the Threats tab and run STRIDE. It reads the diagram you just drew and proposes what could go wrong.",
			placement: "left",
		},
	],
};

export const STRIDE_ANALYSIS_GUIDE: OnboardingGuide = {
	id: "stride-analysis",
	name: "STRIDE Analysis",
	showOnce: false,
	steps: [
		{
			targetSelector: "[data-testid='tab-threats']",
			title: "The Threats tab",
			content:
				"Find threats for the whole model here. To narrow the list, select a component or data flow and use the filter.",
			placement: "left",
		},
		{
			targetSelector: "[data-testid='btn-stride-analyze']",
			title: "Run STRIDE",
			inspectorTab: "threats",
			content:
				"Run STRIDE checks components and data flows for possible threats. Next shows you how to review a finding without starting the check.",
			placement: "left",
		},
		{
			targetSelector: "[data-testid='right-panel']",
			title: "Review a finding",
			content:
				"Choose Done, then Run STRIDE in a model with at least one component. Open a finding and decide whether it applies. Record your plan in Mitigation notes.",
			placement: "left",
		},
	],
};

export const AI_ASSISTANT_GUIDE: OnboardingGuide = {
	id: "ai-assistant",
	name: "AI",
	showOnce: false,
	steps: [
		{
			targetSelector: "[data-testid='tab-ai']",
			title: "The AI tab",
			content:
				"Chat about the model you have open. It can read the document, propose threats, and edit elements and flows itself — though every edit stops for your approval first.",
			placement: "left",
		},
		{
			targetSelector: "[data-testid='btn-settings-dialog']",
			title: "Bring your own key",
			ariaLabel: "Configure your API key",
			content:
				"Add an OpenAI or Anthropic key in Settings. Calls go straight to the provider, never through a server of mine. Desktop keys are encrypted at rest; browser keys are encrypted using a key your browser will not export, though anything running on this page can still use them.",
			placement: "bottom",
		},
		{
			targetSelector: "[data-testid='tab-ai']",
			title: "What to ask it",
			ariaLabel: "Example questions to ask the AI",
			content:
				"Try 'what am I missing on the payment flow?' or 'review the mitigations on my API gateway.' Vague questions get vague answers here, same as anywhere else.",
			placement: "left",
		},
	],
};

export const ALL_GUIDES: OnboardingGuide[] = [
	WELCOME_GUIDE,
	DFD_BASICS_GUIDE,
	STRIDE_ANALYSIS_GUIDE,
	AI_ASSISTANT_GUIDE,
];
