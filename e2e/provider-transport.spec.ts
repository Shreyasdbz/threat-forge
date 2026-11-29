import { DEFAULT_ANTHROPIC_MODEL, DEFAULT_OPENAI_MODEL } from "../src/lib/ai-models";
import { addElementResponse, openAiPanelWithModel, send, sse, textResponse } from "./anthropic-sse";
import { expect, test, waitForCanvasSettled } from "./fixtures";

function openAiResponse(model: string, output: unknown[]) {
	return sse([
		{ event: "response.created", data: { type: "response.created", response: { model } } },
		{
			event: "response.completed",
			data: { type: "response.completed", response: { model, status: "completed", output } },
		},
	]);
}

for (const provider of ["openai", "anthropic"] as const) {
	test(`${provider} replays native output without applying a draft before review`, async ({
		page,
	}) => {
		const openai = provider === "openai";
		const model = openai ? DEFAULT_OPENAI_MODEL : DEFAULT_ANTHROPIC_MODEL;
		const endpoint = openai
			? "https://api.openai.com/v1/responses"
			: "https://api.anthropic.com/v1/messages";
		const calls = ["Cache", "Queue"].map((name, index) => {
			const callId = `call_${index + 1}`;
			const reasoning = {
				type: "reasoning",
				id: `rs_${index}`,
				summary: [],
				encrypted_content: `encrypted-${index}`,
			};
			const tool = {
				type: "function_call",
				id: `fc_${index}`,
				call_id: callId,
				name: "add_element",
				arguments: JSON.stringify({ action: "add_element", element: { type: "process", name } }),
				status: "completed",
			};
			const thinking = { type: "thinking", thinking: "", signature: `signed-${index}` };
			const signedFrames = sse([
				{
					event: "content_block_start",
					data: { index: 2, content_block: { type: "thinking", thinking: "" } },
				},
				{
					event: "content_block_delta",
					data: { index: 2, delta: { type: "signature_delta", signature: thinking.signature } },
				},
				{ event: "content_block_stop", data: { index: 2 } },
			]);
			const response = openai
				? openAiResponse(model, [reasoning, tool])
				: addElementResponse(name, callId).replace(
						"event: message_delta\n",
						`${signedFrames}event: message_delta\n`,
					);
			return { callId, reasoning, tool, thinking, response };
		});
		let requests = 0;
		await page.route(endpoint, async (route) => {
			const body = route.request().postDataJSON();
			expect(body.model).toBe(model);
			if (openai) {
				expect(body).toMatchObject({ store: false, include: ["reasoning.encrypted_content"] });
				expect(body).not.toHaveProperty("previous_response_id");
				expect(body).not.toHaveProperty("messages");
			}
			for (const call of calls.slice(0, requests)) {
				if (openai) {
					expect(body.input).toContainEqual(call.reasoning);
					expect(body.input).toContainEqual(call.tool);
					expect(body.input).toContainEqual(
						expect.objectContaining({
							type: "function_call_output",
							call_id: call.callId,
						}),
					);
				} else {
					const content = body.messages.flatMap(
						(message: { content: unknown[] }) => message.content,
					);
					expect(content).toContainEqual(call.thinking);
					expect(content).toContainEqual(
						expect.objectContaining({
							type: "tool_result",
							tool_use_id: call.callId,
							is_error: false,
						}),
					);
				}
			}
			const done = openai
				? openAiResponse(model, [
						{
							type: "message",
							id: "msg_final",
							role: "assistant",
							status: "completed",
							content: [{ type: "output_text", text: "Done.", annotations: [] }],
						},
					])
				: textResponse("Done.");
			await route.fulfill({
				status: 200,
				contentType: "text/event-stream",
				body: calls[requests++]?.response ?? done,
			});
		});
		if (openai) {
			await page.addInitScript(() =>
				localStorage.setItem("tf-api-key-openai", "sk-openai-e2e-not-a-real-key"),
			);
		}
		await openAiPanelWithModel(page);
		const inspector = page.getByTestId("right-panel");
		if (openai) {
			await inspector.getByRole("button", { name: "Model", exact: true }).click();
			await inspector.getByRole("menuitemradio", { name: "GPT-5.6 Sol" }).click();
		}
		const nodes = page.locator(".react-flow__node");
		await send(page, "Propose a cache and a queue");
		const apply = inspector.getByRole("button", { name: "Apply proposal", exact: true });
		await expect(apply).toBeVisible();
		await expect(inspector.getByText("Done.", { exact: true })).toBeVisible();
		await expect(nodes).toHaveCount(0);
		expect(requests).toBe(3);
		await apply.click();
		await waitForCanvasSettled(page, 2);
		await inspector.getByRole("button", { name: /Undo this turn/ }).click();
		await expect(nodes).toHaveCount(0);
	});
}
